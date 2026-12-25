//! `lusor interact` command: deterministic `--direct` actions with cross-turn
//! snapshot ref persistence, continuity checks, and per-id file locking in
//! `~/.lusor/sessions/<id>.json`.

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use lusor_drivers::adb::{
    android_keycode_for_name, android_keycode_for_press_key, validate_activity_name,
    validate_package_name, validate_text, AdbClient, MAX_TEXT_CHARS,
};
use lusor_drivers::interact::{
    parse_snapshot_ref, FillDispatch, Frame, InteractBackend, InteractElement, InteractEngine,
    InteractError, Point, RawScreen, Selector, SnapshotScreen, Target,
};
use lusor_drivers::wda::{
    format_rect, normalize_wda_key, normalize_wda_url, parse_wda_a11y_tree, WdaClient,
};
use lusor_format::{trim_js_whitespace, Platform, PressKey, APP_ID_MAX_LEN};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::devices::probe_wda;
use crate::{
    print_error_exit, print_json_exit, print_stdout_text, take_unique_flag, try_js_fallback,
    CliError, EXIT_OK, EXIT_RUNTIME_ERROR,
};

const DEFAULT_WDA_URL: &str = "http://127.0.0.1:8100";
const WDA_PROBE_TIMEOUT: Duration = Duration::from_millis(1_500);
const DEFAULT_SWIPE_DURATION_MS: u32 = 300;
const MAX_WAIT_MS: u64 = 30_000;
const MAX_SWIPE_MS: u32 = 60_000;
const MAX_DIRECT_ACTIONS: usize = 100;
const MAX_SELECTOR_CHARS: usize = 2_048;
const STALE_LOCK_GRACE: Duration = Duration::from_millis(200);

static SESSION_TMP_COUNTER: AtomicU64 = AtomicU64::new(0);

const INTERACT_USAGE: &str = "\
lusor interact: run deterministic direct actions turn by turn with cross-turn snapshot refs.

Usage:
  lusor interact --direct <json> [--wda-url <url>] [--device <serial>] [--id <session>]
  lusor interact --id <session> --stop

Direct actions (single JSON object or JSON array):
  state, tap, fill, swipe, type, key, back, home, recent, openApp, wait

Options:
  --direct <json>    Deterministic JSON action or array of actions
  --wda-url <url>    iPhone WebDriverAgent URL
  --device <serial>  Android adb serial (or WDA URL)
  --id <session>     Existing session identifier persisted in ~/.lusor/sessions/<id>.json
  --stop             Mark the session stopped
  -h, --help         Show this help text
";

/// Persisted cross-turn session file stored in `~/.lusor/sessions/<id>.json`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersistedSession {
    /// Session identifier.
    pub id: String,
    /// Platform (`android` or `ios`).
    pub platform: Platform,
    /// Android serial or iPhone WDA URL.
    pub device: String,
    /// Explicit WDA URL when `platform == ios`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub wda_url: Option<String>,
    /// Runner instance ID reported by `/status` when `platform == ios`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub runner_instance_id: Option<String>,
    /// Monotonic snapshot sequence number across turns.
    pub seq: u64,
    /// Last active snapshot when still valid across turns.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub snapshot: Option<SnapshotScreen>,
    /// Whether `--stop` has been executed on this session.
    #[serde(default)]
    pub stopped: bool,
}

/// One validated direct action parsed from `--direct` JSON.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DirectAction {
    /// Capture current UI tree and stamp `seq` + `e0..eN` refs.
    State,
    /// Tap by `{ x, y }`, `{ ref, seq? }`, or `{ text | desc | res, index? }`.
    Tap(Target),
    /// Fill target (`{ ref, seq? }` or `{ selector }`) with text.
    Fill {
        /// Target field or iOS `PickerWheel`.
        target: Target,
        /// Text or wheel value to set.
        text: String,
        /// Whether to clear existing text before typing.
        clear: bool,
    },
    /// Swipe from start point to end point.
    Swipe {
        /// Start point.
        start: Point,
        /// End point.
        end: Point,
        /// Swipe duration in milliseconds.
        duration_ms: u32,
    },
    /// Type text into the currently focused field.
    Type {
        /// Text to type.
        text: String,
        /// Clear before typing.
        clear: bool,
    },
    /// Press a named [`PressKey`] or numeric Android keycode.
    Key {
        /// Canonical key name.
        key: Option<String>,
        /// Numeric Android keycode.
        key_code: Option<u32>,
    },
    /// Navigate back.
    Back,
    /// Navigate home.
    Home,
    /// Open recents / app switcher.
    Recent,
    /// Launch an application by package name or bundle ID.
    OpenApp {
        /// Android package name or iOS bundle ID.
        app: String,
        /// Optional Android activity name.
        activity: Option<String>,
    },
    /// Sleep for `ms` milliseconds and invalidate active refs.
    Wait {
        /// Duration in milliseconds (`1..=30000`).
        ms: u64,
    },
}

impl DirectAction {
    const fn action_type(&self) -> &'static str {
        match self {
            Self::State => "state",
            Self::Tap(_) => "tap",
            Self::Fill { .. } => "fill",
            Self::Swipe { .. } => "swipe",
            Self::Type { .. } => "type",
            Self::Key { .. } => "key",
            Self::Back => "back",
            Self::Home => "home",
            Self::Recent => "recent",
            Self::OpenApp { .. } => "openApp",
            Self::Wait { .. } => "wait",
        }
    }
}

/// Validates a session identifier so it cannot traverse outside `~/.lusor/sessions/`.
///
/// # Errors
///
/// Returns exit-2 [`CliError`] if `id` is empty, too long, or contains path separators.
pub fn validate_session_id(id: &str) -> Result<(), CliError> {
    if id.is_empty()
        || id.len() > 128
        || id == "."
        || id == ".."
        || !id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
    {
        return Err(CliError::bad_request(
            "bad_request",
            format!(
                "invalid --id \"{id}\": use letters, digits, hyphens, underscores, or dots only"
            ),
        ));
    }
    Ok(())
}

/// Returns `true` when `id` matches the JS runtime's `local-<uuid>` format.
#[must_use]
pub fn is_js_local_uuid(id: &str) -> bool {
    let Some(uuid) = id.strip_prefix("local-") else {
        return false;
    };
    let bytes = uuid.as_bytes();
    if bytes.len() != 36 {
        return false;
    }
    for (idx, &b) in bytes.iter().enumerate() {
        if matches!(idx, 8 | 13 | 18 | 23) {
            if b != b'-' {
                return false;
            }
        } else if !b.is_ascii_hexdigit() {
            return false;
        }
    }
    true
}

fn resolve_sessions_dir_path(raw: &Path) -> PathBuf {
    if raw.is_absolute() {
        raw.to_path_buf()
    } else {
        std::env::current_dir().map_or_else(|_| raw.to_path_buf(), |cwd| cwd.join(raw))
    }
}

fn default_sessions_dir() -> PathBuf {
    if let Ok(override_dir) = std::env::var("LUSOR_SESSIONS_DIR") {
        let trimmed = override_dir.trim();
        if !trimmed.is_empty() {
            return resolve_sessions_dir_path(Path::new(trimmed));
        }
    }
    let home = std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map_or_else(
            || std::env::current_dir().unwrap_or_else(|_| PathBuf::from(".")),
            PathBuf::from,
        );
    home.join(".lusor").join("sessions")
}

fn check_not_symlink(path: &Path, label: &str) -> Result<Option<fs::Metadata>, CliError> {
    match fs::symlink_metadata(path) {
        Ok(meta) => {
            if meta.file_type().is_symlink() {
                return Err(CliError::bad_request(
                    "unsafe_path",
                    format!("refusing symbolic link at {label}: {}", path.display()),
                ));
            }
            Ok(Some(meta))
        }
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(err) => Err(CliError::runtime(
            "io_error",
            format!("failed to inspect {label}: {err}"),
        )),
    }
}

fn is_macos_system_symlink(path: &Path) -> bool {
    #[cfg(target_os = "macos")]
    {
        let expected = match path.to_str() {
            Some("/var") => "private/var",
            Some("/tmp") => "private/tmp",
            Some("/etc") => "private/etc",
            _ => return false,
        };
        fs::read_link(path).is_ok_and(|target| {
            let s = target.to_string_lossy();
            s == expected || s == format!("/{expected}")
        })
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = path;
        false
    }
}

fn check_no_symlink_components(path: &Path, label: &str) -> Result<(), CliError> {
    let mut cur = PathBuf::new();
    for component in path.components() {
        match component {
            std::path::Component::Prefix(_) | std::path::Component::RootDir => {
                cur.push(component.as_os_str());
            }
            std::path::Component::CurDir => {}
            std::path::Component::ParentDir => {
                cur.push("..");
            }
            std::path::Component::Normal(part) => {
                cur.push(part);
                match fs::symlink_metadata(&cur) {
                    Ok(meta) => {
                        if meta.file_type().is_symlink() && !is_macos_system_symlink(&cur) {
                            return Err(CliError::bad_request(
                                "unsafe_path",
                                format!("refusing symbolic link at {label}: {}", cur.display()),
                            ));
                        }
                    }
                    Err(err) if err.kind() == std::io::ErrorKind::NotFound => break,
                    Err(err) => {
                        return Err(CliError::runtime(
                            "io_error",
                            format!("failed to inspect {label}: {err}"),
                        ));
                    }
                }
            }
        }
    }
    Ok(())
}

fn set_private_dir_mode(path: &Path) -> std::io::Result<()> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(path, fs::Permissions::from_mode(0o700))
    }
    #[cfg(not(unix))]
    {
        let _ = path;
        Ok(())
    }
}

fn ensure_private_dir(dir: &Path) -> Result<(), CliError> {
    ensure_private_dir_with(dir, set_private_dir_mode)
}

fn ensure_private_dir_with(
    dir: &Path,
    set_mode: impl Fn(&Path) -> std::io::Result<()>,
) -> Result<(), CliError> {
    let resolved = resolve_sessions_dir_path(dir);
    check_no_symlink_components(&resolved, "sessions directory")?;
    let mut ancestors = Vec::new();
    let mut cur = resolved.clone();
    while !cur.exists() {
        ancestors.push(cur.clone());
        if !cur.pop() {
            break;
        }
    }
    if let Some(meta) = check_not_symlink(&cur, "session ancestor")? {
        if !meta.is_dir() {
            return Err(CliError::bad_request(
                "unsafe_path",
                format!(
                    "session directory ancestor is not a directory: {}",
                    cur.display()
                ),
            ));
        }
    }
    for to_create in ancestors.into_iter().rev() {
        check_not_symlink(&to_create, "session directory")?;
        if let Err(err) = fs::create_dir(&to_create) {
            if err.kind() != std::io::ErrorKind::AlreadyExists {
                return Err(CliError::runtime(
                    "io_error",
                    format!(
                        "failed to create session dir {}: {err}",
                        to_create.display()
                    ),
                ));
            }
        }
        set_mode(&to_create).map_err(|err| {
            CliError::runtime(
                "io_error",
                format!("failed to set 0700 on {}: {err}", to_create.display()),
            )
        })?;
    }
    if let Some(meta) = check_not_symlink(&resolved, "sessions directory")? {
        if !meta.is_dir() {
            return Err(CliError::bad_request(
                "unsafe_path",
                format!("sessions path is not a directory: {}", resolved.display()),
            ));
        }
        set_mode(&resolved).map_err(|err| {
            CliError::runtime(
                "io_error",
                format!("failed to set 0700 on {}: {err}", resolved.display()),
            )
        })?;
    }
    Ok(())
}

