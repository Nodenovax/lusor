//! `lusor devices` command: lists local Android `adb` devices and optional iPhone WDA status.

use std::time::Duration;

use lusor_drivers::adb::{AdbClient, AdbConnection, AdbDevice, AdbError};
use lusor_drivers::wda::{normalize_wda_url, WdaClient, WdaStatus};
use serde::Serialize;

use crate::{
    print_error_exit, print_json_exit, print_stdout_text, take_unique_flag, CliError, EXIT_OK,
};

const DEFAULT_WDA_URL: &str = "http://127.0.0.1:8100";
const WDA_PROBE_TIMEOUT: Duration = Duration::from_millis(1_500);

const DEVICES_USAGE: &str = "\
lusor devices: list local Android (adb) and iPhone (WebDriverAgent) devices as JSON.

Usage:
  lusor devices [--wda-url <url>]

Options:
  --wda-url <url>  Probe only this WebDriverAgent URL
  -h, --help       Show this help text
";

/// JSON entry printed by `lusor devices`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ListedDevice {
    /// Device serial (for Android) or WDA URL (for iOS).
    pub serial: String,
    /// Connection state (`device`, `offline`, `unauthorized`, `no permissions`, ...).
    pub state: String,
    /// Mobile platform (`android` or `ios`).
    pub platform: &'static str,
    /// Transport classification for Android (`wifi`, `usb`, `emulator`).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub connection: Option<AdbConnection>,
    /// Device model if reported.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    /// Product code if reported.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub product: Option<String>,
    /// Device code name if reported.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub device: Option<String>,
    /// `WebDriverAgent` URL for iOS devices.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub wda_url: Option<String>,
    /// iPhone UDID if reported.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub udid: Option<String>,
    /// iOS version if reported.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ios_version: Option<String>,
    /// Recovery hint for unauthorized, offline, or permission-blocked Android devices.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub recovery_hint: Option<&'static str>,
}

impl ListedDevice {
    /// Converts a parsed [`AdbDevice`] into a CLI JSON device record.
    #[must_use]
    pub fn from_adb(dev: AdbDevice) -> Self {
        let recovery_hint = dev.state.recovery_hint();
        let state = dev.state.as_str().to_string();
        Self {
            serial: dev.serial,
            state,
            platform: "android",
            connection: Some(dev.connection),
            model: dev.model,
            product: dev.product,
            device: dev.device,
            wda_url: None,
            udid: None,
            ios_version: None,
            recovery_hint,
        }
    }

    /// Converts a ready [`WdaStatus`] into a CLI JSON device record.
    #[must_use]
    pub fn from_wda(url: String, status: WdaStatus) -> Self {
        Self {
            serial: url.clone(),
            state: "device".to_string(),
            platform: "ios",
            connection: None,
            model: status.model,
            product: None,
            device: None,
            wda_url: Some(url),
            udid: status.udid,
            ios_version: status.ios_version,
            recovery_hint: None,
        }
    }
}

/// Probes a `WebDriverAgent` URL with a short timeout, returning `Some` only when `ready: true`.
#[must_use]
pub fn probe_wda(url: &str, timeout: Duration) -> Option<WdaStatus> {
    let client = WdaClient::with_timeout(url, timeout).ok()?;
    let status = client.status().ok()?;
    status.ready.then_some(status)
}

enum DevicesAction {
    Help,
    List { wda_url: Option<String> },
}

/// Parses `devices` CLI arguments and returns the parsed action.
fn parse_devices_args(args: &[String]) -> Result<DevicesAction, CliError> {
    let mut wda_url: Option<String> = None;
    let mut i = 0;
    while i < args.len() {
        let arg = args[i].as_str();
        if arg == "-h" || arg == "--help" {
            return Ok(DevicesAction::Help);
        }
        if arg == "--wda-url" || arg.starts_with("--wda-url=") {
            take_unique_flag(args, &mut i, "--wda-url", &mut wda_url)?;
            continue;
        }
        if arg.starts_with('-') {
            return Err(CliError::bad_request(
                "unsupported_option",
                format!("{arg} is not an option of lusor devices"),
            ));
        }
        return Err(CliError::bad_request(
            "bad_request",
            format!("devices takes no positional arguments (got \"{arg}\")"),
        ));
    }
    Ok(DevicesAction::List { wda_url })
}

/// Executes `lusor devices`.
#[must_use]
pub fn run_command(args: &[String]) -> u8 {
    let parsed = match parse_devices_args(args) {
        Ok(DevicesAction::List { wda_url }) => wda_url,
        Ok(DevicesAction::Help) => return print_stdout_text(DEVICES_USAGE),
        Err(err) => return print_error_exit(&err),
    };

    if let Some(raw_wda) = parsed {
        let normalized = match normalize_wda_url(&raw_wda) {
            Ok(url) => url,
            Err(err) => {
                return print_error_exit(&CliError::bad_request("bad_request", err.to_string()));
            }
        };
        let list: Vec<ListedDevice> = probe_wda(&normalized, WDA_PROBE_TIMEOUT)
            .map(|status| ListedDevice::from_wda(normalized, status))
            .into_iter()
            .collect();
        return print_json_exit(&list, EXIT_OK);
    }

    let env_wda = match std::env::var("LUSOR_WDA_URL") {
        Ok(raw) if !raw.trim().is_empty() => match normalize_wda_url(&raw) {
            Ok(url) => url,
            Err(err) => {
                return print_error_exit(&CliError::bad_request(
                    "bad_request",
                    format!("LUSOR_WDA_URL: {err}"),
                ));
            }
        },
        _ => DEFAULT_WDA_URL.to_string(),
    };

    let adb_result = AdbClient::global().list_devices();
    let wda_status = probe_wda(&env_wda, WDA_PROBE_TIMEOUT);

    match (adb_result, wda_status) {
        (Err(err), None) => {
            let detail = match err {
                AdbError::NotFound => {
                    "adb not found on PATH and no WebDriverAgent answered".to_string()
                }
                other => other.to_string(),
            };
            print_error_exit(&CliError::bad_request("device_route_unavailable", detail))
        }
        (adb_res, wda_opt) => {
            let mut list: Vec<ListedDevice> = adb_res
                .unwrap_or_default()
                .into_iter()
                .map(ListedDevice::from_adb)
                .collect();
            if let Some(status) = wda_opt {
                list.push(ListedDevice::from_wda(env_wda, status));
            }
            print_json_exit(&list, EXIT_OK)
        }
    }
}
