//! Android Debug Bridge (`adb`) parsers and fixed-argument command wrappers.
//!
//! Supports Android phones connected over Wi-Fi (`adb connect` and Wireless
//! Debugging), USB `adb`, and Android Emulators. All command invocations pass
//! fixed argument arrays to `std::process::Command` with bounded timeouts and
//! guaranteed child reaping.

use std::collections::HashSet;
use std::io::Read;
use std::process::{Command, Output, Stdio};
use std::thread;
use std::time::{Duration, Instant};

use lusor_format::{format_elements, FormatOptions, FormatResult, PressKey, StructuredNode};
use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::uiautomator::{parse_uiautomator_hierarchy, ScreenSize};

const DEFAULT_ADB_TIMEOUT: Duration = Duration::from_secs(20);
const MAX_ADB_OUTPUT_BYTES: u64 = 16 * 1024 * 1024;
const CLEAR_FALLBACK_DEL_COUNT: usize = 200;
/// Maximum allowed text length in UTF-16 code units for `type` and `fill`.
pub const MAX_TEXT_CHARS: usize = 8_192;

const KEYCODE_HOME: u32 = 3;
const KEYCODE_BACK: u32 = 4;
const KEYCODE_ENTER: u32 = 66;
const KEYCODE_DEL: u32 = 67;
const KEYCODE_TAB: u32 = 61;
const KEYCODE_SPACE: u32 = 62;
const KEYCODE_ESCAPE: u32 = 111;
const KEYCODE_APP_SWITCH: u32 = 187;
const KEYCODE_MENU: u32 = 82;
const KEYCODE_SEARCH: u32 = 84;
const KEYCODE_POWER: u32 = 26;
const KEYCODE_VOLUME_UP: u32 = 24;
const KEYCODE_VOLUME_DOWN: u32 = 25;
const KEYCODE_DPAD_UP: u32 = 19;
const KEYCODE_DPAD_DOWN: u32 = 20;
const KEYCODE_DPAD_LEFT: u32 = 21;
const KEYCODE_DPAD_RIGHT: u32 = 22;
const KEYCODE_MOVE_END: u32 = 123;
const KEYCODE_PASTE: u32 = 279;

/// Errors returned by [`AdbClient`] and `adb` input validation helpers.
#[derive(Debug, Error)]
pub enum AdbError {
    /// The `adb` executable could not be found on `PATH`.
    #[error("adb binary not found on PATH")]
    NotFound,
    /// An OS I/O error occurred while invoking `adb`.
    #[error("adb process error: {0}")]
    Io(#[from] std::io::Error),
    /// An `adb` command exceeded its configured timeout and was terminated.
    #[error("adb {command} timed out after {timeout_ms} ms")]
    TimedOut {
        /// Short name of the subcommand that timed out.
        command: String,
        /// Timeout duration in milliseconds.
        timeout_ms: u64,
    },
    /// An `adb` command exited non-zero or reported an on-device error.
    #[error("adb {command} failed: {detail}")]
    CommandFailed {
        /// Short name of the subcommand that failed.
        command: String,
        /// Process exit code, if available.
        code: Option<i32>,
        /// First diagnostic line returned by `adb`.
        detail: String,
    },
    /// A caller-supplied argument failed validation before invoking `adb`.
    #[error("invalid adb argument: {0}")]
    InvalidInput(String),
    /// Output from `adb` could not be parsed.
    #[error("failed to parse adb output: {0}")]
    Parse(String),
}

/// Transport classification for an attached `adb` device.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AdbConnection {
    /// Local Android Emulator (`emulator-*`).
    Emulator,
    /// Android phone connected over Wi-Fi (`host:port` or mDNS TLS service).
    Wifi,
    /// Android phone connected over USB.
    Usb,
}

/// Authorization and connectivity state reported by `adb devices -l`.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub enum AdbDeviceState {
    /// Authorized and ready (`device`).
    Device,
    /// Device is offline (`offline`).
    Offline,
    /// USB or Wireless Debugging prompt has not been accepted (`unauthorized`).
    Unauthorized,
    /// Missing host device permissions (`no permissions`).
    NoPermissions,
    /// Any other state reported by `adb` (for example `recovery` or `sideload`).
    Other(String),
}

impl AdbDeviceState {
    /// Returns the wire string reported by `adb devices`.
    #[must_use]
    pub fn as_str(&self) -> &str {
        match self {
            Self::Device => "device",
            Self::Offline => "offline",
            Self::Unauthorized => "unauthorized",
            Self::NoPermissions => "no permissions",
            Self::Other(other) => other.as_str(),
        }
    }

    /// Returns `true` when the device is authorized and ready (`device`).
    #[must_use]
    pub const fn is_authorized(&self) -> bool {
        matches!(self, Self::Device)
    }

    /// Returns the recovery hint matching `lusor doctor` for this state.
    #[must_use]
    pub fn recovery_hint(&self) -> Option<&'static str> {
        if self.is_authorized() {
            None
        } else {
            Some(adb_recovery_hint(self))
        }
    }
}

impl Serialize for AdbDeviceState {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(self.as_str())
    }
}

impl<'de> Deserialize<'de> for AdbDeviceState {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let raw = String::deserialize(deserializer)?;
        Ok(match raw.as_str() {
            "device" => Self::Device,
            "offline" => Self::Offline,
            "unauthorized" => Self::Unauthorized,
            "no permissions" => Self::NoPermissions,
            _ => Self::Other(raw),
        })
    }
}

/// One device entry parsed from `adb devices -l`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AdbDevice {
    /// Serial identifier passed to `adb -s`.
    pub serial: String,
    /// Current `adb` connection state.
    pub state: AdbDeviceState,
    /// Classified transport (`wifi`, `usb`, or `emulator`).
    pub connection: AdbConnection,
    /// Device model token if reported by `adb devices -l`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    /// Product token if reported by `adb devices -l`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub product: Option<String>,
    /// Device code name if reported by `adb devices -l`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub device: Option<String>,
    /// Transport ID if reported by `adb devices -l`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub transport_id: Option<String>,
}

/// Captured Android UI hierarchy with parsed nodes and formatted element tree.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct AndroidUiCapture {
    /// Parsed visible accessibility nodes.
    pub nodes: Vec<StructuredNode>,
    /// Formatted element tree and interactive index map from `lusor-format`.
    pub formatted: FormatResult,
    /// Effective display dimensions after accounting for rotation.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub screen: Option<ScreenSize>,
    /// Dominant foreground package name inferred from visible nodes.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub package_name: Option<String>,
    /// Display rotation (`0..=3`).
    pub rotation: u32,
}

