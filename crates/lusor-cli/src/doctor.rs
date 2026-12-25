//! `lusor doctor` command: inspects local runtime, Android `adb` devices,
//! iPhone `iproxy`/WDA readiness, `ffmpeg`, model provider environment variables,
//! and `LUSOR_API_KEY` Cloud API authentication.

use std::collections::BTreeMap;
use std::process::Command;
use std::time::Duration;

use lusor_drivers::adb::{adb_recovery_steps, AdbClient, AdbDevice, AdbError};
use lusor_drivers::wda::normalize_wda_url;
use serde::Serialize;
use serde_json::{json, Value};
use url::Url;

use crate::devices::probe_wda;
use crate::{
    find_executable_on_path, is_loopback_host, print_error_exit, print_json_exit,
    print_stdout_text, take_unique_flag, CliError, EXIT_OK, EXIT_RUNTIME_ERROR, VERSION,
};

const DEFAULT_WDA_URL: &str = "http://127.0.0.1:8100";
const DEFAULT_CLOUD_API_ORIGIN: &str = "https://api.lusor.ai";
const DEFAULT_MODEL: &str = "deepseek/deepseek-flash";
const WDA_PROBE_TIMEOUT: Duration = Duration::from_millis(1_500);
const CLOUD_PROBE_TIMEOUT: Duration = Duration::from_secs(5);

const KNOWN_PROVIDER_ENV_VARS: &[&str] = &[
    "DEEPSEEK_API_KEY",
    "OPENAI_API_KEY",
    "ANTHROPIC_API_KEY",
    "GEMINI_API_KEY",
];

const DOCTOR_USAGE: &str = "\
lusor doctor: check local device tools, model keys, and Lusor Cloud auth.

Usage:
  lusor doctor [--wda-url <url>] [--model <provider/model>] [--cloud]

Options:
  --wda-url <url>           Probe a specific iPhone WebDriverAgent URL
  --model <provider/model>  Check API key readiness for this model (default: deepseek/deepseek-flash)
  --cloud                   Require Lusor Cloud API readiness (LUSOR_API_KEY) for exit code 0
  -h, --help                Show this help text

Exit codes:
  0  Ready
  1  Not ready or check failed
  2  Invalid arguments
";

/// Status of an individual doctor check.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum DoctorStatus {
    /// Check passed.
    Ok,
    /// Optional or partial issue.
    Warn,
    /// Required check failed.
    Fail,
}

/// One diagnostic check entry in a [`DoctorReport`].
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct DoctorCheck {
    /// Machine-readable check identifier.
    pub id: &'static str,
    /// Display label.
    pub label: &'static str,
    /// Check status (`ok`, `warn`, `fail`).
    pub status: DoctorStatus,
    /// Human-readable status summary.
    pub detail: String,
    /// Suggested remediation command or action.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fix: Option<String>,
    /// Structured metadata for callers.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub meta: Option<Value>,
}

/// Summary readiness flags in a [`DoctorReport`].
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct DoctorReady {
    /// Local phone attached and model key configured.
    pub local: bool,
    /// Lusor Cloud API key configured and verified.
    pub cloud: bool,
}

/// Full JSON report printed by `lusor doctor`.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct DoctorReport {
    /// Overall readiness status.
    pub ok: bool,
    /// CLI version string.
    pub version: String,
    /// Host operating system name.
    pub platform: &'static str,
    /// Mode readiness flags.
    pub ready: DoctorReady,
    /// One-line summary.
    pub summary: String,
    /// Individual check entries.
    pub checks: Vec<DoctorCheck>,
}

/// Parsed CLI options for `lusor doctor`.
#[derive(Debug, Default)]
pub struct DoctorOptions {
    /// Optional explicit `--wda-url`.
    pub wda_url: Option<String>,
    /// Optional explicit `--model <provider/model>`.
    pub model: Option<String>,
    /// Whether `--cloud` readiness is required for exit code `0`.
    pub cloud: bool,
}