/// Exclusive per-session lock guard held across load, execute, save, and `--stop`.
#[derive(Debug)]
pub struct SessionLockGuard {
    path: PathBuf,
    payload: String,
}

impl SessionLockGuard {
    /// Acquires an exclusive lock file for `id` under `sessions_dir`.
    ///
    /// # Errors
    ///
    /// Returns exit-2 [`CliError`] with code `"busy"` on contention, `"unsafe_path"` on
    /// symlink violations, or exit-1 `"io_error"` on filesystem failure.
    pub fn acquire(sessions_dir: &Path, id: &str) -> Result<Self, CliError> {
        validate_session_id(id)?;
        let resolved_dir = resolve_sessions_dir_path(sessions_dir);
        ensure_private_dir(&resolved_dir)?;

        let lock_path = resolved_dir.join(format!("{id}.lock"));
        let seq = SESSION_TMP_COUNTER.fetch_add(1, Ordering::Relaxed);
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |d| d.as_nanos());
        let payload = format!("{}:{seq}:{nanos:x}\n", std::process::id());

        for attempt in 0..2 {
            if let Some(meta) = check_not_symlink(&lock_path, "session lock")? {
                if !meta.is_file() {
                    return Err(CliError::bad_request(
                        "unsafe_path",
                        format!(
                            "session lock is not a regular file: {}",
                            lock_path.display()
                        ),
                    ));
                }
            }

            let mut opts = OpenOptions::new();
            opts.write(true).create_new(true);
            #[cfg(unix)]
            {
                use std::os::unix::fs::OpenOptionsExt;
                opts.mode(0o600);
            }
            match opts.open(&lock_path) {
                Ok(mut file) => {
                    if let Err(err) = file
                        .write_all(payload.as_bytes())
                        .and_then(|()| file.flush())
                    {
                        drop(file);
                        let _ = fs::remove_file(&lock_path);
                        return Err(CliError::runtime(
                            "io_error",
                            format!("failed to write session lock: {err}"),
                        ));
                    }
                    return Ok(Self {
                        path: lock_path,
                        payload,
                    });
                }
                Err(err) if err.kind() == std::io::ErrorKind::AlreadyExists => {
                    if attempt == 0 && try_reclaim_stale_lock(&lock_path) {
                        continue;
                    }
                    return Err(CliError::bad_request(
                        "busy",
                        format!(
                            "interact {id} already has a turn running; wait for it to finish before starting another turn"
                        ),
                    ));
                }
                Err(err) => {
                    return Err(CliError::runtime(
                        "io_error",
                        format!("failed to acquire session lock: {err}"),
                    ));
                }
            }
        }

        Err(CliError::bad_request(
            "busy",
            format!(
                "interact {id} already has a turn running; wait for it to finish before starting another turn"
            ),
        ))
    }
}

impl Drop for SessionLockGuard {
    fn drop(&mut self) {
        if fs::symlink_metadata(&self.path).is_ok_and(|m| m.is_file())
            && fs::read_to_string(&self.path).is_ok_and(|raw| raw == self.payload)
        {
            let _ = fs::remove_file(&self.path);
        }
    }
}

#[cfg(target_os = "linux")]
fn try_reclaim_stale_lock(lock_path: &Path) -> bool {
    let Ok(meta) = fs::symlink_metadata(lock_path) else {
        return false;
    };
    if !meta.is_file() {
        return false;
    }
    let Ok(modified) = meta.modified() else {
        return false;
    };
    let Ok(age) = SystemTime::now().duration_since(modified) else {
        return false;
    };
    if age < STALE_LOCK_GRACE {
        return false;
    }
    let Ok(raw) = fs::read_to_string(lock_path) else {
        return false;
    };
    let Some(pid_str) = raw.trim().split(':').next() else {
        return false;
    };
    let Ok(holder_pid) = pid_str.parse::<u32>() else {
        return false;
    };
    if holder_pid == 0 || holder_pid == std::process::id() {
        return false;
    }
    let proc_root = Path::new("/proc");
    if !proc_root.is_dir() || proc_root.join(holder_pid.to_string()).exists() {
        return false;
    }
    fs::remove_file(lock_path).is_ok()
}

#[cfg(not(target_os = "linux"))]
fn try_reclaim_stale_lock(_lock_path: &Path) -> bool {
    let _ = STALE_LOCK_GRACE;
    false
}

/// Loads a persisted session from `<sessions_dir>/<id>.json`, refusing symlinks.
///
/// # Errors
///
/// Returns [`CliError`] if `id` is invalid, a symlink is encountered, or the session does not exist.
pub fn load_session(sessions_dir: &Path, id: &str) -> Result<PersistedSession, CliError> {
    validate_session_id(id)?;
    let resolved_dir = resolve_sessions_dir_path(sessions_dir);
    check_no_symlink_components(&resolved_dir, "sessions directory")?;
    let path = resolved_dir.join(format!("{id}.json"));
    let Some(meta) = check_not_symlink(&path, "session file")? else {
        return Err(CliError::bad_request(
            "not_found",
            format!("no session \"{id}\" found in {}", resolved_dir.display()),
        ));
    };
    if !meta.is_file() {
        return Err(CliError::bad_request(
            "unsafe_path",
            format!("session path is not a regular file: {}", path.display()),
        ));
    }
    let raw = fs::read_to_string(&path).map_err(|err| {
        CliError::runtime("io_error", format!("failed to read session file: {err}"))
    })?;
    let session: PersistedSession = serde_json::from_str(&raw).map_err(|err| {
        CliError::bad_request(
            "invalid_session",
            format!("corrupt session file {id}: {err}"),
        )
    })?;
    if session.id != id {
        return Err(CliError::bad_request(
            "invalid_session",
            format!("session file id mismatch for \"{id}\""),
        ));
    }
    Ok(session)
}

/// Saves a [`PersistedSession`] atomically to `<sessions_dir>/<id>.json` with `0o700`/`0o600` modes.
///
/// # Errors
///
/// Returns [`CliError`] on invalid `id`, symlink detection, or write failure.
pub fn save_session(sessions_dir: &Path, session: &PersistedSession) -> Result<(), CliError> {
    validate_session_id(&session.id)?;
    let resolved_dir = resolve_sessions_dir_path(sessions_dir);
    ensure_private_dir(&resolved_dir)?;

    let path = resolved_dir.join(format!("{}.json", session.id));
    if let Some(meta) = check_not_symlink(&path, "session file")? {
        if !meta.is_file() {
            return Err(CliError::bad_request(
                "unsafe_path",
                format!("session path is not a regular file: {}", path.display()),
            ));
        }
    }

    let encoded = serde_json::to_string_pretty(session).map_err(|err| {
        CliError::runtime(
            "serialize_error",
            format!("failed to encode session: {err}"),
        )
    })?;
    let seq = SESSION_TMP_COUNTER.fetch_add(1, Ordering::Relaxed);
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_nanos());
    let tmp_path = resolved_dir.join(format!(
        ".lusor-sess-{}-{seq}-{nanos}.tmp",
        std::process::id()
    ));

    let write_res = (|| -> Result<(), CliError> {
        let mut opts = OpenOptions::new();
        opts.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            opts.mode(0o600);
        }
        let mut file = opts.open(&tmp_path).map_err(|err| {
            CliError::runtime(
                "io_error",
                format!("failed to create session temp file: {err}"),
            )
        })?;
        file.write_all(encoded.as_bytes()).map_err(|err| {
            CliError::runtime("io_error", format!("failed to write session file: {err}"))
        })?;
        file.write_all(b"\n").map_err(|err| {
            CliError::runtime(
                "io_error",
                format!("failed to write session newline: {err}"),
            )
        })?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&tmp_path, fs::Permissions::from_mode(0o600)).map_err(|err| {
                CliError::runtime("io_error", format!("failed to chmod session file: {err}"))
            })?;
        }
        drop(file);
        check_not_symlink(&path, "session file")?;
        fs::rename(&tmp_path, &path).map_err(|err| {
            CliError::runtime("io_error", format!("failed to replace session file: {err}"))
        })?;
        Ok(())
    })();

    if write_res.is_err() {
        let _ = fs::remove_file(&tmp_path);
    }
    write_res
}

fn generate_session_id() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_nanos());
    let seq = SESSION_TMP_COUNTER.fetch_add(1, Ordering::Relaxed);
    format!("local-{}-{seq}-{nanos:x}", std::process::id())
}

fn reject_unknown_fields(
    obj: &serde_json::Map<String, Value>,
    allowed: &[&str],
    label: &str,
) -> Result<(), CliError> {
    for key in obj.keys() {
        if !allowed.contains(&key.as_str()) {
            return Err(CliError::bad_request(
                "bad_request",
                format!("{label} does not take \"{key}\""),
            ));
        }
    }
    Ok(())
}

fn validate_direct_text(val: Option<&Value>, label: &str) -> Result<String, CliError> {
    let text = val.and_then(Value::as_str).ok_or_else(|| {
        CliError::bad_request(
            "bad_request",
            format!("{label} text must be a string of 1 to {MAX_TEXT_CHARS} characters"),
        )
    })?;
    if text.is_empty() || text.encode_utf16().count() > MAX_TEXT_CHARS {
        return Err(CliError::bad_request(
            "bad_request",
            format!("{label} text must be a string of 1 to {MAX_TEXT_CHARS} characters"),
        ));
    }
    if text.contains('\0') {
        return Err(CliError::bad_request(
            "bad_request",
            format!("{label} text must not contain NUL bytes"),
        ));
    }
    Ok(text.to_string())
}