/// Validates user-supplied text before sending any tap, clear, or text action to Android.
///
/// # Errors
///
/// Returns [`AdbError::InvalidInput`] if `text` is empty, contains a NUL byte, or exceeds
/// [`MAX_TEXT_CHARS`] UTF-16 code units.
pub fn validate_text(text: &str) -> Result<(), AdbError> {
    if text.is_empty() {
        return Err(AdbError::InvalidInput("text must not be empty".to_string()));
    }
    if text.contains('\0') {
        return Err(AdbError::InvalidInput(
            "text must not contain NUL bytes".to_string(),
        ));
    }
    if text.encode_utf16().count() > MAX_TEXT_CHARS {
        return Err(AdbError::InvalidInput(format!(
            "text must be at most {MAX_TEXT_CHARS} characters"
        )));
    }
    Ok(())
}

/// Detects Android `cmd clipboard` refusal output (including exit-0 `No shell command implementation.`).
#[must_use]
pub fn clipboard_unsupported_reason(stdout: &str, stderr: &str) -> Option<String> {
    let err = stderr.trim();
    if !err.is_empty() {
        let lower = err.to_ascii_lowercase();
        if lower.contains("no shell command implementation")
            || lower.contains("unknown command")
            || lower.contains("can't find service")
            || lower.contains("not supported")
            || lower.contains("unsupported")
        {
            return err
                .lines()
                .map(str::trim)
                .find(|l| !l.is_empty())
                .map(ToString::to_string);
        }
    }
    let out = stdout.trim();
    if !out.is_empty() {
        let lower = out.to_ascii_lowercase();
        let first_line = out.lines().next().map_or("", str::trim);
        let first_lower = first_line.to_ascii_lowercase();
        if first_lower == "no shell command implementation"
            || first_lower == "no shell command implementation."
            || first_lower.starts_with("unknown command")
            || first_lower == "cmd: can't find service: clipboard"
            || lower.contains("can't find service: clipboard")
            || first_lower == "not supported"
            || first_lower == "unsupported"
        {
            return Some(first_line.to_string());
        }
    }
    None
}

/// Classifies an `adb` serial into emulator, Wi-Fi, or USB transport.
#[must_use]
pub fn classify_adb_connection(serial: &str) -> AdbConnection {
    if serial.starts_with("emulator-") {
        return AdbConnection::Emulator;
    }
    if serial.contains("_adb-tls-connect._tcp") {
        return AdbConnection::Wifi;
    }
    if let Some((_, port)) = serial.rsplit_once(':') {
        if !port.is_empty() && port.bytes().all(|b| b.is_ascii_digit()) {
            return AdbConnection::Wifi;
        }
    }
    AdbConnection::Usb
}

/// Returns a plain-English recovery step matching `lusor doctor` for a non-ready device state.
#[must_use]
pub const fn adb_recovery_hint(state: &AdbDeviceState) -> &'static str {
    match state {
        AdbDeviceState::Unauthorized => {
            "Accept the debugging authorization prompt on your Android phone (Wireless Debugging over Wi-Fi or USB debugging)"
        }
        AdbDeviceState::Offline => {
            "Reconnect the offline Android phone over USB, re-establish Wireless Debugging or adb connect, or restart the emulator"
        }
        AdbDeviceState::NoPermissions => {
            "Give your user permission to access the phone over USB (on Linux, install the Android udev rules and add your user to the plugdev group)"
        }
        AdbDeviceState::Device | AdbDeviceState::Other(_) => {
            "Check the state adb reports for the phone, then reconnect it over USB or Wi-Fi, or restart the emulator"
        }
    }
}

/// Collects deduplicated recovery steps for a slice of unauthorized or offline `adb` devices.
#[must_use]
pub fn adb_recovery_steps(devices: &[AdbDevice]) -> Vec<&'static str> {
    let mut seen_states = HashSet::new();
    let mut seen_steps = HashSet::new();
    let mut steps = Vec::new();
    for device in devices {
        if device.state.is_authorized() {
            continue;
        }
        if seen_states.insert(device.state.as_str()) {
            let step = adb_recovery_hint(&device.state);
            if seen_steps.insert(step) {
                steps.push(step);
            }
        }
    }
    steps
}

/// Parses stdout from `adb devices -l` into structured [`AdbDevice`] records.
#[must_use]
pub fn parse_adb_devices(stdout: &str) -> Vec<AdbDevice> {
    let mut devices = Vec::new();
    for line in stdout.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with("List of devices") || trimmed.starts_with('*')
        {
            continue;
        }
        let words: Vec<&str> = trimmed.split_whitespace().collect();
        if words.len() < 2 {
            continue;
        }
        let serial = words[0];
        let two_word_no_perm = words.len() >= 3 && words[1] == "no" && words[2] == "permissions";
        let (state, rest) = if two_word_no_perm {
            (AdbDeviceState::NoPermissions, &words[3..])
        } else {
            let parsed_state = match words[1] {
                "device" => AdbDeviceState::Device,
                "offline" => AdbDeviceState::Offline,
                "unauthorized" => AdbDeviceState::Unauthorized,
                other => AdbDeviceState::Other(other.to_string()),
            };
            (parsed_state, &words[2..])
        };

        let mut model = None;
        let mut product = None;
        let mut device = None;
        let mut transport_id = None;
        for token in rest {
            if let Some((key, value)) = token.split_once(':') {
                if value.is_empty() {
                    continue;
                }
                match key {
                    "model" => model = Some(value.to_string()),
                    "product" => product = Some(value.to_string()),
                    "device" => device = Some(value.to_string()),
                    "transport_id" => transport_id = Some(value.to_string()),
                    _ => {}
                }
            }
        }

        devices.push(AdbDevice {
            serial: serial.to_string(),
            state,
            connection: classify_adb_connection(serial),
            model,
            product,
            device,
            transport_id,
        });
    }
    devices
}

/// Parses stdout from `adb shell wm size`, preferring `Override size` over `Physical size`.
#[must_use]
pub fn parse_wm_size(stdout: &str) -> Option<ScreenSize> {
    parse_wm_size_prefix(stdout, "Override size:")
        .or_else(|| parse_wm_size_prefix(stdout, "Physical size:"))
}