fn provider_env_hints(provider: &str) -> &'static [&'static str] {
    match provider {
        "deepseek" => &["DEEPSEEK_API_KEY"],
        "openai" => &["OPENAI_API_KEY"],
        "anthropic" => &["ANTHROPIC_API_KEY", "ANTHROPIC_OAUTH_TOKEN"],
        "google" | "gemini" => &["GEMINI_API_KEY"],
        "groq" => &["GROQ_API_KEY"],
        "xai" => &["XAI_API_KEY"],
        "mistral" => &["MISTRAL_API_KEY"],
        "fireworks" => &["FIREWORKS_API_KEY"],
        "cerebras" => &["CEREBRAS_API_KEY"],
        "azure" => &["AZURE_OPENAI_API_KEY"],
        _ => &[],
    }
}

fn check_runtime() -> DoctorCheck {
    DoctorCheck {
        id: "runtime",
        label: "Runtime",
        status: DoctorStatus::Ok,
        detail: format!(
            "lusor {VERSION} (native Rust binary) on {}/{}",
            std::env::consts::OS,
            std::env::consts::ARCH
        ),
        fix: None,
        meta: Some(json!({
            "runtime": "rust",
            "version": VERSION,
            "platform": std::env::consts::OS,
            "arch": std::env::consts::ARCH,
        })),
    }
}

fn check_adb() -> DoctorCheck {
    match AdbClient::global().list_devices() {
        Err(AdbError::NotFound) => DoctorCheck {
            id: "adb",
            label: "Android (adb)",
            status: DoctorStatus::Warn,
            detail: "adb not found on PATH".to_string(),
            fix: Some(
                "Install Android Platform Tools (adb) to control Android phones over Wi-Fi (adb connect or Wireless Debugging), USB, or Android Emulators."
                    .to_string(),
            ),
            meta: Some(json!({
                "available": false,
                "authorizedCount": 0,
                "totalCount": 0,
                "devices": [],
            })),
        },
        Err(err) => DoctorCheck {
            id: "adb",
            label: "Android (adb)",
            status: DoctorStatus::Warn,
            detail: format!("adb devices -l failed: {err}"),
            fix: Some(
                "Start the adb server (adb start-server) and reconnect your Android phone over Wi-Fi, USB, or an Android Emulator."
                    .to_string(),
            ),
            meta: Some(json!({
                "available": true,
                "authorizedCount": 0,
                "totalCount": 0,
                "devices": [],
            })),
        },
        Ok(devices) => format_adb_devices_check(&devices),
    }
}

fn format_adb_devices_check(devices: &[AdbDevice]) -> DoctorCheck {
    let authorized: Vec<&AdbDevice> = devices.iter().filter(|d| d.state.is_authorized()).collect();
    let other: Vec<&AdbDevice> = devices
        .iter()
        .filter(|d| !d.state.is_authorized())
        .collect();
    let meta = json!({
        "available": true,
        "authorizedCount": authorized.len(),
        "totalCount": devices.len(),
        "devices": devices,
    });

    if !authorized.is_empty() {
        let summary_list = authorized
            .iter()
            .map(|d| {
                let conn = serde_json::to_string(&d.connection)
                    .unwrap_or_default()
                    .trim_matches('"')
                    .to_string();
                match &d.model {
                    Some(model) => format!("{} ({model}, {conn})", d.serial),
                    None => format!("{} ({conn})", d.serial),
                }
            })
            .collect::<Vec<_>>()
            .join(", ");
        let extra = if other.is_empty() {
            String::new()
        } else {
            let list = other
                .iter()
                .map(|d| format!("{}: {}", d.serial, d.state.as_str()))
                .collect::<Vec<_>>()
                .join(", ");
            format!("; {} other ({list})", other.len())
        };
        let plural = if authorized.len() == 1 { "" } else { "s" };
        return DoctorCheck {
            id: "adb",
            label: "Android (adb)",
            status: DoctorStatus::Ok,
            detail: format!(
                "{} authorized Android device{plural}: {summary_list}{extra}",
                authorized.len()
            ),
            fix: None,
            meta: Some(meta),
        };
    }

    if !other.is_empty() {
        let details = other
            .iter()
            .map(|d| format!("{} ({})", d.serial, d.state.as_str()))
            .collect::<Vec<_>>()
            .join(", ");
        let steps = adb_recovery_steps(devices);
        let plural = if other.len() == 1 { "" } else { "s" };
        return DoctorCheck {
            id: "adb",
            label: "Android (adb)",
            status: DoctorStatus::Warn,
            detail: format!(
                "{} Android device{plural} found, none authorized: {details}",
                other.len()
            ),
            fix: Some(format!("{}, then re-run lusor doctor.", steps.join(". "))),
            meta: Some(meta),
        };
    }

    DoctorCheck {
        id: "adb",
        label: "Android (adb)",
        status: DoctorStatus::Warn,
        detail: "adb installed, no Android devices connected".to_string(),
        fix: Some(
            "Connect an Android phone over Wi-Fi (adb connect / Wireless Debugging) or USB, or launch an Android Emulator."
                .to_string(),
        ),
        meta: Some(meta),
    }
}