fn parse_validated_ref(
    obj: &serde_json::Map<String, Value>,
    label: &str,
) -> Result<Target, CliError> {
    let raw = obj.get("ref").and_then(Value::as_str).ok_or_else(|| {
        CliError::bad_request("bad_request", format!("{label} ref must be a string"))
    })?;
    if raw.contains('\0') {
        return Err(CliError::bad_request(
            "bad_request",
            format!("{label} ref must not contain NUL bytes"),
        ));
    }
    let seq = match obj.get("seq") {
        None => None,
        Some(v) => Some(v.as_u64().ok_or_else(|| {
            CliError::bad_request(
                "bad_request",
                format!("{label} seq must be a non-negative integer"),
            )
        })?),
    };
    let parsed = parse_snapshot_ref(raw, seq)
        .map_err(|err| CliError::bad_request("bad_request", format!("{label} {err}")))?;
    Ok(Target::Ref {
        r#ref: parsed.canonical_ref,
        seq: parsed.expected_seq,
    })
}

fn parse_non_neg_i32(val: &Value, name: &str) -> Result<i32, CliError> {
    let n = val
        .as_f64()
        .filter(|v| v.is_finite() && *v >= 0.0)
        .ok_or_else(|| {
            CliError::bad_request(
                "bad_request",
                format!("{name} must be a non-negative number"),
            )
        })?;
    #[allow(clippy::cast_possible_truncation)]
    let rounded = n.round() as i64;
    i32::try_from(rounded).map_err(|_| {
        CliError::bad_request("bad_request", format!("{name} is out of coordinate range"))
    })
}

fn parse_selector_obj(
    obj: &serde_json::Map<String, Value>,
    label: &str,
    check_unknown: bool,
) -> Result<Selector, CliError> {
    if check_unknown {
        reject_unknown_fields(obj, &["text", "desc", "res", "index"], label)?;
    }
    let mut keys = Vec::new();
    for k in ["text", "desc", "res"] {
        if obj.contains_key(k) {
            keys.push(k);
        }
    }
    if keys.len() != 1 {
        return Err(CliError::bad_request(
            "bad_request",
            format!("{label} takes exactly one of text, desc, or res"),
        ));
    }
    let kind_key = keys[0];
    let raw = obj
        .get(kind_key)
        .and_then(Value::as_str)
        .ok_or_else(|| {
            CliError::bad_request(
                "bad_request",
                format!(
                    "{label} {kind_key} must be a non-empty string of at most {MAX_SELECTOR_CHARS} characters"
                ),
            )
        })?;
    if raw.contains('\0') {
        return Err(CliError::bad_request(
            "bad_request",
            format!("{label} {kind_key} must not contain NUL bytes"),
        ));
    }
    let trimmed = trim_js_whitespace(raw);
    if trimmed.is_empty() || raw.encode_utf16().count() > MAX_SELECTOR_CHARS {
        return Err(CliError::bad_request(
            "bad_request",
            format!(
                "{label} {kind_key} must be a non-empty string of at most {MAX_SELECTOR_CHARS} characters"
            ),
        ));
    }
    let mut sel = match kind_key {
        "text" => Selector::text(trimmed),
        "desc" => Selector::desc(trimmed),
        "res" => Selector::res(trimmed),
        _ => unreachable!(),
    };
    if let Some(idx_val) = obj.get("index") {
        let idx = idx_val.as_u64().ok_or_else(|| {
            CliError::bad_request(
                "bad_request",
                format!("{label} index must be a non-negative integer"),
            )
        })?;
        let idx_usize = usize::try_from(idx).map_err(|_| {
            CliError::bad_request("bad_request", format!("{label} index is too large"))
        })?;
        sel = sel.with_index(idx_usize);
    }
    Ok(sel)
}

fn parse_tap_action(obj: &serde_json::Map<String, Value>) -> Result<DirectAction, CliError> {
    reject_unknown_fields(
        obj,
        &[
            "type", "x", "y", "ref", "seq", "text", "desc", "res", "index",
        ],
        "(tap)",
    )?;
    let has_coords = obj.contains_key("x") || obj.contains_key("y");
    let has_ref = obj.contains_key("ref");
    let has_seq = obj.contains_key("seq");
    let has_selector =
        obj.contains_key("text") || obj.contains_key("desc") || obj.contains_key("res");
    if has_seq && !has_ref {
        return Err(CliError::bad_request(
            "bad_request",
            "(tap) seq requires ref",
        ));
    }
    if obj.contains_key("index") && !has_selector {
        return Err(CliError::bad_request(
            "bad_request",
            "(tap) index requires text, desc, or res (or use ref from state, or x and y)",
        ));
    }
    let modes = u8::from(has_coords) + u8::from(has_ref) + u8::from(has_selector);
    if modes != 1 {
        return Err(CliError::bad_request(
            "bad_request",
            "(tap) takes exactly one target: x and y, ref, or one of text, desc, or res",
        ));
    }
    if has_coords {
        let x = obj
            .get("x")
            .ok_or_else(|| CliError::bad_request("bad_request", "(tap) missing x"))
            .and_then(|v| parse_non_neg_i32(v, "x"))?;
        let y = obj
            .get("y")
            .ok_or_else(|| CliError::bad_request("bad_request", "(tap) missing y"))
            .and_then(|v| parse_non_neg_i32(v, "y"))?;
        return Ok(DirectAction::Tap(Target::Coords(Point { x, y })));
    }
    if has_ref {
        return Ok(DirectAction::Tap(parse_validated_ref(obj, "(tap)")?));
    }
    let selector = parse_selector_obj(obj, "(tap)", false)?;
    Ok(DirectAction::Tap(Target::Selector(selector)))
}

fn parse_fill_action(obj: &serde_json::Map<String, Value>) -> Result<DirectAction, CliError> {
    reject_unknown_fields(
        obj,
        &["type", "ref", "seq", "selector", "text", "clear"],
        "(fill)",
    )?;
    let text = validate_direct_text(obj.get("text"), "(fill)")?;
    let clear = match obj.get("clear") {
        None => true,
        Some(v) => v.as_bool().ok_or_else(|| {
            CliError::bad_request("bad_request", "(fill) clear must be true or false")
        })?,
    };
    let has_ref = obj.contains_key("ref");
    let has_seq = obj.contains_key("seq");
    let has_selector = obj.contains_key("selector");
    if has_seq && !has_ref {
        return Err(CliError::bad_request(
            "bad_request",
            "(fill) seq requires ref",
        ));
    }
    if has_ref == has_selector {
        return Err(CliError::bad_request(
            "bad_request",
            "(fill) takes exactly one of ref or selector",
        ));
    }
    let target = if has_ref {
        parse_validated_ref(obj, "(fill)")?
    } else {
        let sel_obj = obj
            .get("selector")
            .and_then(Value::as_object)
            .ok_or_else(|| {
                CliError::bad_request(
                    "bad_request",
                    "(fill) selector must be an object with text, desc, or res",
                )
            })?;
        Target::Selector(parse_selector_obj(sel_obj, "(fill) selector", true)?)
    };
    Ok(DirectAction::Fill {
        target,
        text,
        clear,
    })
}

fn parse_swipe_action(obj: &serde_json::Map<String, Value>) -> Result<DirectAction, CliError> {
    reject_unknown_fields(
        obj,
        &["type", "startX", "startY", "endX", "endY", "durationMs"],
        "(swipe)",
    )?;
    let start_x = obj
        .get("startX")
        .ok_or_else(|| CliError::bad_request("bad_request", "(swipe) missing startX"))
        .and_then(|v| parse_non_neg_i32(v, "startX"))?;
    let start_y = obj
        .get("startY")
        .ok_or_else(|| CliError::bad_request("bad_request", "(swipe) missing startY"))
        .and_then(|v| parse_non_neg_i32(v, "startY"))?;
    let end_x = obj
        .get("endX")
        .ok_or_else(|| CliError::bad_request("bad_request", "(swipe) missing endX"))
        .and_then(|v| parse_non_neg_i32(v, "endX"))?;
    let end_y = obj
        .get("endY")
        .ok_or_else(|| CliError::bad_request("bad_request", "(swipe) missing endY"))
        .and_then(|v| parse_non_neg_i32(v, "endY"))?;
    let duration_ms = match obj.get("durationMs") {
        None => DEFAULT_SWIPE_DURATION_MS,
        Some(v) => {
            let raw = v.as_u64().ok_or_else(|| {
                CliError::bad_request(
                    "bad_request",
                    format!("(swipe) durationMs must be an integer from 1 to {MAX_SWIPE_MS}"),
                )
            })?;
            if raw < 1 || raw > u64::from(MAX_SWIPE_MS) {
                return Err(CliError::bad_request(
                    "bad_request",
                    format!("(swipe) durationMs must be an integer from 1 to {MAX_SWIPE_MS}"),
                ));
            }
            u32::try_from(raw).unwrap_or(DEFAULT_SWIPE_DURATION_MS)
        }
    };
    Ok(DirectAction::Swipe {
        start: Point {
            x: start_x,
            y: start_y,
        },
        end: Point { x: end_x, y: end_y },
        duration_ms,
    })
}

fn parse_key_action(obj: &serde_json::Map<String, Value>) -> Result<DirectAction, CliError> {
    reject_unknown_fields(obj, &["type", "key", "keyCode"], "(key)")?;
    let has_key = obj.contains_key("key");
    let has_code = obj.contains_key("keyCode");
    if has_key == has_code {
        return Err(CliError::bad_request(
            "bad_request",
            "(key) takes exactly one of key or keyCode",
        ));
    }
    if has_key {
        let raw = obj
            .get("key")
            .and_then(Value::as_str)
            .ok_or_else(|| CliError::bad_request("bad_request", "(key) key must be a string"))?;
        if raw.contains('\0') {
            return Err(CliError::bad_request(
                "bad_request",
                "(key) key must not contain NUL bytes",
            ));
        }
        if raw.parse::<PressKey>().is_err() && android_keycode_for_name(raw).is_none() {
            return Err(CliError::bad_request(
                "bad_request",
                format!("(key) unknown key \"{raw}\""),
            ));
        }
        return Ok(DirectAction::Key {
            key: Some(raw.to_string()),
            key_code: None,
        });
    }
    let code = obj
        .get("keyCode")
        .and_then(Value::as_u64)
        .filter(|&c| c <= 2000)
        .ok_or_else(|| {
            CliError::bad_request(
                "bad_request",
                "(key) keyCode must be an integer from 0 to 2000",
            )
        })?;
    Ok(DirectAction::Key {
        key: None,
        key_code: Some(u32::try_from(code).unwrap_or(0)),
    })
}