fn parse_wm_size_prefix(stdout: &str, prefix: &str) -> Option<ScreenSize> {
    for line in stdout.lines() {
        let trimmed = line.trim();
        let Some(rest) = trimmed.strip_prefix(prefix) else {
            continue;
        };
        let dims = rest.trim();
        let Some((w_str, h_str)) = dims.split_once('x') else {
            continue;
        };
        let w = w_str.trim().parse::<u32>().ok()?;
        let h = h_str.trim().parse::<u32>().ok()?;
        if w > 0 && h > 0 {
            return Some(ScreenSize::new(w, h));
        }
    }
    None
}

fn encode_adb_chunk(chunk: &str) -> String {
    let mut out = String::with_capacity(chunk.len());
    for ch in chunk.chars() {
        if ch == ' ' {
            out.push_str("%s");
        } else if ch.is_ascii_alphanumeric() || !ch.is_ascii() {
            out.push(ch);
        } else {
            out.push('\\');
            out.push(ch);
        }
    }
    out
}

/// Encodes one ASCII line into `adb shell input text` argument chunks.
///
/// Splits literal `%s` sequences across separate calls because Android's
/// `input text` interprets `%s` as a space.
#[must_use]
pub fn encode_adb_text_args(text: &str) -> Vec<String> {
    let parts: Vec<&str> = text.split("%s").collect();
    parts
        .iter()
        .enumerate()
        .map(|(idx, part)| {
            let mut combined = String::new();
            if idx > 0 {
                combined.push('s');
            }
            combined.push_str(part);
            if idx + 1 < parts.len() {
                combined.push('%');
            }
            encode_adb_chunk(&combined)
        })
        .collect()
}

/// Maps a named key string to its Android `KeyEvent` keycode.
#[must_use]
pub fn android_keycode_for_name(name: &str) -> Option<u32> {
    match name.trim().to_ascii_lowercase().as_str() {
        "home" => Some(KEYCODE_HOME),
        "back" => Some(KEYCODE_BACK),
        "enter" | "return" | "search" => Some(KEYCODE_ENTER),
        "delete" | "backspace" | "del" => Some(KEYCODE_DEL),
        "tab" => Some(KEYCODE_TAB),
        "space" => Some(KEYCODE_SPACE),
        "escape" | "esc" => Some(KEYCODE_ESCAPE),
        "recent" | "recents" | "app_switch" | "app_switcher" => Some(KEYCODE_APP_SWITCH),
        "menu" => Some(KEYCODE_MENU),
        "search_key" => Some(KEYCODE_SEARCH),
        "power" => Some(KEYCODE_POWER),
        "volume_up" | "vol_up" => Some(KEYCODE_VOLUME_UP),
        "volume_down" | "vol_down" => Some(KEYCODE_VOLUME_DOWN),
        "up" | "arrowup" | "dpad_up" => Some(KEYCODE_DPAD_UP),
        "down" | "arrowdown" | "dpad_down" => Some(KEYCODE_DPAD_DOWN),
        "left" | "arrowleft" | "dpad_left" => Some(KEYCODE_DPAD_LEFT),
        "right" | "arrowright" | "dpad_right" => Some(KEYCODE_DPAD_RIGHT),
        "paste" => Some(KEYCODE_PASTE),
        _ => None,
    }
}

/// Maps a canonical [`PressKey`] to its Android `KeyEvent` keycode.
#[must_use]
pub const fn android_keycode_for_press_key(key: PressKey) -> u32 {
    match key {
        PressKey::Enter | PressKey::Search => KEYCODE_ENTER,
        PressKey::Backspace => KEYCODE_DEL,
        PressKey::Tab => KEYCODE_TAB,
        PressKey::Escape => KEYCODE_ESCAPE,
        PressKey::ArrowUp => KEYCODE_DPAD_UP,
        PressKey::ArrowDown => KEYCODE_DPAD_DOWN,
        PressKey::ArrowLeft => KEYCODE_DPAD_LEFT,
        PressKey::ArrowRight => KEYCODE_DPAD_RIGHT,
    }
}

/// Validates an Android reverse-DNS package name before passing it to `adb`.
///
/// # Errors
///
/// Returns [`AdbError::InvalidInput`] if `pkg` is not a valid package identifier.
pub fn validate_package_name(pkg: &str) -> Result<(), AdbError> {
    let mut segments = pkg.split('.');
    let Some(first) = segments.next() else {
        return Err(AdbError::InvalidInput(format!(
            "'{pkg}' is not a package id"
        )));
    };
    let mut count = 1usize;
    let first_ok = !first.is_empty()
        && first.as_bytes()[0].is_ascii_alphabetic()
        && first
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_');
    if !first_ok {
        return Err(AdbError::InvalidInput(format!(
            "'{pkg}' is not a package id"
        )));
    }
    for seg in segments {
        count += 1;
        if seg.is_empty() || !seg.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_') {
            return Err(AdbError::InvalidInput(format!(
                "'{pkg}' is not a package id"
            )));
        }
    }
    if count < 2 {
        return Err(AdbError::InvalidInput(format!(
            "'{pkg}' is not a package id"
        )));
    }
    Ok(())
}

/// Validates an Android activity name (such as `.MainActivity` or `com.example.Main`).
///
/// # Errors
///
/// Returns [`AdbError::InvalidInput`] if `activity` contains invalid characters.
pub fn validate_activity_name(activity: &str) -> Result<(), AdbError> {
    let stripped = activity.strip_prefix('.').unwrap_or(activity);
    if stripped.is_empty() {
        return Err(AdbError::InvalidInput(format!(
            "'{activity}' is not an activity name"
        )));
    }
    for seg in stripped.split('.') {
        let Some(&first) = seg.as_bytes().first() else {
            return Err(AdbError::InvalidInput(format!(
                "'{activity}' is not an activity name"
            )));
        };
        if !(first.is_ascii_alphabetic() || first == b'_' || first == b'$') {
            return Err(AdbError::InvalidInput(format!(
                "'{activity}' is not an activity name"
            )));
        }
        if !seg
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'$')
        {
            return Err(AdbError::InvalidInput(format!(
                "'{activity}' is not an activity name"
            )));
        }
    }
    Ok(())
}