fn check_ios_wda(explicit_wda: Option<&str>) -> Result<DoctorCheck, CliError> {
    let iproxy_available = find_executable_on_path("iproxy").is_some();
    let env_raw = std::env::var("LUSOR_WDA_URL")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    let (target_url, explicit) = if let Some(flag_url) = explicit_wda {
        let normalized = normalize_wda_url(flag_url)
            .map_err(|err| CliError::bad_request("bad_request", format!("--wda-url: {err}")))?;
        (normalized, true)
    } else if let Some(env_url) = env_raw {
        match normalize_wda_url(&env_url) {
            Ok(normalized) => (normalized, true),
            Err(_) => {
                return Ok(DoctorCheck {
                    id: "ios_wda",
                    label: "iPhone (WebDriverAgent)",
                    status: DoctorStatus::Fail,
                    detail: "LUSOR_WDA_URL is not a valid http:// or https:// address".to_string(),
                    fix: Some(
                        "Set LUSOR_WDA_URL to an http:// or https:// runner URL with no credentials, query, or fragment (for example http://127.0.0.1:8100)."
                            .to_string(),
                    ),
                    meta: Some(json!({
                        "url": DEFAULT_WDA_URL,
                        "explicit": true,
                        "reachable": false,
                        "iproxyAvailable": iproxy_available,
                    })),
                });
            }
        }
    } else {
        (DEFAULT_WDA_URL.to_string(), false)
    };

    let iproxy_note = if iproxy_available {
        "iproxy available"
    } else {
        "iproxy not found"
    };

    if let Some(status) = probe_wda(&target_url, WDA_PROBE_TIMEOUT) {
        let mut parts = Vec::new();
        if let Some(model) = &status.model {
            parts.push(model.clone());
        }
        if let Some(ver) = &status.ios_version {
            parts.push(format!("iOS {ver}"));
        }
        let info = if parts.is_empty() {
            String::new()
        } else {
            format!(" ({})", parts.join(", "))
        };
        return Ok(DoctorCheck {
            id: "ios_wda",
            label: "iPhone (WebDriverAgent)",
            status: DoctorStatus::Ok,
            detail: format!("WebDriverAgent ready at {target_url}{info}; {iproxy_note}"),
            fix: None,
            meta: Some(json!({
                "url": target_url,
                "explicit": explicit,
                "reachable": true,
                "iproxyAvailable": iproxy_available,
                "model": status.model,
                "iosVersion": status.ios_version,
                "udid": status.udid,
            })),
        });
    }

    let mut fix = "Start the Lusor WebDriverAgent runner on an iPhone (isolated tunnel WDA or USB via iproxy 8100 8100) or an iOS Simulator, then pass --wda-url or set LUSOR_WDA_URL.".to_string();
    if !iproxy_available {
        fix.push_str(" Install libimobiledevice if you need iproxy for USB forwarding.");
    }

    Ok(DoctorCheck {
        id: "ios_wda",
        label: "iPhone (WebDriverAgent)",
        status: if explicit_wda.is_some() {
            DoctorStatus::Fail
        } else {
            DoctorStatus::Warn
        },
        detail: format!("No WebDriverAgent runner answered at {target_url} ({iproxy_note})"),
        fix: Some(fix),
        meta: Some(json!({
            "url": target_url,
            "explicit": explicit,
            "reachable": false,
            "iproxyAvailable": iproxy_available,
        })),
    })
}