fn parse_one_direct_action(value: &Value) -> Result<DirectAction, CliError> {
    let obj = value.as_object().ok_or_else(|| {
        CliError::bad_request("bad_request", "each direct action must be a JSON object")
    })?;
    let kind = obj
        .get("type")
        .and_then(Value::as_str)
        .ok_or_else(|| CliError::bad_request("bad_request", "action is missing string \"type\""))?;

    match kind {
        "state" => {
            reject_unknown_fields(obj, &["type"], "(state)")?;
            Ok(DirectAction::State)
        }
        "back" => {
            reject_unknown_fields(obj, &["type"], "(back)")?;
            Ok(DirectAction::Back)
        }
        "home" => {
            reject_unknown_fields(obj, &["type"], "(home)")?;
            Ok(DirectAction::Home)
        }
        "recent" => {
            reject_unknown_fields(obj, &["type"], "(recent)")?;
            Ok(DirectAction::Recent)
        }
        "tap" => parse_tap_action(obj),
        "fill" => parse_fill_action(obj),
        "swipe" => parse_swipe_action(obj),
        "type" => {
            reject_unknown_fields(obj, &["type", "text", "clear"], "(type)")?;
            let text = validate_direct_text(obj.get("text"), "(type)")?;
            let clear = match obj.get("clear") {
                None => false,
                Some(v) => v.as_bool().ok_or_else(|| {
                    CliError::bad_request("bad_request", "(type) clear must be true or false")
                })?,
            };
            Ok(DirectAction::Type { text, clear })
        }
        "key" => parse_key_action(obj),
        "openApp" => {
            reject_unknown_fields(obj, &["type", "app", "activity"], "(openApp)")?;
            let app = obj
                .get("app")
                .and_then(Value::as_str)
                .filter(|s| !s.contains('\0') && lusor_format::is_valid_app_id(s))
                .ok_or_else(|| {
                    CliError::bad_request(
                        "bad_request",
                        "(openApp) app must be a package or bundle id such as com.example.app",
                    )
                })?;
            let activity = match obj.get("activity") {
                None => None,
                Some(v) => {
                    let s = v
                        .as_str()
                        .filter(|s| {
                            !s.is_empty()
                                && s.len() <= APP_ID_MAX_LEN
                                && !s.contains('\0')
                                && validate_activity_name(s).is_ok()
                        })
                        .ok_or_else(|| {
                            CliError::bad_request(
                                "bad_request",
                                "(openApp) activity must be an Android activity name such as .MainActivity",
                            )
                        })?;
                    Some(s.to_string())
                }
            };
            Ok(DirectAction::OpenApp {
                app: app.to_string(),
                activity,
            })
        }
        "wait" => {
            reject_unknown_fields(obj, &["type", "ms"], "(wait)")?;
            let ms = obj
                .get("ms")
                .and_then(Value::as_u64)
                .filter(|&n| (1..=MAX_WAIT_MS).contains(&n))
                .ok_or_else(|| {
                    CliError::bad_request(
                        "bad_request",
                        format!("(wait) ms must be an integer from 1 to {MAX_WAIT_MS}"),
                    )
                })?;
            Ok(DirectAction::Wait { ms })
        }
        other => Err(CliError::bad_request(
            "bad_request",
            format!("unknown direct action type \"{other}\""),
        )),
    }
}

/// Validates platform-specific direct action constraints before dispatching any step.
fn validate_actions_for_platform(
    actions: &[DirectAction],
    platform: Platform,
) -> Result<(), CliError> {
    for action in actions {
        match (platform, action) {
            (
                Platform::Ios,
                DirectAction::Key {
                    key_code: Some(_), ..
                },
            ) => {
                return Err(CliError::bad_request(
                    "bad_request",
                    "(key) keyCode is not supported on iOS; pass a key name",
                ));
            }
            (
                Platform::Ios,
                DirectAction::Key {
                    key: Some(name), ..
                },
            ) if normalize_wda_key(name).is_none() => {
                return Err(CliError::bad_request(
                    "bad_request",
                    format!("(key) key \"{name}\" is not supported on iOS"),
                ));
            }
            (
                Platform::Ios,
                DirectAction::OpenApp {
                    activity: Some(_), ..
                },
            ) => {
                return Err(CliError::bad_request(
                    "bad_request",
                    "(openApp) activity is not supported on iOS; pass only the bundle id",
                ));
            }
            (Platform::Android, DirectAction::OpenApp { app, .. }) => {
                validate_package_name(app).map_err(|err| {
                    CliError::bad_request("bad_request", format!("(openApp) {err}"))
                })?;
            }
            _ => {}
        }
    }
    Ok(())
}

/// Parses a `--direct` JSON string into one or more validated [`DirectAction`] steps.
///
/// Validates unknown keys, NUL bytes, text limits, selector limits, and snapshot ref syntax
/// upfront so invalid payloads fail before touching any device.
///
/// # Errors
///
/// Returns exit-2 [`CliError`] on invalid JSON, empty lists, or malformed actions.
pub fn parse_direct_actions(raw: &str) -> Result<(Vec<DirectAction>, bool), CliError> {
    let parsed: Value = serde_json::from_str(raw).map_err(|_| {
        CliError::bad_request(
            "bad_request",
            "--direct must be JSON: one action or a list of them, for example '[{\"type\":\"state\"}]'",
        )
    })?;
    if let Some(arr) = parsed.as_array() {
        if arr.is_empty() {
            return Err(CliError::bad_request(
                "bad_request",
                "--direct must hold at least one action",
            ));
        }
        if arr.len() > MAX_DIRECT_ACTIONS {
            return Err(CliError::bad_request(
                "bad_request",
                format!("--direct holds more than {MAX_DIRECT_ACTIONS} actions"),
            ));
        }
        let mut actions = Vec::with_capacity(arr.len());
        for item in arr {
            actions.push(parse_one_direct_action(item)?);
        }
        Ok((actions, false))
    } else {
        Ok((vec![parse_one_direct_action(&parsed)?], true))
    }
}

struct AdbBackend {
    client: AdbClient,
}

impl InteractBackend for AdbBackend {
    fn platform(&self) -> Platform {
        Platform::Android
    }

    fn read_screen(&mut self) -> Result<RawScreen, String> {
        let capture = self.client.capture_ui().map_err(|e| e.to_string())?;
        let elements = capture
            .nodes
            .iter()
            .map(InteractElement::from_structured_node)
            .collect();
        Ok(RawScreen {
            size: capture.screen,
            app: capture.package_name,
            elements,
            formatted: Some(capture.formatted.elements),
        })
    }

    fn tap(&mut self, point: Point) -> Result<(), String> {
        self.client.tap(point.x, point.y).map_err(|e| e.to_string())
    }

    fn type_text(&mut self, text: &str, clear: bool) -> Result<(), String> {
        validate_text(text).map_err(|e| e.to_string())?;
        if clear {
            self.client.clear_focused().map_err(|e| e.to_string())?;
        }
        self.client.text(text).map_err(|e| e.to_string())
    }

    fn set_value(&mut self, _frame: Frame, _value: &str) -> Result<(), String> {
        Err("set_value is not supported on Android".to_string())
    }

    fn swipe(&mut self, start: Point, end: Point, duration_ms: u32) -> Result<(), String> {
        self.client
            .swipe(start.x, start.y, end.x, end.y, duration_ms)
            .map_err(|e| e.to_string())
    }

    fn key(&mut self, key: Option<&str>, key_code: Option<u32>) -> Result<(), String> {
        let code = if let Some(kc) = key_code {
            kc
        } else if let Some(name) = key {
            if let Ok(pk) = name.parse::<PressKey>() {
                android_keycode_for_press_key(pk)
            } else {
                android_keycode_for_name(name)
                    .ok_or_else(|| format!("unknown Android key '{name}'"))?
            }
        } else {
            return Err("key requires key or keyCode".to_string());
        };
        self.client.keyevent(code).map_err(|e| e.to_string())
    }

    fn back(&mut self) -> Result<(), String> {
        self.client.keyevent(4).map_err(|e| e.to_string())
    }

    fn home(&mut self) -> Result<(), String> {
        self.client.keyevent(3).map_err(|e| e.to_string())
    }

    fn recent(&mut self) -> Result<(), String> {
        self.client.keyevent(187).map_err(|e| e.to_string())
    }

    fn open_app(&mut self, app: &str, activity: Option<&str>) -> Result<(), String> {
        self.client
            .am_start(app, activity)
            .map_err(|e| e.to_string())
    }
}

struct WdaBackend {
    client: WdaClient,
}

impl InteractBackend for WdaBackend {
    fn platform(&self) -> Platform {
        Platform::Ios
    }

    fn read_screen(&mut self) -> Result<RawScreen, String> {
        // INVARIANT: preserve /state errors directly rather than falling back to /source (403).
        let state = self.client.state().map_err(|e| e.to_string())?;
        let elements = parse_wda_a11y_tree(&state.a11y_tree);
        Ok(RawScreen {
            size: state.screen_bounds,
            app: state.app,
            elements,
            formatted: Some(state.a11y_tree),
        })
    }

    fn tap(&mut self, point: Point) -> Result<(), String> {
        self.client
            .tap(point.x, point.y)
            .map(|_| ())
            .map_err(|e| e.to_string())
    }

    fn type_text(&mut self, text: &str, clear: bool) -> Result<(), String> {
        validate_text(text).map_err(|e| e.to_string())?;
        self.client
            .type_text(text, clear)
            .map(|_| ())
            .map_err(|e| e.to_string())
    }

    fn set_value(&mut self, frame: Frame, value: &str) -> Result<(), String> {
        let rect = format_rect(frame[0], frame[1], frame[2], frame[3]);
        self.client
            .set_value(&rect, value)
            .map(|_| ())
            .map_err(|e| e.to_string())
    }

    fn swipe(&mut self, start: Point, end: Point, duration_ms: u32) -> Result<(), String> {
        self.client
            .swipe(start.x, start.y, end.x, end.y, duration_ms)
            .map(|_| ())
            .map_err(|e| e.to_string())
    }

    fn key(&mut self, key: Option<&str>, key_code: Option<u32>) -> Result<(), String> {
        if key_code.is_some() {
            return Err("keyCode is not supported on iOS; pass a key name".to_string());
        }
        let name = key.ok_or_else(|| "key requires key name on iOS".to_string())?;
        self.client
            .press_key(name)
            .map(|_| ())
            .map_err(|e| e.to_string())
    }

    fn back(&mut self) -> Result<(), String> {
        self.client
            .press_key("back")
            .map(|_| ())
            .map_err(|e| e.to_string())
    }

    fn home(&mut self) -> Result<(), String> {
        self.client
            .press_key("home")
            .map(|_| ())
            .map_err(|e| e.to_string())
    }

    fn recent(&mut self) -> Result<(), String> {
        self.client
            .press_key("app_switcher")
            .map(|_| ())
            .map_err(|e| e.to_string())
    }