/// Parses the resolved `package/activity` line returned by `cmd package resolve-activity --brief`.
#[must_use]
pub fn parse_resolved_launcher_activity(stdout: &str, expected_pkg: &str) -> Option<String> {
    let last = stdout
        .lines()
        .map(str::trim)
        .rfind(|line| !line.is_empty())?;
    let (resolved_pkg, resolved_activity) = last.split_once('/')?;
    if resolved_activity.contains('/') || resolved_pkg != expected_pkg {
        return None;
    }
    validate_activity_name(resolved_activity).ok()?;
    Some(resolved_activity.to_string())
}

fn first_diagnostic_line(stdout: &str, stderr: &str, code: Option<i32>) -> String {
    stdout
        .lines()
        .chain(stderr.lines())
        .map(str::trim)
        .find(|line| !line.is_empty())
        .map_or_else(
            || match code {
                Some(c) => format!("exit {c}"),
                None => "terminated by signal".to_string(),
            },
            ToString::to_string,
        )
}

fn has_android_shell_error(output: &str) -> bool {
    output.contains("monkey aborted")
        || output
            .split(|c: char| !c.is_ascii_alphanumeric())
            .any(|word| word == "Exception" || word == "Error")
}

fn read_bounded_pipe<R: Read>(mut reader: R) -> Vec<u8> {
    let mut buf = Vec::new();
    let _ = reader
        .by_ref()
        .take(MAX_ADB_OUTPUT_BYTES)
        .read_to_end(&mut buf);
    buf
}

fn run_command_with_timeout(
    cmd: &mut Command,
    label: &str,
    timeout: Duration,
) -> Result<Output, AdbError> {
    let mut child = cmd
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|err| {
            if err.kind() == std::io::ErrorKind::NotFound {
                AdbError::NotFound
            } else {
                AdbError::Io(err)
            }
        })?;

    let stdout_handle = child
        .stdout
        .take()
        .map(|pipe| thread::spawn(move || read_bounded_pipe(pipe)));
    let stderr_handle = child
        .stderr
        .take()
        .map(|pipe| thread::spawn(move || read_bounded_pipe(pipe)));

    let deadline = Instant::now() + timeout;
    let mut poll_ms = 2u64;
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => {
                let now = Instant::now();
                if now >= deadline {
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err(AdbError::TimedOut {
                        command: label.to_string(),
                        timeout_ms: u64::try_from(timeout.as_millis()).unwrap_or(u64::MAX),
                    });
                }
                let remaining = deadline.saturating_duration_since(now);
                thread::sleep(Duration::from_millis(poll_ms).min(remaining));
                poll_ms = (poll_ms * 2).min(25);
            }
            Err(err) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(AdbError::Io(err));
            }
        }
    };

    let stdout = stdout_handle
        .and_then(|h| h.join().ok())
        .unwrap_or_default();
    let stderr = stderr_handle
        .and_then(|h| h.join().ok())
        .unwrap_or_default();

    Ok(Output {
        status,
        stdout,
        stderr,
    })
}

/// Fixed-argument wrapper around the local `adb` binary.
#[derive(Debug, Clone)]
pub struct AdbClient {
    adb_path: String,
    serial: Option<String>,
    timeout: Duration,
}

impl AdbClient {
    /// Creates an `adb` client bound to a specific device serial.
    #[must_use]
    pub fn new(serial: impl Into<String>) -> Self {
        Self {
            adb_path: "adb".to_string(),
            serial: Some(serial.into()),
            timeout: DEFAULT_ADB_TIMEOUT,
        }
    }

    /// Creates an `adb` client with no `-s` serial (for host-wide commands like `devices -l`).
    #[must_use]
    pub fn global() -> Self {
        Self {
            adb_path: "adb".to_string(),
            serial: None,
            timeout: DEFAULT_ADB_TIMEOUT,
        }
    }

    /// Overrides the `adb` binary path (for testing or custom SDK paths).
    #[must_use]
    pub fn with_adb_path(mut self, adb_path: impl Into<String>) -> Self {
        self.adb_path = adb_path.into();
        self
    }

    /// Overrides the per-command timeout applied to blocking `adb` invocations.
    #[must_use]
    pub const fn with_timeout(mut self, timeout: Duration) -> Self {
        self.timeout = timeout;
        self
    }

    /// Returns the bound device serial, if any.
    #[must_use]
    pub fn serial(&self) -> Option<&str> {
        self.serial.as_deref()
    }

    fn run_raw_with_timeout(
        &self,
        args: &[&str],
        label: &str,
        timeout: Duration,
    ) -> Result<Output, AdbError> {
        let mut cmd = Command::new(&self.adb_path);
        if let Some(serial) = &self.serial {
            cmd.arg("-s").arg(serial);
        }
        cmd.args(args);
        run_command_with_timeout(&mut cmd, label, timeout)
    }

    fn run_raw(&self, args: &[&str], label: &str) -> Result<Output, AdbError> {
        self.run_raw_with_timeout(args, label, self.timeout)
    }

    fn run_shell_checked_with_timeout(
        &self,
        shell_args: &[&str],
        label: &str,
        timeout: Duration,
    ) -> Result<String, AdbError> {
        let mut args = Vec::with_capacity(shell_args.len() + 1);
        args.push("shell");
        args.extend_from_slice(shell_args);
        let output = self.run_raw_with_timeout(&args, label, timeout)?;
        let stdout = String::from_utf8_lossy(&output.stdout).into_owned();
        let stderr = String::from_utf8_lossy(&output.stderr).into_owned();
        let combined = format!("{stdout}\n{stderr}");
        if !output.status.success() || has_android_shell_error(&combined) {
            return Err(AdbError::CommandFailed {
                command: label.to_string(),
                code: output.status.code(),
                detail: first_diagnostic_line(&stdout, &stderr, output.status.code()),
            });
        }
        Ok(stdout)
    }

    fn run_shell_checked(&self, shell_args: &[&str], label: &str) -> Result<String, AdbError> {
        self.run_shell_checked_with_timeout(shell_args, label, self.timeout)
    }