fn check_ffmpeg() -> DoctorCheck {
    match Command::new("ffmpeg").arg("-version").output() {
        Ok(out) if out.status.success() => {
            let stdout = String::from_utf8_lossy(&out.stdout);
            let version = stdout
                .lines()
                .next()
                .and_then(|line| line.strip_prefix("ffmpeg version "))
                .and_then(|rest| rest.split_whitespace().next())
                .map(ToString::to_string);
            let detail = match &version {
                Some(v) => format!("ffmpeg {v} available"),
                None => "ffmpeg available".to_string(),
            };
            DoctorCheck {
                id: "ffmpeg",
                label: "ffmpeg (optional)",
                status: DoctorStatus::Ok,
                detail,
                fix: None,
                meta: Some(json!({
                    "available": true,
                    "optional": true,
                    "version": version,
                })),
            }
        }
        _ => DoctorCheck {
            id: "ffmpeg",
            label: "ffmpeg (optional)",
            status: DoctorStatus::Warn,
            detail: "ffmpeg not found on PATH (optional; needed for --formats video and iPhone --record)"
                .to_string(),
            fix: Some(
                "Install ffmpeg (for example: brew install ffmpeg or apt install ffmpeg) if you plan to use --formats video or iPhone --record."
                    .to_string(),
            ),
            meta: Some(json!({
                "available": false,
                "optional": true,
            })),
        },
    }
}

fn env_is_set(name: &str) -> bool {
    std::env::var(name).is_ok_and(|val| !val.trim().is_empty())
}

fn check_model_key(model_override: Option<&str>) -> Result<DoctorCheck, CliError> {
    let model_spec = model_override
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(DEFAULT_MODEL);
    let Some((provider_raw, model_name)) = model_spec.split_once('/') else {
        return Err(CliError::bad_request(
            "bad_request",
            format!("--model must be <provider>/<model>, for example {DEFAULT_MODEL}"),
        ));
    };
    if provider_raw.is_empty() || model_name.is_empty() {
        return Err(CliError::bad_request(
            "bad_request",
            format!("--model must be <provider>/<model>, for example {DEFAULT_MODEL}"),
        ));
    }
    let provider = provider_raw.to_ascii_lowercase();

    let mut known_provider_keys = BTreeMap::new();
    let mut set_known_vars = Vec::new();
    for &var in KNOWN_PROVIDER_ENV_VARS {
        let is_set = env_is_set(var);
        known_provider_keys.insert(var, is_set);
        if is_set {
            set_known_vars.push(var);
        }
    }

    // INVARIANT: never store or print resolved secret values.
    let expected_vars = provider_env_hints(&provider);
    let matched_vars: Vec<&str> = expected_vars
        .iter()
        .copied()
        .filter(|var| env_is_set(var))
        .collect();
    let configured = !matched_vars.is_empty();

    let meta = json!({
        "model": model_spec,
        "provider": provider,
        "configured": configured,
        "expectedEnvVars": expected_vars,
        "matchedEnvVars": matched_vars,
        "knownProviderKeys": known_provider_keys,
        "setKnownProviderVars": set_known_vars,
    });

    if configured {
        return Ok(DoctorCheck {
            id: "model_key",
            label: "Model API key",
            status: DoctorStatus::Ok,
            detail: format!(
                "Model {model_spec} key is set ({})",
                matched_vars.join(", ")
            ),
            fix: None,
            meta: Some(meta),
        });
    }

    let expected_label = expected_vars.first().copied().unwrap_or("an API key");
    if !set_known_vars.is_empty() {
        let joined = set_known_vars.join(", ");
        return Ok(DoctorCheck {
            id: "model_key",
            label: "Model API key",
            status: DoctorStatus::Warn,
            detail: format!(
                "No key for {model_spec} ({expected_label} is unset); other provider keys set: {joined}"
            ),
            fix: Some(format!(
                "Export {expected_label}, or pass --model <provider/model> matching one of your configured keys ({joined})."
            )),
            meta: Some(meta),
        });
    }

    Ok(DoctorCheck {
        id: "model_key",
        label: "Model API key",
        status: DoctorStatus::Warn,
        detail: format!("No model API key found for {model_spec} ({expected_label} is unset)"),
        fix: Some(format!(
            "Export {expected_label} (or pass --model with another provider key such as OPENAI_API_KEY, ANTHROPIC_API_KEY, or GEMINI_API_KEY)."
        )),
        meta: Some(meta),
    })
}