    fn open_app(&mut self, app: &str, activity: Option<&str>) -> Result<(), String> {
        if activity.is_some() {
            return Err("activity is not supported on iOS; pass only the bundle id".to_string());
        }
        self.client
            .launch_app(app)
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
}

fn format_state_element(el: &InteractElement) -> Value {
    let mut obj = serde_json::Map::new();
    if let Some(r) = &el.r#ref {
        obj.insert("ref".to_string(), json!(r));
    }
    obj.insert("frame".to_string(), json!(el.frame));
    if let Some(t) = &el.text {
        obj.insert("text".to_string(), json!(t));
    }
    if let Some(d) = &el.desc {
        obj.insert("desc".to_string(), json!(d));
    }
    if let Some(id) = &el.id {
        obj.insert("id".to_string(), json!(id));
    }
    obj.insert("class".to_string(), json!(el.class));
    if let Some(val) = &el.value {
        obj.insert("value".to_string(), json!(val));
    }
    Value::Object(obj)
}

fn format_state_payload(screen: &SnapshotScreen) -> Value {
    let elements: Vec<Value> = screen.elements.iter().map(format_state_element).collect();
    let mut obj = serde_json::Map::new();
    obj.insert("seq".to_string(), json!(screen.seq));
    obj.insert("elements".to_string(), Value::Array(elements));
    obj.insert("elementCount".to_string(), json!(screen.elements.len()));
    if let Some(size) = screen.size {
        obj.insert("screenWidth".to_string(), json!(size.width));
        obj.insert("screenHeight".to_string(), json!(size.height));
        obj.insert("size".to_string(), json!(size));
    }
    if let Some(app) = &screen.app {
        obj.insert("app".to_string(), json!(app));
    }
    if let Some(formatted) = &screen.formatted {
        obj.insert("formatted".to_string(), json!(formatted));
    }
    Value::Object(obj)
}

/// Executes a sequence of [`DirectAction`] steps against an [`InteractEngine`], returning
/// the serialized JSON envelope and exit code (`0` on success, `1` on failure).
pub fn execute_direct_actions<B: InteractBackend>(
    session_id: &str,
    engine: &mut InteractEngine<B>,
    actions: &[DirectAction],
    single: bool,
) -> (Value, u8) {
    let mut results: Vec<Value> = Vec::with_capacity(actions.len());

    for action in actions {
        let started = Instant::now();
        let outcome = run_single_action(engine, action);
        let duration_ms = u64::try_from(started.elapsed().as_millis()).unwrap_or(0);

        match outcome {
            Ok(mut data) => {
                if let Some(obj) = data.as_object_mut() {
                    obj.insert("type".to_string(), json!(action.action_type()));
                    obj.insert("ok".to_string(), json!(true));
                    obj.insert("durationMs".to_string(), json!(duration_ms));
                }
                results.push(data);
            }
            Err(InteractError::StaleRef(stale)) => {
                let err_msg = stale.to_string();
                let screen_json = stale.screen.as_ref().map(format_state_payload);
                let item = json!({
                    "type": action.action_type(),
                    "ok": false,
                    "durationMs": duration_ms,
                    "code": "stale_ref",
                    "ref": stale.r#ref,
                    "expectedSeq": stale.expected_seq,
                    "currentSeq": stale.current_seq,
                    "screen": screen_json,
                    "error": err_msg,
                });
                results.push(item);
                let output = if single {
                    results.pop().unwrap_or(Value::Null)
                } else {
                    Value::Array(results)
                };
                let body = json!({
                    "success": false,
                    "id": session_id,
                    "status": "failed",
                    "code": "stale_ref",
                    "expectedSeq": stale.expected_seq,
                    "currentSeq": stale.current_seq,
                    "screen": screen_json,
                    "outputKind": "direct",
                    "output": output,
                    "error": err_msg,
                });
                return (body, EXIT_RUNTIME_ERROR);
            }
            Err(err) => {
                let err_msg = format!("action_failed: {err}");
                results.push(json!({
                    "type": action.action_type(),
                    "ok": false,
                    "durationMs": duration_ms,
                    "error": err_msg,
                }));
                let output = if single {
                    results.pop().unwrap_or(Value::Null)
                } else {
                    Value::Array(results)
                };
                let body = json!({
                    "success": false,
                    "id": session_id,
                    "status": "failed",
                    "outputKind": "direct",
                    "output": output,
                    "error": err_msg,
                });
                return (body, EXIT_RUNTIME_ERROR);
            }
        }
    }

    let output = if single {
        results.pop().unwrap_or(Value::Null)
    } else {
        Value::Array(results)
    };
    let body = json!({
        "success": true,
        "id": session_id,
        "status": "completed",
        "outputKind": "direct",
        "output": output,
        "error": Value::Null,
    });
    (body, EXIT_OK)
}

fn attach_save_failure(mut body: Value, err: &CliError) -> Value {
    let save_err = err.formatted();
    if let Some(obj) = body.as_object_mut() {
        obj.insert("success".to_string(), json!(false));
        obj.insert("status".to_string(), json!("failed"));
        obj.insert("sessionSaved".to_string(), json!(false));
        obj.insert("saveError".to_string(), json!(save_err));
        let merged_error = match obj.get("error").and_then(Value::as_str) {
            Some(existing) if !existing.is_empty() => {
                format!("{existing}; session_save_failed: {save_err}")
            }
            _ => format!("session_save_failed: {save_err}"),
        };
        obj.insert("error".to_string(), json!(merged_error));
    }
    body
}

fn run_single_action<B: InteractBackend>(
    engine: &mut InteractEngine<B>,
    action: &DirectAction,
) -> Result<Value, InteractError> {
    match action {
        DirectAction::State => {
            let screen = engine.state_ref()?;
            Ok(format_state_payload(screen))
        }
        DirectAction::Tap(target) => {
            let resolved = engine.tap(target)?;
            Ok(json!({
                "x": resolved.point.x,
                "y": resolved.point.y,
                "ref": resolved.r#ref,
                "semanticLabel": resolved.semantic_label,
            }))
        }
        DirectAction::Fill {
            target,
            text,
            clear,
        } => match engine.fill(target, text, *clear)? {
            FillDispatch::SetValue { resolved, frame } => Ok(json!({
                "mode": "set_value",
                "x": resolved.point.x,
                "y": resolved.point.y,
                "frame": frame,
                "ref": resolved.r#ref,
                "semanticLabel": resolved.semantic_label,
            })),
            FillDispatch::TapAndType { resolved } => Ok(json!({
                "mode": "type",
                "x": resolved.point.x,
                "y": resolved.point.y,
                "ref": resolved.r#ref,
                "semanticLabel": resolved.semantic_label,
            })),
        },
        DirectAction::Swipe {
            start,
            end,
            duration_ms,
        } => {
            engine.swipe(*start, *end, *duration_ms)?;
            Ok(json!({}))
        }
        DirectAction::Type { text, clear } => {
            engine.type_text(text, *clear)?;
            Ok(json!({}))
        }
        DirectAction::Key { key, key_code } => {
            engine.key(key.as_deref(), *key_code)?;
            Ok(json!({}))
        }
        DirectAction::Back => {
            engine.back()?;
            Ok(json!({}))
        }
        DirectAction::Home => {
            engine.home()?;
            Ok(json!({}))
        }
        DirectAction::Recent => {
            engine.recent()?;
            Ok(json!({}))
        }
        DirectAction::OpenApp { app, activity } => {
            engine.open_app(app, activity.as_deref())?;
            Ok(json!({ "app": app }))
        }
        DirectAction::Wait { ms } => {
            engine.wait(*ms);
            Ok(json!({ "ms": ms }))
        }
    }
}

enum ResolvedDevice {
    Android(String),
    Ios {
        url: String,
        runner_instance_id: Option<String>,
    },
}

fn choose_device(
    explicit_device: Option<&str>,
    explicit_wda: Option<&str>,
) -> Result<ResolvedDevice, CliError> {
    if explicit_device.is_some() && explicit_wda.is_some() {
        return Err(CliError::bad_request(
            "bad_request",
            "pass --wda-url or --device, not both",
        ));
    }
    if let Some(raw_wda) = explicit_wda {
        let url = normalize_wda_url(raw_wda)
            .map_err(|err| CliError::bad_request("bad_request", err.to_string()))?;
        let runner_instance_id =
            probe_wda(&url, WDA_PROBE_TIMEOUT).and_then(|status| status.runner_instance_id);
        return Ok(ResolvedDevice::Ios {
            url,
            runner_instance_id,
        });
    }
    if let Some(dev) = explicit_device {
        let trimmed = dev.trim();
        if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
            let url = normalize_wda_url(trimmed)
                .map_err(|err| CliError::bad_request("bad_request", err.to_string()))?;
            let runner_instance_id =
                probe_wda(&url, WDA_PROBE_TIMEOUT).and_then(|status| status.runner_instance_id);
            return Ok(ResolvedDevice::Ios {
                url,
                runner_instance_id,
            });
        }
        return Ok(ResolvedDevice::Android(trimmed.to_string()));
    }
    if let Ok(env_wda) = std::env::var("LUSOR_WDA_URL") {
        if !env_wda.trim().is_empty() {
            let url = normalize_wda_url(&env_wda)
                .map_err(|err| CliError::bad_request("bad_request", err.to_string()))?;
            let runner_instance_id =
                probe_wda(&url, WDA_PROBE_TIMEOUT).and_then(|status| status.runner_instance_id);
            return Ok(ResolvedDevice::Ios {
                url,
                runner_instance_id,
            });
        }
    }

    let mut ready: Vec<ResolvedDevice> = AdbClient::global()
        .list_devices()
        .unwrap_or_default()
        .into_iter()
        .filter(|d| d.state.is_authorized())
        .map(|d| ResolvedDevice::Android(d.serial))
        .collect();
    if let Some(status) = probe_wda(DEFAULT_WDA_URL, WDA_PROBE_TIMEOUT) {
        ready.push(ResolvedDevice::Ios {
            url: DEFAULT_WDA_URL.to_string(),
            runner_instance_id: status.runner_instance_id,
        });
    }

    match ready.len() {
        0 => Err(CliError::bad_request(
            "device_route_unavailable",
            "no authorized Android phone over adb and no iPhone WebDriverAgent at http://127.0.0.1:8100; pass --device <serial> or --wda-url <url>",
        )),
        1 => Ok(ready.remove(0)),
        n => Err(CliError::bad_request(
            "device_required",
            format!("{n} devices are ready; pass --device <serial> or --wda-url <url>"),
        )),
    }
}

#[derive(Debug, Default)]
struct InteractCliArgs {
    direct_raw: Option<String>,
    wda_url: Option<String>,
    device: Option<String>,
    session_id: Option<String>,
    stop: bool,
}