    /// Lists all devices reported by `adb devices -l`.
    ///
    /// # Errors
    ///
    /// Returns [`AdbError::NotFound`] if `adb` is missing, [`AdbError::TimedOut`] if the
    /// command exceeds its timeout, or [`AdbError::CommandFailed`] if `adb devices -l` fails.
    pub fn list_devices(&self) -> Result<Vec<AdbDevice>, AdbError> {
        let mut cmd = Command::new(&self.adb_path);
        cmd.args(["devices", "-l"]);
        let output = run_command_with_timeout(&mut cmd, "devices -l", self.timeout)?;
        let stdout = String::from_utf8_lossy(&output.stdout);
        let stderr = String::from_utf8_lossy(&output.stderr);
        if !output.status.success() {
            return Err(AdbError::CommandFailed {
                command: "devices -l".to_string(),
                code: output.status.code(),
                detail: first_diagnostic_line(&stdout, &stderr, output.status.code()),
            });
        }
        Ok(parse_adb_devices(&stdout))
    }

    /// Reads the active display size via `adb shell wm size`.
    ///
    /// # Errors
    ///
    /// Returns an error if `adb` fails or returns an unparseable `wm size` reply.
    pub fn wm_size(&self) -> Result<ScreenSize, AdbError> {
        let output = self.run_raw(&["shell", "wm", "size"], "shell wm size")?;
        let stdout = String::from_utf8_lossy(&output.stdout);
        let stderr = String::from_utf8_lossy(&output.stderr);
        if !output.status.success() {
            return Err(AdbError::CommandFailed {
                command: "shell wm size".to_string(),
                code: output.status.code(),
                detail: first_diagnostic_line(&stdout, &stderr, output.status.code()),
            });
        }
        parse_wm_size(&stdout).ok_or_else(|| {
            AdbError::Parse(format!("unrecognized wm size output: {}", stdout.trim()))
        })
    }

    /// Dumps the raw Android accessibility hierarchy XML via `uiautomator dump`.
    ///
    /// # Errors
    ///
    /// Returns an error if both `/dev/tty` streaming and fallback file dump fail.
    pub fn dump_ui_xml(&self) -> Result<String, AdbError> {
        let direct = self.run_raw(
            &["exec-out", "uiautomator", "dump", "/dev/tty"],
            "exec-out uiautomator dump",
        )?;
        let direct_text = String::from_utf8_lossy(&direct.stdout);
        if let (Some(start), Some(end)) = (direct_text.find('<'), direct_text.rfind("</hierarchy>"))
        {
            if start < end {
                return Ok(direct_text[start..end + "</hierarchy>".len()].to_string());
            }
        }

        let dump_path = format!("/data/local/tmp/lusor-ui-{}.xml", std::process::id());
        let dump_result = self.run_shell_checked(
            &["uiautomator", "dump", &dump_path],
            "shell uiautomator dump",
        );
        let read_result = match dump_result {
            Ok(_) => self.run_raw(&["exec-out", "cat", &dump_path], "exec-out cat"),
            Err(err) => {
                let _ = self.run_raw(&["shell", "rm", "-f", &dump_path], "shell rm");
                return Err(err);
            }
        };
        let _ = self.run_raw(&["shell", "rm", "-f", &dump_path], "shell rm");

        let cat_out = read_result?;
        let xml = String::from_utf8_lossy(&cat_out.stdout).into_owned();
        if !xml.contains("<hierarchy") {
            return Err(AdbError::Parse(format!(
                "uiautomator dump returned no hierarchy: {}",
                xml.trim().chars().take(200).collect::<String>()
            )));
        }
        Ok(xml)
    }

    /// Captures, parses, and formats the current Android UI tree in a single XML pass.
    ///
    /// # Errors
    ///
    /// Returns an error if `uiautomator dump` fails.
    pub fn capture_ui(&self) -> Result<AndroidUiCapture, AdbError> {
        let xml = self.dump_ui_xml()?;
        let physical = self.wm_size().ok();
        let parsed = parse_uiautomator_hierarchy(&xml, physical);
        let formatted = format_elements(&parsed.nodes, &FormatOptions::default());
        Ok(AndroidUiCapture {
            nodes: parsed.nodes,
            formatted,
            screen: parsed.screen,
            package_name: parsed.package_name,
            rotation: parsed.rotation,
        })
    }

    /// Dispatches a tap at `(x, y)` via `adb shell input tap`.
    ///
    /// # Errors
    ///
    /// Returns an error if `adb` fails.
    pub fn tap(&self, x: i32, y: i32) -> Result<(), AdbError> {
        let xs = x.to_string();
        let ys = y.to_string();
        self.run_shell_checked(&["input", "tap", &xs, &ys], "shell input tap")?;
        Ok(())
    }

    /// Dispatches a swipe via `adb shell input swipe`.
    ///
    /// # Errors
    ///
    /// Returns an error if `adb` fails.
    pub fn swipe(
        &self,
        x1: i32,
        y1: i32,
        x2: i32,
        y2: i32,
        duration_ms: u32,
    ) -> Result<(), AdbError> {
        let x1s = x1.to_string();
        let y1s = y1.to_string();
        let x2s = x2.to_string();
        let y2s = y2.to_string();
        let ms = duration_ms.clamp(1, 60_000).to_string();
        self.run_shell_checked(
            &["input", "swipe", &x1s, &y1s, &x2s, &y2s, &ms],
            "shell input swipe",
        )?;
        Ok(())
    }

    /// Dispatches a long press by holding at `(x, y)` for `duration_ms`.
    ///
    /// # Errors
    ///
    /// Returns an error if `adb` fails.
    pub fn long_press(&self, x: i32, y: i32, duration_ms: u32) -> Result<(), AdbError> {
        self.swipe(x, y, x, y, duration_ms.clamp(1, 10_000))
    }

    /// Dispatches one Android `KeyEvent` code via `adb shell input keyevent`.
    ///
    /// # Errors
    ///
    /// Returns an error if `adb` fails.
    pub fn keyevent(&self, keycode: u32) -> Result<(), AdbError> {
        let ks = keycode.to_string();
        self.run_shell_checked(&["input", "keyevent", &ks], "shell input keyevent")?;
        Ok(())
    }