fn resolve_cloud_origin(cloud_required: bool) -> Result<String, Box<DoctorCheck>> {
    let Some(raw) = std::env::var("LUSOR_API_URL")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
    else {
        return Ok(DEFAULT_CLOUD_API_ORIGIN.to_string());
    };

    let Ok(parsed) = Url::parse(&raw) else {
        return Err(Box::new(DoctorCheck {
            id: "cloud_api",
            label: "Lusor Cloud API",
            status: if cloud_required {
                DoctorStatus::Fail
            } else {
                DoctorStatus::Warn
            },
            detail: "LUSOR_API_URL is not a valid http:// or https:// origin".to_string(),
            fix: Some(format!(
                "Set LUSOR_API_URL to a valid https:// origin such as {DEFAULT_CLOUD_API_ORIGIN}."
            )),
            meta: Some(json!({
                "configured": env_is_set("LUSOR_API_KEY"),
                "authenticated": false,
                "apiOrigin": DEFAULT_CLOUD_API_ORIGIN,
            })),
        }));
    };
    if !matches!(parsed.scheme(), "https" | "http")
        || !parsed.username().is_empty()
        || parsed.password().is_some()
        || parsed.query().is_some()
        || parsed.fragment().is_some()
    {
        return Err(Box::new(DoctorCheck {
            id: "cloud_api",
            label: "Lusor Cloud API",
            status: if cloud_required {
                DoctorStatus::Fail
            } else {
                DoctorStatus::Warn
            },
            detail: "LUSOR_API_URL must be an https:// (or loopback http://) origin with no credentials, query, or fragment"
                .to_string(),
            fix: Some(format!(
                "Set LUSOR_API_URL to a valid https:// origin such as {DEFAULT_CLOUD_API_ORIGIN}."
            )),
            meta: Some(json!({
                "configured": env_is_set("LUSOR_API_KEY"),
                "authenticated": false,
                "apiOrigin": DEFAULT_CLOUD_API_ORIGIN,
            })),
        }));
    }
    let host = parsed.host_str().unwrap_or("");
    let normalized = raw.trim_end_matches('/').to_string();
    if parsed.scheme() == "http" && !is_loopback_host(host) {
        return Err(Box::new(DoctorCheck {
            id: "cloud_api",
            label: "Lusor Cloud API",
            status: DoctorStatus::Fail,
            detail: format!(
                "Refused insecure non-loopback HTTP LUSOR_API_URL ({normalized}); refusing to send LUSOR_API_KEY over plaintext HTTP"
            ),
            fix: Some(format!(
                "Use an https:// URL for LUSOR_API_URL (for example {DEFAULT_CLOUD_API_ORIGIN}), or http:// only for loopback addresses."
            )),
            meta: Some(json!({
                "configured": env_is_set("LUSOR_API_KEY"),
                "authenticated": false,
                "apiOrigin": normalized,
                "insecureHttp": true,
            })),
        }));
    }
    Ok(normalized)
}

fn check_cloud_api(cloud_required: bool) -> DoctorCheck {
    let api_origin = match resolve_cloud_origin(cloud_required) {
        Ok(origin) => origin,
        Err(check) => return *check,
    };

    let api_key = std::env::var("LUSOR_API_KEY")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    let Some(key) = api_key else {
        return DoctorCheck {
            id: "cloud_api",
            label: "Lusor Cloud API",
            status: if cloud_required {
                DoctorStatus::Fail
            } else {
                DoctorStatus::Warn
            },
            detail: if cloud_required {
                "LUSOR_API_KEY is not set".to_string()
            } else {
                "LUSOR_API_KEY is not set (optional for local runs; required for --cloud)"
                    .to_string()
            },
            fix: Some(
                "Create an API key at https://app.lusor.ai (API keys in the sidebar) and export LUSOR_API_KEY."
                    .to_string(),
            ),
            meta: Some(json!({
                "configured": false,
                "authenticated": false,
                "apiOrigin": api_origin,
            })),
        };
    };

    probe_cloud_devices(&api_origin, &key)
}