fn has_js_turn_flag(args: &[String]) -> bool {
    let mut idx = 0usize;
    while idx < args.len() {
        let arg = args[idx].as_str();
        if matches!(arg, "--direct" | "--wda-url" | "--device" | "--id") {
            idx += 2;
            continue;
        }
        if arg == "--prompt"
            || arg.starts_with("--prompt=")
            || arg == "--code"
            || arg.starts_with("--code=")
            || arg == "--code-file"
            || arg.starts_with("--code-file=")
        {
            return true;
        }
        idx += 1;
    }
    false
}

fn parse_interact_args(args: &[String]) -> Result<InteractCliArgs, CliError> {
    let mut parsed = InteractCliArgs::default();
    let mut idx = 0usize;
    while idx < args.len() {
        let arg = args[idx].as_str();
        if arg == "--stop" {
            parsed.stop = true;
            idx += 1;
            continue;
        }
        if arg == "--direct" || arg.starts_with("--direct=") {
            take_unique_flag(args, &mut idx, "--direct", &mut parsed.direct_raw)?;
            continue;
        }
        if arg == "--wda-url" || arg.starts_with("--wda-url=") {
            take_unique_flag(args, &mut idx, "--wda-url", &mut parsed.wda_url)?;
            continue;
        }
        if arg == "--device" || arg.starts_with("--device=") {
            take_unique_flag(args, &mut idx, "--device", &mut parsed.device)?;
            continue;
        }
        if arg == "--id" || arg.starts_with("--id=") {
            take_unique_flag(args, &mut idx, "--id", &mut parsed.session_id)?;
            continue;
        }
        return Err(if arg.starts_with('-') {
            CliError::bad_request(
                "unsupported_option",
                format!("{arg} is not an option of lusor interact"),
            )
        } else {
            CliError::bad_request(
                "bad_request",
                format!("unexpected argument \"{arg}\"; pass --direct <json>"),
            )
        });
    }
    Ok(parsed)
}

fn new_session_for_device(id: String, resolved: ResolvedDevice) -> PersistedSession {
    match resolved {
        ResolvedDevice::Android(serial) => PersistedSession {
            id,
            platform: Platform::Android,
            device: serial,
            wda_url: None,
            runner_instance_id: None,
            seq: 0,
            snapshot: None,
            stopped: false,
        },
        ResolvedDevice::Ios {
            url,
            runner_instance_id,
        } => PersistedSession {
            id,
            platform: Platform::Ios,
            device: url.clone(),
            wda_url: Some(url),
            runner_instance_id,
            seq: 0,
            snapshot: None,
            stopped: false,
        },
    }
}

fn verify_resumed_device_match(
    saved: &PersistedSession,
    explicit_device: Option<&str>,
    explicit_wda: Option<&str>,
) -> Result<(), CliError> {
    if explicit_device.is_some() && explicit_wda.is_some() {
        return Err(CliError::bad_request(
            "bad_request",
            "pass --wda-url or --device, not both",
        ));
    }
    let saved_wda = saved.wda_url.as_deref().unwrap_or(&saved.device);
    let saved_wda_norm = if saved.platform == Platform::Ios {
        normalize_wda_url(saved_wda).unwrap_or_else(|_| saved_wda.to_string())
    } else {
        String::new()
    };

    if let Some(raw_wda) = explicit_wda {
        let req_url = normalize_wda_url(raw_wda)
            .map_err(|err| CliError::bad_request("bad_request", err.to_string()))?;
        if saved.platform != Platform::Ios {
            return Err(CliError::bad_request(
                "device_mismatch",
                format!(
                    "interact {} runs on the Android phone {}, not {}. Nothing was sent and the interact is kept: leave out --device and --wda-url to continue it on {}",
                    saved.id, saved.device, req_url, saved.device
                ),
            ));
        }
        if req_url != saved_wda_norm {
            return Err(CliError::bad_request(
                "device_mismatch",
                format!(
                    "interact {} runs on the iPhone runner at {}, not {}. Nothing was sent and the interact is kept",
                    saved.id, saved_wda_norm, req_url
                ),
            ));
        }
        return Ok(());
    }

    if let Some(raw_dev) = explicit_device {
        let trimmed = raw_dev.trim();
        if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
            let req_url = normalize_wda_url(trimmed)
                .map_err(|err| CliError::bad_request("bad_request", err.to_string()))?;
            if saved.platform != Platform::Ios {
                return Err(CliError::bad_request(
                    "device_mismatch",
                    format!(
                        "interact {} runs on the Android phone {}, not {}. Nothing was sent and the interact is kept: leave out --device and --wda-url to continue it on {}",
                        saved.id, saved.device, req_url, saved.device
                    ),
                ));
            }
            if req_url != saved_wda_norm {
                return Err(CliError::bad_request(
                    "device_mismatch",
                    format!(
                        "interact {} runs on the iPhone runner at {}, not {}. Nothing was sent and the interact is kept",
                        saved.id, saved_wda_norm, req_url
                    ),
                ));
            }
            return Ok(());
        }
        if saved.platform != Platform::Android {
            return Err(CliError::bad_request(
                "device_mismatch",
                format!(
                    "interact {} runs on the iPhone runner at {}, not Android phone {}. Nothing was sent and the interact is kept",
                    saved.id, saved_wda_norm, trimmed
                ),
            ));
        }
        if trimmed != saved.device {
            return Err(CliError::bad_request(
                "device_mismatch",
                format!(
                    "interact {} runs on the Android phone {}, not {}. Nothing was sent and the interact is kept: leave out --device and --wda-url to continue it on {}",
                    saved.id, saved.device, trimmed, saved.device
                ),
            ));
        }
    }

    Ok(())
}

fn resume_existing_session(
    sessions_dir: &Path,
    id: &str,
    cli: &InteractCliArgs,
) -> Result<PersistedSession, CliError> {
    let loaded = load_session(sessions_dir, id)?;
    if loaded.stopped {
        return Err(CliError::bad_request(
            "bad_request",
            format!("interact {id} was stopped; start a new session without --id"),
        ));
    }
    verify_resumed_device_match(&loaded, cli.device.as_deref(), cli.wda_url.as_deref())?;
    Ok(loaded)
}

fn handle_stop_session(sessions_dir: &Path, cli: &InteractCliArgs) -> Result<Value, CliError> {
    let Some(id) = cli.session_id.as_deref() else {
        return Err(CliError::bad_request(
            "bad_request",
            "--stop needs --id, the session id to end",
        ));
    };
    if cli.direct_raw.is_some() || cli.wda_url.is_some() || cli.device.is_some() {
        return Err(CliError::bad_request(
            "bad_request",
            "--stop takes only --id",
        ));
    }
    validate_session_id(id)?;
    let resolved_dir = resolve_sessions_dir_path(sessions_dir);
    check_no_symlink_components(&resolved_dir, "sessions directory")?;
    if !resolved_dir.exists() {
        return Err(CliError::bad_request(
            "not_found",
            format!("no session \"{id}\" found in {}", resolved_dir.display()),
        ));
    }
    let _lock = SessionLockGuard::acquire(&resolved_dir, id)?;
    let mut session = load_session(&resolved_dir, id)?;
    let already = session.stopped;
    if !already {
        session.stopped = true;
        session.snapshot = None;
        save_session(&resolved_dir, &session)?;
    }
    Ok(json!({
        "success": true,
        "id": id,
        "status": if already { "noop" } else { "stopped" },
    }))
}

fn verify_ios_runner_binding(
    session: &PersistedSession,
    client: &WdaClient,
) -> Result<(), CliError> {
    let Some(expected_runner) = session.runner_instance_id.as_deref() else {
        return Ok(());
    };
    let status = client.status().map_err(|err| {
        CliError::runtime(
            "device_route_unavailable",
            format!(
                "could not verify iPhone runner at {}: {err}",
                client.base_url()
            ),
        )
    })?;
    if status.runner_instance_id.as_deref() != Some(expected_runner) {
        return Err(CliError::bad_request(
            "device_mismatch",
            format!(
                "the iPhone runner at {} is not the runner interact {} started on. Nothing was sent and the interact is kept: start a new interact if the runner restarted",
                client.base_url(),
                session.id
            ),
        ));
    }
    Ok(())
}

enum SessionOpenOutcome {
    Ready(Box<PersistedSession>, SessionLockGuard),
    Exit(u8),
}

fn open_or_resume_session(
    sessions_dir: &Path,
    cli: &InteractCliArgs,
    full_args: &[String],
) -> SessionOpenOutcome {
    if let Some(existing_id) = cli.session_id.as_deref() {
        if let Err(err) = validate_session_id(existing_id) {
            return SessionOpenOutcome::Exit(print_error_exit(&err));
        }
        if let Err(err) = check_no_symlink_components(sessions_dir, "sessions directory") {
            return SessionOpenOutcome::Exit(print_error_exit(&err));
        }
        if !sessions_dir.exists() {
            if is_js_local_uuid(existing_id) {
                if let Some(code) = try_js_fallback(full_args) {
                    return SessionOpenOutcome::Exit(code);
                }
            }
            return SessionOpenOutcome::Exit(print_error_exit(&CliError::bad_request(
                "not_found",
                format!(
                    "no session \"{existing_id}\" found in {}",
                    sessions_dir.display()
                ),
            )));
        }
        let lock = match SessionLockGuard::acquire(sessions_dir, existing_id) {
            Ok(guard) => guard,
            Err(err) => return SessionOpenOutcome::Exit(print_error_exit(&err)),
        };
        match resume_existing_session(sessions_dir, existing_id, cli) {
            Ok(loaded) => SessionOpenOutcome::Ready(Box::new(loaded), lock),
            Err(err) => {
                drop(lock);
                if err.code == "not_found" && is_js_local_uuid(existing_id) {
                    if let Some(code) = try_js_fallback(full_args) {
                        return SessionOpenOutcome::Exit(code);
                    }
                }
                SessionOpenOutcome::Exit(print_error_exit(&err))
            }
        }
    } else {
        let resolved = match choose_device(cli.device.as_deref(), cli.wda_url.as_deref()) {
            Ok(dev) => dev,
            Err(err) => return SessionOpenOutcome::Exit(print_error_exit(&err)),
        };
        let new_id = generate_session_id();
        let lock = match SessionLockGuard::acquire(sessions_dir, &new_id) {
            Ok(guard) => guard,
            Err(err) => return SessionOpenOutcome::Exit(print_error_exit(&err)),
        };
        SessionOpenOutcome::Ready(Box::new(new_session_for_device(new_id, resolved)), lock)
    }
}