    /// Clears the currently focused Android text field.
    ///
    /// Uses `input keycombination 113 29` (Ctrl+A) plus `KEYCODE_DEL` when supported,
    /// falling back to `KEYCODE_MOVE_END` plus 200 `KEYCODE_DEL` events on older Android builds.
    ///
    /// # Errors
    ///
    /// Returns an error if `adb` fails.
    pub fn clear_focused(&self) -> Result<(), AdbError> {
        if let Ok(out) = self.run_raw(
            &["shell", "input", "keycombination", "113", "29"],
            "shell input keycombination",
        ) {
            let stdout = String::from_utf8_lossy(&out.stdout);
            let stderr = String::from_utf8_lossy(&out.stderr);
            let combined = format!("{stdout}\n{stderr}");
            let lower = combined.to_ascii_lowercase();
            let select_all_ok = out.status.success()
                && !has_android_shell_error(&combined)
                && !lower.contains("unknown command")
                && !lower.contains("usage:");
            if select_all_ok {
                return self.keyevent(KEYCODE_DEL);
            }
        }
        self.keyevent(KEYCODE_MOVE_END)?;
        let mut del_args = Vec::with_capacity(2 + CLEAR_FALLBACK_DEL_COUNT);
        del_args.push("input");
        del_args.push("keyevent");
        del_args.extend(std::iter::repeat_n("67", CLEAR_FALLBACK_DEL_COUNT));
        self.run_shell_checked(&del_args, "shell input keyevent")?;
        Ok(())
    }

    /// Types text into the focused Android field.
    ///
    /// ASCII lines use `input text`; non-ASCII lines (such as Korean Hangul)
    /// set the clipboard via `cmd clipboard set-text` and send `KEYCODE_PASTE`.
    /// If `cmd clipboard` is unsupported (including exit-0 `No shell command implementation.`),
    /// returns an error without pasting stale clipboard contents.
    ///
    /// # Errors
    ///
    /// Returns [`AdbError::InvalidInput`] if `text` is empty, contains NUL bytes, or exceeds
    /// [`MAX_TEXT_CHARS`], or [`AdbError::CommandFailed`] / [`AdbError::TimedOut`] if `adb` fails.
    pub fn text(&self, text: &str) -> Result<(), AdbError> {
        validate_text(text)?;

        for (idx, line) in text.split('\n').enumerate() {
            let line = line.strip_suffix('\r').unwrap_or(line);
            if idx > 0 {
                self.keyevent(KEYCODE_ENTER)?;
            }
            if line.is_empty() {
                continue;
            }
            if line.is_ascii() {
                for chunk in encode_adb_text_args(line) {
                    let chunk_timeout = self.timeout.saturating_add(Duration::from_millis(
                        (chunk.len() as u64).saturating_mul(50),
                    ));
                    self.run_shell_checked_with_timeout(
                        &["input", "text", &chunk],
                        "shell input text",
                        chunk_timeout,
                    )?;
                }
            } else {
                let quoted = single_quote_sh(line);
                let output = self.run_raw(
                    &["shell", "cmd", "clipboard", "set-text", &quoted],
                    "shell cmd clipboard set-text",
                )?;
                let stdout = String::from_utf8_lossy(&output.stdout);
                let stderr = String::from_utf8_lossy(&output.stderr);
                if let Some(reason) = clipboard_unsupported_reason(&stdout, &stderr) {
                    return Err(AdbError::CommandFailed {
                        command: "shell cmd clipboard set-text".to_string(),
                        code: output.status.code(),
                        detail: format!(
                            "clipboard input is unsupported on this device ({reason}); refusing to paste stale clipboard"
                        ),
                    });
                }
                let combined = format!("{stdout}\n{stderr}");
                if !output.status.success() || has_android_shell_error(&combined) {
                    return Err(AdbError::CommandFailed {
                        command: "shell cmd clipboard set-text".to_string(),
                        code: output.status.code(),
                        detail: first_diagnostic_line(&stdout, &stderr, output.status.code()),
                    });
                }
                self.keyevent(KEYCODE_PASTE)?;
            }
        }
        Ok(())
    }

    /// Launches an Android application via `am start` (with launcher-activity
    /// resolution and `monkey` fallback).
    ///
    /// # Errors
    ///
    /// Returns [`AdbError::InvalidInput`] if `package` or `activity` is malformed,
    /// or [`AdbError::CommandFailed`] if launch fails.
    pub fn am_start(&self, package: &str, activity: Option<&str>) -> Result<(), AdbError> {
        validate_package_name(package)?;
        if let Some(act) = activity {
            validate_activity_name(act)?;
            let component = single_quote_sh(&format!("{package}/{act}"));
            self.run_shell_checked(&["am", "start", "-W", "-n", &component], "shell am start")?;
            return Ok(());
        }

        if let Ok(resolved_out) = self.run_raw(
            &[
                "shell",
                "cmd",
                "package",
                "resolve-activity",
                "--brief",
                "-a",
                "android.intent.action.MAIN",
                "-c",
                "android.intent.category.LAUNCHER",
                package,
            ],
            "shell cmd package resolve-activity",
        ) {
            if resolved_out.status.success() {
                let text = String::from_utf8_lossy(&resolved_out.stdout);
                if let Some(resolved_act) = parse_resolved_launcher_activity(&text, package) {
                    let component = single_quote_sh(&format!("{package}/{resolved_act}"));
                    if self
                        .run_shell_checked(
                            &[
                                "am",
                                "start",
                                "-W",
                                "-a",
                                "android.intent.action.MAIN",
                                "-c",
                                "android.intent.category.LAUNCHER",
                                "-n",
                                &component,
                            ],
                            "shell am start",
                        )
                        .is_ok()
                    {
                        return Ok(());
                    }
                }
            }
        }

        self.run_shell_checked(
            &[
                "monkey",
                "-p",
                package,
                "-c",
                "android.intent.category.LAUNCHER",
                "1",
            ],
            "shell monkey",
        )?;
        Ok(())
    }

    /// Stops an Android application via `adb shell am force-stop`.
    ///
    /// # Errors
    ///
    /// Returns [`AdbError::InvalidInput`] for an invalid package name or
    /// [`AdbError::CommandFailed`] if `am force-stop` fails.
    pub fn force_stop(&self, package: &str) -> Result<(), AdbError> {
        validate_package_name(package)?;
        self.run_shell_checked(&["am", "force-stop", package], "shell am force-stop")?;
        Ok(())
    }

    /// Creates an `adb forward` port mapping and returns trimmed stdout.
    ///
    /// # Errors
    ///
    /// Returns [`AdbError::CommandFailed`] if `adb forward` exits non-zero.
    pub fn forward(&self, local: &str, remote: &str) -> Result<String, AdbError> {
        self.forward_with_args(&["forward", local, remote], "forward")
    }