fn count_cloud_devices(payload: &Value) -> Option<usize> {
    payload
        .as_array()
        .map(Vec::len)
        .or_else(|| {
            payload
                .get("devices")
                .and_then(Value::as_array)
                .map(Vec::len)
        })
        .or_else(|| payload.get("data").and_then(Value::as_array).map(Vec::len))
}

fn probe_cloud_devices(api_origin: &str, key: &str) -> DoctorCheck {
    let agent = ureq::Agent::config_builder()
        .http_status_as_error(false)
        .max_redirects(0)
        .max_redirects_will_error(false)
        .timeout_global(Some(CLOUD_PROBE_TIMEOUT))
        .build()
        .new_agent();

    let url = format!("{api_origin}/v1/devices");
    let mut response = match agent
        .get(&url)
        .header("Authorization", &format!("Bearer {key}"))
        .header("Accept", "application/json")
        .call()
    {
        Ok(resp) => resp,
        Err(err) => {
            return DoctorCheck {
                id: "cloud_api",
                label: "Lusor Cloud API",
                status: DoctorStatus::Warn,
                detail: format!("Could not reach Lusor Cloud at {api_origin} ({err})"),
                fix: Some(format!(
                    "Check network access to {api_origin} and re-run lusor doctor."
                )),
                meta: Some(json!({
                    "configured": true,
                    "authenticated": null,
                    "apiOrigin": api_origin,
                })),
            };
        }
    };

    let status = response.status().as_u16();
    if (200..300).contains(&status) {
        let device_count = response
            .body_mut()
            .read_json::<Value>()
            .ok()
            .as_ref()
            .and_then(count_cloud_devices);
        let count_text = device_count.map_or(String::new(), |n| {
            let plural = if n == 1 { "" } else { "s" };
            format!(" ({n} device{plural})")
        });
        return DoctorCheck {
            id: "cloud_api",
            label: "Lusor Cloud API",
            status: DoctorStatus::Ok,
            detail: format!("Authenticated with Lusor Cloud at {api_origin}{count_text}"),
            fix: None,
            meta: Some(json!({
                "configured": true,
                "authenticated": true,
                "apiOrigin": api_origin,
                "httpStatus": status,
                "deviceCount": device_count,
            })),
        };
    }

    if status == 401 || status == 403 {
        return DoctorCheck {
            id: "cloud_api",
            label: "Lusor Cloud API",
            status: DoctorStatus::Fail,
            detail: format!("Lusor Cloud rejected LUSOR_API_KEY (HTTP {status})"),
            fix: Some(
                "Verify or create a new LUSOR_API_KEY at https://app.lusor.ai under API keys."
                    .to_string(),
            ),
            meta: Some(json!({
                "configured": true,
                "authenticated": false,
                "apiOrigin": api_origin,
                "httpStatus": status,
            })),
        };
    }

    DoctorCheck {
        id: "cloud_api",
        label: "Lusor Cloud API",
        status: DoctorStatus::Warn,
        detail: format!("Lusor Cloud returned HTTP {status} at {api_origin}/v1/devices"),
        fix: Some(format!(
            "Check network access or service status for {api_origin} and re-run lusor doctor."
        )),
        meta: Some(json!({
            "configured": true,
            "authenticated": null,
            "apiOrigin": api_origin,
            "httpStatus": status,
        })),
    }
}