fn execute_session_turn(
    session: &mut PersistedSession,
    resuming: bool,
    actions: &[DirectAction],
    single: bool,
) -> Result<(Value, u8), CliError> {
    match session.platform {
        Platform::Android => {
            let mut engine = InteractEngine::new(AdbBackend {
                client: AdbClient::new(session.device.clone()),
            });
            engine.restore_persisted(session.seq, session.snapshot.take());
            let result = execute_direct_actions(&session.id, &mut engine, actions, single);
            session.seq = engine.seq();
            session.snapshot = engine.take_active_snapshot();
            Ok(result)
        }
        Platform::Ios => {
            let url = session.wda_url.as_deref().unwrap_or(&session.device);
            let client = WdaClient::new(url)
                .map_err(|err| CliError::bad_request("bad_request", err.to_string()))?;
            if resuming {
                verify_ios_runner_binding(session, &client)?;
            }
            let mut engine = InteractEngine::new(WdaBackend { client });
            engine.restore_persisted(session.seq, session.snapshot.take());
            let result = execute_direct_actions(&session.id, &mut engine, actions, single);
            session.seq = engine.seq();
            session.snapshot = engine.take_active_snapshot();
            Ok(result)
        }
    }
}

/// Executes `lusor interact`.
#[must_use]
pub fn run_command(args: &[String], full_args: &[String]) -> u8 {
    if args.is_empty() || args.iter().any(|a| a == "-h" || a == "--help") {
        return print_stdout_text(INTERACT_USAGE);
    }

    // INVARIANT: route JS-only turn modes before native flag validation so JS options pass through.
    if has_js_turn_flag(args) {
        if let Some(code) = try_js_fallback(full_args) {
            return code;
        }
        return print_error_exit(&CliError::bad_request(
            "unsupported_option",
            "--prompt, --code, and --code-file require the JS runtime; run via `npx lusor-ai` or set LUSOR_JS_FALLBACK_BIN",
        ));
    }

    let cli = match parse_interact_args(args) {
        Ok(parsed) => parsed,
        Err(err) => return print_error_exit(&err),
    };

    let sessions_dir = default_sessions_dir();
    if cli.stop {
        return match handle_stop_session(&sessions_dir, &cli) {
            Ok(body) => print_json_exit(&body, EXIT_OK),
            Err(err) if err.code == "not_found" => {
                if cli.session_id.as_deref().is_some_and(is_js_local_uuid) {
                    if let Some(code) = try_js_fallback(full_args) {
                        return code;
                    }
                }
                print_error_exit(&err)
            }
            Err(err) => print_error_exit(&err),
        };
    }

    let Some(raw_json) = cli.direct_raw.as_deref() else {
        return print_error_exit(&CliError::bad_request(
            "bad_request",
            "pass --direct <json> (or --id <session> --stop)",
        ));
    };

    let (actions, single) = match parse_direct_actions(raw_json) {
        Ok(parsed) => parsed,
        Err(err) => return print_error_exit(&err),
    };

    let (mut session, _lock) = match open_or_resume_session(&sessions_dir, &cli, full_args) {
        SessionOpenOutcome::Ready(sess, lock) => (*sess, lock),
        SessionOpenOutcome::Exit(code) => return code,
    };

    if let Err(err) = validate_actions_for_platform(&actions, session.platform) {
        return print_error_exit(&err);
    }

    let (body, exit_code) =
        match execute_session_turn(&mut session, cli.session_id.is_some(), &actions, single) {
            Ok(res) => res,
            Err(err) => return print_error_exit(&err),
        };

    if let Err(err) = save_session(&sessions_dir, &session) {
        let combined = attach_save_failure(body, &err);
        return print_json_exit(&combined, EXIT_RUNTIME_ERROR);
    }

    print_json_exit(&body, exit_code)
}

#[cfg(test)]
mod tests {
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::thread;

    use tempfile::tempdir;

    use super::*;
    use crate::EXIT_BAD_REQUEST;
    use lusor_drivers::uiautomator::ScreenSize;

    struct DummyBackend {
        platform: Platform,
        set_value_calls: Vec<(Frame, String)>,
        tap_calls: Vec<Point>,
        screen_label: String,
    }

    impl DummyBackend {
        fn ios() -> Self {
            Self {
                platform: Platform::Ios,
                set_value_calls: Vec::new(),
                tap_calls: Vec::new(),
                screen_label: "General".to_string(),
            }
        }
    }

    impl InteractBackend for DummyBackend {
        fn platform(&self) -> Platform {
            self.platform
        }

        fn read_screen(&mut self) -> Result<RawScreen, String> {
            Ok(RawScreen {
                size: Some(ScreenSize::new(393, 852)),
                app: Some("com.apple.Preferences".to_string()),
                elements: vec![
                    InteractElement {
                        r#ref: None,
                        frame: [20, 100, 300, 44],
                        text: Some(self.screen_label.clone()),
                        desc: None,
                        id: Some("general_row".to_string()),
                        class: "Button".to_string(),
                        value: None,
                        range: None,
                        checked: None,
                        selected: None,
                        disabled: None,
                    },
                    InteractElement {
                        r#ref: None,
                        frame: [20, 300, 120, 180],
                        text: Some("Hour".to_string()),
                        desc: None,
                        id: None,
                        class: "XCUIElementTypePickerWheel".to_string(),
                        value: Some("10".to_string()),
                        range: None,
                        checked: None,
                        selected: None,
                        disabled: None,
                    },
                ],
                formatted: None,
            })
        }

        fn tap(&mut self, point: Point) -> Result<(), String> {
            self.tap_calls.push(point);
            Ok(())
        }

        fn type_text(&mut self, _text: &str, _clear: bool) -> Result<(), String> {
            Ok(())
        }

        fn set_value(&mut self, frame: Frame, value: &str) -> Result<(), String> {
            self.set_value_calls.push((frame, value.to_string()));
            Ok(())
        }

        fn swipe(&mut self, _s: Point, _e: Point, _ms: u32) -> Result<(), String> {
            Ok(())
        }

        fn key(&mut self, _k: Option<&str>, _c: Option<u32>) -> Result<(), String> {
            Ok(())
        }

        fn back(&mut self) -> Result<(), String> {
            Ok(())
        }

        fn home(&mut self) -> Result<(), String> {
            Ok(())
        }

        fn recent(&mut self) -> Result<(), String> {
            Ok(())
        }

        fn open_app(&mut self, _app: &str, _activity: Option<&str>) -> Result<(), String> {
            Ok(())
        }
    }

    #[test]
    fn persists_session_with_strict_permissions_and_refuses_symlinks() {
        let tmp = tempdir().expect("tempdir");
        let sessions_dir = tmp.path().join("sessions");

        let session = PersistedSession {
            id: "demo-1".to_string(),
            platform: Platform::Android,
            device: "emulator-5554".to_string(),
            wda_url: None,
            runner_instance_id: None,
            seq: 2,
            snapshot: None,
            stopped: false,
        };
        save_session(&sessions_dir, &session).expect("save session");
        let loaded = load_session(&sessions_dir, "demo-1").expect("load session");
        assert_eq!(loaded, session);

        #[cfg(unix)]
        {
            use std::os::unix::fs::{symlink, PermissionsExt};
            let dir_mode = fs::metadata(&sessions_dir)
                .expect("dir meta")
                .permissions()
                .mode()
                & 0o777;
            let file_mode = fs::metadata(sessions_dir.join("demo-1.json"))
                .expect("file meta")
                .permissions()
                .mode()
                & 0o777;
            assert_eq!(dir_mode, 0o700);
            assert_eq!(file_mode, 0o600);

            let outside = tmp.path().join("outside.json");
            fs::write(&outside, "{}").expect("write outside");
            symlink(&outside, sessions_dir.join("link-sess.json")).expect("symlink");
            let err = load_session(&sessions_dir, "link-sess").expect_err("must refuse symlink");
            assert_eq!(err.code, "unsafe_path");

            let real_root = tmp.path().join("real-state");
            fs::create_dir_all(real_root.join("nested").join("sessions")).expect("real dirs");
            let linked_root = tmp.path().join("linked-state");
            symlink(&real_root, &linked_root).expect("intermediate symlink");
            let escaped_sessions = linked_root.join("nested").join("sessions");

            let save_err = save_session(&escaped_sessions, &session)
                .expect_err("must refuse intermediate symlink on save");
            assert_eq!(save_err.code, "unsafe_path");

            let load_err = load_session(&escaped_sessions, "demo-1")
                .expect_err("must refuse intermediate symlink on load");
            assert_eq!(load_err.code, "unsafe_path");
        }

        let chmod_err = ensure_private_dir_with(&sessions_dir, |_| {
            Err(std::io::Error::new(
                std::io::ErrorKind::PermissionDenied,
                "chmod denied",
            ))
        })
        .expect_err("must propagate chmod failure");
        assert_eq!(chmod_err.code, "io_error");

        assert!(validate_session_id("../escape").is_err());
        assert!(validate_session_id("a/b").is_err());
    }

    #[test]
    fn enforces_id_resume_device_match_and_fails_closed_on_missing_id() {
        let tmp = tempdir().expect("tempdir");
        let sessions_dir = tmp.path().join("sessions");

        let saved = PersistedSession {
            id: "sess-android".to_string(),
            platform: Platform::Android,
            device: "emulator-5554".to_string(),
            wda_url: None,
            runner_instance_id: None,
            seq: 1,
            snapshot: None,
            stopped: false,
        };
        save_session(&sessions_dir, &saved).expect("save");

        let missing =
            resume_existing_session(&sessions_dir, "missing-id", &InteractCliArgs::default())
                .expect_err("missing id must fail closed");
        assert_eq!(missing.code, "not_found");
        assert_eq!(missing.exit_code, EXIT_BAD_REQUEST);

        let mismatch_serial = resume_existing_session(
            &sessions_dir,
            "sess-android",
            &InteractCliArgs {
                device: Some("emulator-5556".to_string()),
                ..InteractCliArgs::default()
            },
        )
        .expect_err("conflicting serial must return device_mismatch");
        assert_eq!(mismatch_serial.code, "device_mismatch");
        assert_eq!(mismatch_serial.exit_code, EXIT_BAD_REQUEST);

        let mismatch_wda = resume_existing_session(
            &sessions_dir,
            "sess-android",
            &InteractCliArgs {
                wda_url: Some("http://127.0.0.1:8100".to_string()),
                ..InteractCliArgs::default()
            },
        )
        .expect_err("wda url on android session must return device_mismatch");
        assert_eq!(mismatch_wda.code, "device_mismatch");

        let matched = resume_existing_session(
            &sessions_dir,
            "sess-android",
            &InteractCliArgs {
                device: Some("emulator-5554".to_string()),
                ..InteractCliArgs::default()
            },
        )
        .expect("matching serial resumes");
        assert_eq!(matched.device, "emulator-5554");

        assert!(is_js_local_uuid(
            "local-550e8400-e29b-41d4-a716-446655440000"
        ));
        assert!(!is_js_local_uuid("local-1234-0-abcd"));
        assert!(!is_js_local_uuid("sess-android"));
    }