    /// Creates an `adb forward --no-rebind` port mapping and returns trimmed stdout.
    ///
    /// # Errors
    ///
    /// Returns [`AdbError::CommandFailed`] if `local` is already forwarded or `adb` fails.
    pub fn forward_no_rebind(&self, local: &str, remote: &str) -> Result<String, AdbError> {
        self.forward_with_args(
            &["forward", "--no-rebind", local, remote],
            "forward --no-rebind",
        )
    }

    fn forward_with_args(&self, args: &[&str], label: &str) -> Result<String, AdbError> {
        let output = self.run_raw(args, label)?;
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        let stderr = String::from_utf8_lossy(&output.stderr);
        if !output.status.success() {
            return Err(AdbError::CommandFailed {
                command: label.to_string(),
                code: output.status.code(),
                detail: first_diagnostic_line(&stdout, &stderr, output.status.code()),
            });
        }
        Ok(stdout)
    }

    /// Removes an existing `adb forward` local port mapping.
    ///
    /// # Errors
    ///
    /// Returns [`AdbError::CommandFailed`] if `adb forward --remove` fails for a reason
    /// other than the listener already being absent.
    pub fn forward_remove(&self, local: &str) -> Result<(), AdbError> {
        let output = self.run_raw(&["forward", "--remove", local], "forward --remove")?;
        let stdout = String::from_utf8_lossy(&output.stdout);
        let stderr = String::from_utf8_lossy(&output.stderr);
        if !output.status.success() {
            let combined = format!("{stdout}\n{stderr}").to_ascii_lowercase();
            if !combined.contains("not found") {
                return Err(AdbError::CommandFailed {
                    command: "forward --remove".to_string(),
                    code: output.status.code(),
                    detail: first_diagnostic_line(&stdout, &stderr, output.status.code()),
                });
            }
        }
        Ok(())
    }

    /// Forwards Chrome's Android `DevTools` socket (`localabstract:chrome_devtools_remote`).
    ///
    /// When `requested_port` is `Some(port)`, uses `adb forward --no-rebind` so an existing
    /// forward on that port is never overwritten. When `None`, passes `tcp:0` for an ephemeral port.
    ///
    /// # Errors
    ///
    /// Returns an error if `adb forward` fails or returns an invalid port.
    pub fn forward_chrome_cdp(&self, requested_port: Option<u16>) -> Result<u16, AdbError> {
        match requested_port {
            Some(0) => Err(AdbError::InvalidInput(
                "port must be between 1 and 65535".to_string(),
            )),
            Some(port) => {
                let local = format!("tcp:{port}");
                let _ = self.forward_no_rebind(&local, "localabstract:chrome_devtools_remote")?;
                Ok(port)
            }
            None => {
                let printed = self.forward("tcp:0", "localabstract:chrome_devtools_remote")?;
                let parsed = printed
                    .parse::<u16>()
                    .ok()
                    .filter(|&p| p > 0)
                    .ok_or_else(|| {
                        AdbError::Parse(format!(
                            "adb forward tcp:0 returned invalid port: '{printed}'"
                        ))
                    })?;
                Ok(parsed)
            }
        }
    }
}