/// Runs all `lusor doctor` checks and builds the structured report.
///
/// # Errors
///
/// Returns [`CliError`] (exit 2) when explicit `--wda-url` or `--model` options are malformed.
pub fn run_doctor(options: &DoctorOptions) -> Result<DoctorReport, CliError> {
    let runtime = check_runtime();
    let model_key = check_model_key(options.model.as_deref())?;
    let adb = check_adb();
    let ios_wda = check_ios_wda(options.wda_url.as_deref())?;
    let ffmpeg = check_ffmpeg();
    let cloud_api = check_cloud_api(options.cloud);

    let has_local_phone = adb.status == DoctorStatus::Ok || ios_wda.status == DoctorStatus::Ok;
    let ready = DoctorReady {
        local: runtime.status == DoctorStatus::Ok
            && has_local_phone
            && model_key.status == DoctorStatus::Ok,
        cloud: runtime.status == DoctorStatus::Ok && cloud_api.status == DoctorStatus::Ok,
    };
    let ok = if options.cloud {
        ready.cloud
    } else {
        ready.local || ready.cloud
    };

    let summary = if options.cloud {
        if ready.cloud {
            "Ready for Lusor Cloud.".to_string()
        } else {
            format!("Not ready for Lusor Cloud: {}.", cloud_api.detail)
        }
    } else if ready.local && ready.cloud {
        "Ready for local phone control, Lusor Cloud.".to_string()
    } else if ready.local {
        "Ready for local phone control.".to_string()
    } else if ready.cloud {
        "Ready for Lusor Cloud.".to_string()
    } else {
        "Not ready: connect an Android or iPhone device and set a model key for local runs, or set LUSOR_API_KEY for --cloud."
            .to_string()
    };

    Ok(DoctorReport {
        ok,
        version: VERSION.to_string(),
        platform: std::env::consts::OS,
        ready,
        summary,
        checks: vec![runtime, adb, ios_wda, ffmpeg, model_key, cloud_api],
    })
}

fn parse_doctor_args(args: &[String]) -> Result<Option<DoctorOptions>, CliError> {
    let mut opts = DoctorOptions::default();
    let mut i = 0;
    while i < args.len() {
        let arg = args[i].as_str();
        if arg == "-h" || arg == "--help" {
            return Ok(None);
        }
        if arg == "--cloud" {
            opts.cloud = true;
            i += 1;
        } else if arg == "--wda-url" || arg.starts_with("--wda-url=") {
            take_unique_flag(args, &mut i, "--wda-url", &mut opts.wda_url)?;
        } else if arg == "--model" || arg.starts_with("--model=") {
            take_unique_flag(args, &mut i, "--model", &mut opts.model)?;
        } else if arg.starts_with('-') {
            return Err(CliError::bad_request(
                "unsupported_option",
                format!("{arg} is not an option of lusor doctor"),
            ));
        } else {
            return Err(CliError::bad_request(
                "bad_request",
                format!("doctor takes no positional arguments (got \"{arg}\")"),
            ));
        }
    }
    Ok(Some(opts))
}

/// Executes `lusor doctor`.
#[must_use]
pub fn run_command(args: &[String]) -> u8 {
    let options = match parse_doctor_args(args) {
        Ok(Some(opts)) => opts,
        Ok(None) => return print_stdout_text(DOCTOR_USAGE),
        Err(err) => return print_error_exit(&err),
    };

    match run_doctor(&options) {
        Ok(report) => {
            let code = if report.ok {
                EXIT_OK
            } else {
                EXIT_RUNTIME_ERROR
            };
            print_json_exit(&report, code)
        }
        Err(err) => print_error_exit(&err),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::EXIT_BAD_REQUEST;

    #[test]
    fn rejects_invalid_wda_url_and_model_format() {
        let bad_wda = run_doctor(&DoctorOptions {
            wda_url: Some("ftp://127.0.0.1:8100".to_string()),
            ..DoctorOptions::default()
        });
        assert!(bad_wda.is_err());
        assert_eq!(bad_wda.expect_err("err").exit_code, EXIT_BAD_REQUEST);

        let bad_model = run_doctor(&DoctorOptions {
            model: Some("deepseek-only".to_string()),
            ..DoctorOptions::default()
        });
        assert!(bad_model.is_err());
        assert_eq!(bad_model.expect_err("err").exit_code, EXIT_BAD_REQUEST);
    }

    #[test]
    fn builds_complete_report_structure() {
        let report = run_doctor(&DoctorOptions {
            wda_url: Some("http://127.0.0.1:1".to_string()),
            model: Some("deepseek/deepseek-flash".to_string()),
            cloud: false,
        })
        .expect("doctor report");

        assert_eq!(report.version, VERSION);
        let ids: Vec<&str> = report.checks.iter().map(|c| c.id).collect();
        assert_eq!(
            ids,
            vec![
                "runtime",
                "adb",
                "ios_wda",
                "ffmpeg",
                "model_key",
                "cloud_api"
            ]
        );
    }
}