    #[test]
    fn enforces_per_id_session_lock_and_returns_busy_on_contention() {
        let tmp = tempdir().expect("tempdir");
        let sessions_dir = tmp.path().join("sessions");
        let saved = PersistedSession {
            id: "locked-sess".to_string(),
            platform: Platform::Android,
            device: "emulator-5554".to_string(),
            wda_url: None,
            runner_instance_id: None,
            seq: 1,
            snapshot: None,
            stopped: false,
        };
        save_session(&sessions_dir, &saved).expect("save");

        let guard = SessionLockGuard::acquire(&sessions_dir, "locked-sess").expect("acquire");
        let second = SessionLockGuard::acquire(&sessions_dir, "locked-sess")
            .expect_err("contended lock must fail with busy");
        assert_eq!(second.code, "busy");
        assert_eq!(second.exit_code, EXIT_BAD_REQUEST);

        let stop_busy = handle_stop_session(
            &sessions_dir,
            &InteractCliArgs {
                session_id: Some("locked-sess".to_string()),
                stop: true,
                ..InteractCliArgs::default()
            },
        )
        .expect_err("stop while locked must return busy");
        assert_eq!(stop_busy.code, "busy");

        drop(guard);
        let stopped = handle_stop_session(
            &sessions_dir,
            &InteractCliArgs {
                session_id: Some("locked-sess".to_string()),
                stop: true,
                ..InteractCliArgs::default()
            },
        )
        .expect("stop after release succeeds");
        assert_eq!(stopped["status"], "stopped");
    }

    #[test]
    fn validates_nul_unknown_keys_malformed_refs_and_limits_upfront() {
        assert!(parse_direct_actions(r#"{"type":"fill","ref":"e0","text":"ab\u0000cd"}"#).is_err());
        assert!(parse_direct_actions(r#"{"type":"type","text":"ab\u0000cd"}"#).is_err());
        assert!(parse_direct_actions(r#"{"type":"tap","ref":"badref"}"#).is_err());
        assert!(parse_direct_actions(r#"{"type":"tap","ref":"s1:e0","seq":2}"#).is_err());
        assert!(parse_direct_actions(r#"{"type":"tap","x":1,"y":2,"extra":true}"#).is_err());
        assert!(parse_direct_actions(r#"{"type":"state","unknown":1}"#).is_err());
        assert!(parse_direct_actions(
            r#"{"type":"fill","selector":{"text":"Email","extra":1},"text":"hi"}"#
        )
        .is_err());
        let too_long = format!(
            r#"{{"type":"type","text":"{}"}}"#,
            "a".repeat(MAX_TEXT_CHARS + 1)
        );
        assert!(parse_direct_actions(&too_long).is_err());
        let bad_sel_nel = r#"{"type":"tap","text":"\u0085"}"#;
        assert!(parse_direct_actions(bad_sel_nel).is_ok());
        assert!(parse_direct_actions(r#"{"type":"tap","ref":"\u0085e0"}"#).is_err());
    }

    #[test]
    fn routes_js_prompt_and_code_before_native_flag_validation() {
        let args = vec![
            "app://settings".to_string(),
            "--formats".to_string(),
            "markdown".to_string(),
            "--prompt".to_string(),
            "Turn on Wi-Fi".to_string(),
        ];
        assert!(has_js_turn_flag(&args));

        let direct_with_prompt_value = vec!["--direct".to_string(), "--prompt".to_string()];
        assert!(!has_js_turn_flag(&direct_with_prompt_value));
    }

    #[test]
    fn preserves_completed_step_outcomes_when_session_save_fails() {
        let body = json!({
            "success": true,
            "id": "s-1",
            "status": "completed",
            "outputKind": "direct",
            "output": [{ "type": "tap", "ok": true, "x": 10, "y": 20 }],
            "error": Value::Null,
        });
        let err = CliError::runtime("io_error", "disk full");
        let merged = attach_save_failure(body, &err);
        assert_eq!(merged["success"], false);
        assert_eq!(merged["status"], "failed");
        assert_eq!(merged["sessionSaved"], false);
        assert_eq!(merged["output"][0]["type"], "tap");
        assert_eq!(merged["output"][0]["ok"], true);
        assert!(merged["error"]
            .as_str()
            .unwrap_or("")
            .contains("session_save_failed"));
    }

    #[test]
    fn executes_direct_actions_across_turns_including_stale_ref_and_ios_picker_wheel() {
        let (turn1_actions, single1) =
            parse_direct_actions(r#"[{"type":"state"}]"#).expect("parse turn1");
        let mut engine = InteractEngine::new(DummyBackend::ios());

        let (body1, code1) = execute_direct_actions("s-1", &mut engine, &turn1_actions, single1);
        assert_eq!(code1, EXIT_OK);
        assert_eq!(body1["success"], true);
        assert_eq!(body1["output"][0]["elementCount"], 2);
        assert_eq!(body1["output"][0]["screenWidth"], 393);
        assert_eq!(body1["output"][0]["screenHeight"], 852);
        assert_eq!(engine.seq(), 1);

        let (turn2_actions, single2) =
            parse_direct_actions(r#"{"type":"fill","ref":"e1","seq":1,"text":"11"}"#)
                .expect("parse turn2");
        let (body2, code2) = execute_direct_actions("s-1", &mut engine, &turn2_actions, single2);
        assert_eq!(code2, EXIT_OK);
        assert_eq!(body2["output"]["mode"], "set_value");
        assert_eq!(body2["output"]["x"], 80);
        assert_eq!(body2["output"]["y"], 390);
        assert_eq!(engine.backend().tap_calls, Vec::<Point>::new());
        assert_eq!(
            engine.backend().set_value_calls,
            vec![([20, 300, 120, 180], "11".to_string())]
        );

        let (turn3_actions, single3) =
            parse_direct_actions(r#"{"type":"tap","ref":"e0","seq":1}"#).expect("parse turn3");
        let (body3, code3) = execute_direct_actions("s-1", &mut engine, &turn3_actions, single3);
        assert_eq!(code3, EXIT_RUNTIME_ERROR);
        assert_eq!(body3["code"], "stale_ref");
        assert_eq!(body3["expectedSeq"], 1);
        assert_eq!(body3["currentSeq"], 2);
        assert!(body3["screen"].is_object());
        assert_eq!(body3["screen"]["elementCount"], 2);
    }

    #[test]
    fn resolves_relative_sessions_dir_against_cwd() {
        let resolved = resolve_sessions_dir_path(Path::new("relative-sessions"));
        let cwd = std::env::current_dir().expect("cwd");
        assert_eq!(resolved, cwd.join("relative-sessions"));
    }

    struct MockWdaRequest {
        method: String,
        path: String,
        body: String,
    }

    fn spawn_wda_mock(
        responses: Vec<(u16, String)>,
    ) -> (String, thread::JoinHandle<Vec<MockWdaRequest>>) {
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind");
        let url = format!("http://{}", listener.local_addr().expect("addr"));
        let handle = thread::spawn(move || {
            let mut seen = Vec::new();
            for (status, body) in responses {
                let (mut stream, _) = listener.accept().expect("accept");
                let mut buf = Vec::new();
                let mut tmp = [0u8; 4096];
                let mut header_end = None;
                let mut content_len = 0usize;
                loop {
                    let n = stream.read(&mut tmp).expect("read");
                    if n == 0 {
                        break;
                    }
                    buf.extend_from_slice(&tmp[..n]);
                    if header_end.is_none() {
                        if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
                            header_end = Some(pos + 4);
                            let head = String::from_utf8_lossy(&buf[..pos]);
                            for line in head.lines().skip(1) {
                                if let Some((k, v)) = line.split_once(':') {
                                    if k.eq_ignore_ascii_case("content-length") {
                                        content_len = v.trim().parse().unwrap_or(0);
                                    }
                                }
                            }
                        }
                    }
                    if let Some(end) = header_end {
                        if buf.len() >= end + content_len {
                            break;
                        }
                    }
                }
                let end = header_end.unwrap_or(buf.len());
                let head = String::from_utf8_lossy(&buf[..end]).to_string();
                let first_line = head.lines().next().unwrap_or("");
                let mut parts = first_line.split_whitespace();
                let method = parts.next().unwrap_or("").to_string();
                let path = parts.next().unwrap_or("").to_string();
                let req_body = String::from_utf8_lossy(&buf[end..]).to_string();
                seen.push(MockWdaRequest {
                    method,
                    path,
                    body: req_body,
                });
                let resp = format!(
                    "HTTP/1.1 {status} OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                );
                stream.write_all(resp.as_bytes()).expect("write");
            }
            seen
        });
        (url, handle)
    }

    #[test]
    fn wda_backend_uses_lusor_routes_and_preserves_state_errors() {
        let (url, handle) = spawn_wda_mock(vec![
            (
                200,
                json!({
                    "a11y_tree": "Application, label: 'Settings'\n  TextField, {{20.0, 100.0}, {300.0, 44.0}}, label: 'Search'",
                    "device_context": { "screen_bounds": { "width": 393, "height": 852 } },
                    "phone_state": { "packageName": "com.apple.Preferences" }
                })
                .to_string(),
            ),
            (200, json!({ "ok": true }).to_string()),
            (200, json!({ "ok": true }).to_string()),
            (200, json!({ "ok": true }).to_string()),
            (
                503,
                json!({ "error": "runner_timeout: state timed out" }).to_string(),
            ),
        ]);

        let client = WdaClient::new(&url).expect("client");
        let mut engine = InteractEngine::new(WdaBackend { client });
        let (actions, single) = parse_direct_actions(
            r#"[{"type":"state"},{"type":"fill","ref":"e0","seq":1,"text":"Wi-Fi","clear":true},{"type":"back"},{"type":"state"}]"#,
        )
        .expect("parse");
        let (body, code) = execute_direct_actions("ios-1", &mut engine, &actions, single);
        assert_eq!(code, EXIT_RUNTIME_ERROR);
        assert!(body["error"]
            .as_str()
            .unwrap_or("")
            .contains("runner_timeout"));

        let seen = handle.join().expect("join");
        let paths: Vec<(&str, &str)> = seen
            .iter()
            .map(|r| (r.method.as_str(), r.path.as_str()))
            .collect();
        assert_eq!(
            paths,
            vec![
                ("POST", "/state"),
                ("POST", "/gestures/tap"),
                ("POST", "/inputs/type"),
                ("POST", "/inputs/key"),
                ("POST", "/state"),
            ]
        );
        assert_eq!(
            serde_json::from_str::<Value>(&seen[2].body).expect("type body"),
            json!({ "rect": "", "text": "Wi-Fi", "clear": true })
        );
        assert_eq!(
            serde_json::from_str::<Value>(&seen[3].body).expect("key body"),
            json!({ "key": "back" })
        );
    }
}