fn single_quote_sh(value: &str) -> String {
    let mut out = String::with_capacity(value.len() + 2);
    out.push('\'');
    for ch in value.chars() {
        if ch == '\'' {
            out.push_str("'\\''");
        } else {
            out.push(ch);
        }
    }
    out.push('\'');
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_adb_devices_all_states_and_transports() {
        let output = "\
* daemon not running; starting now at tcp:5037
* daemon started successfully
List of devices attached
R3CT100ABCD            device usb:1-2 product:dm1q model:SM_S911U device:dm1q transport_id:1
192.168.1.42:5555      unauthorized transport_id:2
emulator-5554          offline product:sdk_gphone64_arm64 model:sdk_gphone64_arm64 device:emu64a transport_id:3
ABC123456789           no permissions (user in plugdev group; are your udev rules wrong?); see [http://developer.android.com/tools/device.html] usb:1-4 transport_id:4
adb-R5CX123._adb-tls-connect._tcp device product:b0q model:Pixel_9 transport_id:5
";

        let devices = parse_adb_devices(output);
        assert_eq!(devices.len(), 5);

        assert_eq!(devices[0].serial, "R3CT100ABCD");
        assert_eq!(devices[0].state, AdbDeviceState::Device);
        assert_eq!(devices[0].connection, AdbConnection::Usb);
        assert_eq!(devices[0].model.as_deref(), Some("SM_S911U"));
        assert!(devices[0].state.recovery_hint().is_none());

        assert_eq!(devices[1].serial, "192.168.1.42:5555");
        assert_eq!(devices[1].state, AdbDeviceState::Unauthorized);
        assert_eq!(devices[1].connection, AdbConnection::Wifi);
        assert!(devices[1]
            .state
            .recovery_hint()
            .unwrap_or("")
            .contains("authorization prompt"));

        assert_eq!(devices[2].serial, "emulator-5554");
        assert_eq!(devices[2].state, AdbDeviceState::Offline);
        assert_eq!(devices[2].connection, AdbConnection::Emulator);
        assert!(devices[2]
            .state
            .recovery_hint()
            .unwrap_or("")
            .contains("Reconnect the offline"));

        assert_eq!(devices[3].serial, "ABC123456789");
        assert_eq!(devices[3].state, AdbDeviceState::NoPermissions);
        assert_eq!(devices[3].connection, AdbConnection::Usb);
        assert_eq!(devices[3].transport_id.as_deref(), Some("4"));
        assert!(devices[3]
            .state
            .recovery_hint()
            .unwrap_or("")
            .contains("udev rules"));

        assert_eq!(devices[4].state, AdbDeviceState::Device);
        assert_eq!(devices[4].connection, AdbConnection::Wifi);

        let steps = adb_recovery_steps(&devices);
        assert_eq!(steps.len(), 3);
    }

    #[test]
    fn parses_wm_size_physical_and_override() {
        assert_eq!(
            parse_wm_size("Physical size: 1080x2400\n"),
            Some(ScreenSize::new(1080, 2400))
        );
        assert_eq!(
            parse_wm_size("Physical size: 1080x2400\nOverride size: 720x1600\n"),
            Some(ScreenSize::new(720, 1600))
        );
        assert_eq!(parse_wm_size("Physical size: 0x2400\n"), None);
        assert_eq!(parse_wm_size(""), None);
    }

    #[test]
    fn encodes_adb_text_with_spaces_punctuation_and_percent_s() {
        assert_eq!(encode_adb_text_args("hello world"), vec!["hello%sworld"]);
        assert_eq!(encode_adb_text_args("a+b=c"), vec!["a\\+b\\=c"]);
        assert_eq!(encode_adb_text_args("100%safe"), vec!["100\\%", "safe"]);
    }

    #[test]
    fn validates_package_activity_and_text_limits() {
        assert!(validate_package_name("com.android.settings").is_ok());
        assert!(validate_package_name("settings").is_err());
        assert!(validate_package_name("com.bad;rm -rf /").is_err());
        assert!(validate_activity_name(".MainActivity").is_ok());
        assert!(validate_activity_name("com.example.Main$Inner").is_ok());
        assert!(validate_activity_name(";id").is_err());
        assert_eq!(
            parse_resolved_launcher_activity(
                "priority=0 preferredOrder=0\ncom.android.settings/.Settings\n",
                "com.android.settings"
            )
            .as_deref(),
            Some(".Settings")
        );
        assert!(validate_text("").is_err());
        assert!(validate_text("hello\0world").is_err());
        assert!(validate_text(&"a".repeat(MAX_TEXT_CHARS + 1)).is_err());
        assert!(validate_text(&"a".repeat(MAX_TEXT_CHARS)).is_ok());
    }

    #[cfg(unix)]
    static STUB_ADB_TEST_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

    #[cfg(unix)]
    fn write_stub_adb(dir: &std::path::Path, script_body: &str) -> std::path::PathBuf {
        use std::os::unix::fs::PermissionsExt;
        let path = dir.join("adb-stub");
        let full = format!("#!/bin/sh\n{script_body}\n");
        std::fs::write(&path, full).expect("write stub");
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).expect("chmod");
        path
    }

    #[cfg(unix)]
    #[test]
    fn refuses_hangul_clipboard_when_cmd_reports_no_shell_command_implementation_without_pasting() {
        let _guard = STUB_ADB_TEST_LOCK
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let tmp = tempfile::tempdir().expect("tempdir");
        let log = tmp.path().join("calls.log");
        let stub = write_stub_adb(
            tmp.path(),
            &format!(
                r#"printf '%s\n' "$*" >> "{}"
if [ "$4" = "cmd" ] && [ "$5" = "clipboard" ]; then
  printf 'No shell command implementation.\n'
  exit 0
fi
exit 0"#,
                log.display()
            ),
        );

        let client = AdbClient::new("emulator-5554").with_adb_path(stub.display().to_string());
        let err = client
            .text("강남 맛집")
            .expect_err("must refuse unsupported clipboard");
        assert!(matches!(err, AdbError::CommandFailed { .. }));
        assert!(err.to_string().contains("No shell command implementation."));

        let calls = std::fs::read_to_string(&log).expect("read log");
        assert!(calls.contains("cmd clipboard set-text"));
        assert!(
            !calls.contains("keyevent 279"),
            "must never paste stale clipboard when set-text is unsupported: {calls}"
        );
    }

    #[cfg(unix)]
    #[test]
    fn clear_focused_fallback_sends_200_del_keyevents() {
        let _guard = STUB_ADB_TEST_LOCK
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let tmp = tempfile::tempdir().expect("tempdir");
        let log = tmp.path().join("calls.log");
        let stub = write_stub_adb(
            tmp.path(),
            &format!(
                r#"printf '%s\n' "$*" >> "{}"
if [ "$4" = "input" ] && [ "$5" = "keycombination" ]; then
  printf "Error: Unknown command 'keycombination'\n" >&2
  exit 1
fi
exit 0"#,
                log.display()
            ),
        );

        let client = AdbClient::new("emulator-5554").with_adb_path(stub.display().to_string());
        client.clear_focused().expect("clear fallback");

        let calls = std::fs::read_to_string(&log).expect("read log");
        let lines: Vec<&str> = calls.lines().collect();
        assert_eq!(lines.len(), 3);
        assert!(lines[1].ends_with("shell input keyevent 123"));
        let del_count = lines[2]
            .split_whitespace()
            .filter(|tok| *tok == "67")
            .count();
        assert_eq!(del_count, CLEAR_FALLBACK_DEL_COUNT);
    }

    #[cfg(unix)]
    #[test]
    fn times_out_and_reaps_hanging_adb_child() {
        let _guard = STUB_ADB_TEST_LOCK
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let tmp = tempfile::tempdir().expect("tempdir");
        let stub = write_stub_adb(tmp.path(), "exec sleep 5");
        let client = AdbClient::new("emulator-5554")
            .with_adb_path(stub.display().to_string())
            .with_timeout(Duration::from_millis(150));

        let started = Instant::now();
        let err = client.tap(10, 20).expect_err("must time out");
        assert!(matches!(err, AdbError::TimedOut { .. }));
        assert!(
            started.elapsed() < Duration::from_secs(2),
            "timeout took too long: {:?}",
            started.elapsed()
        );
    }

    #[cfg(unix)]
    #[test]
    fn forward_chrome_cdp_uses_no_rebind_for_explicit_port() {
        let _guard = STUB_ADB_TEST_LOCK
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let tmp = tempfile::tempdir().expect("tempdir");
        let log = tmp.path().join("calls.log");
        let stub = write_stub_adb(
            tmp.path(),
            &format!(
                r#"printf '%s\n' "$*" >> "{}"
if [ "$4" = "tcp:0" ]; then
  printf '41234\n'
fi
exit 0"#,
                log.display()
            ),
        );

        let client = AdbClient::new("emulator-5554").with_adb_path(stub.display().to_string());
        assert_eq!(client.forward_chrome_cdp(Some(9222)).expect("port"), 9222);
        assert_eq!(client.forward_chrome_cdp(None).expect("ephemeral"), 41234);

        let calls = std::fs::read_to_string(&log).expect("read log");
        let lines: Vec<&str> = calls.lines().collect();
        assert_eq!(
            lines[0],
            "-s emulator-5554 forward --no-rebind tcp:9222 localabstract:chrome_devtools_remote"
        );
        assert_eq!(
            lines[1],
            "-s emulator-5554 forward tcp:0 localabstract:chrome_devtools_remote"
        );
    }
}
