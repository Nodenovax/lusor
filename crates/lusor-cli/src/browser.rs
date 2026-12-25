//! `lusor browser` command: forwards Android Chrome `DevTools` Protocol over `adb`.

use std::time::Duration;

use lusor_drivers::adb::{AdbClient, AdbError};
use serde::Serialize;
use serde_json::Value;
use url::Url;

use crate::{
    print_error_exit, print_json_exit, print_stdout_text, take_flag_value, take_unique_flag,
    CliError, EXIT_OK,
};

const CDP_PROBE_TIMEOUT: Duration = Duration::from_secs(5);

const BROWSER_USAGE: &str = "\
lusor browser: forward Android Chrome DevTools socket over adb and print its CDP endpoint.

Usage:
  lusor browser [--device <serial>] [--port <n>]

Options:
  --device <serial>  Target Android device serial
  --port <n>         Local TCP port (1-65535); defaults to an ephemeral port
  -h, --help         Show this help text
";

/// JSON result printed by `lusor browser`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowserEndpoint {
    /// Mode (`"local"`).
    pub mode: &'static str,
    /// Android `adb` serial.
    pub device: String,
    /// Local HTTP `DevTools` endpoint (`http://127.0.0.1:<port>`).
    pub endpoint_url: String,
    /// Rewritten WebSocket debugger URL (`ws://127.0.0.1:<port>/...`).
    pub ws_url: String,
    /// Local forwarded TCP port.
    pub port: u16,
}

/// Probes `http://127.0.0.1:<port>/json/version` and rewrites `webSocketDebuggerUrl`
/// onto `ws://127.0.0.1:<port>`.
///
/// # Errors
///
/// Returns [`CliError`] if Chrome's `DevTools` socket redirects, fails to respond, or
/// omits a valid `webSocketDebuggerUrl`.
pub fn probe_chrome_devtools(port: u16) -> Result<String, CliError> {
    let agent = ureq::Agent::config_builder()
        .http_status_as_error(false)
        .max_redirects(0)
        .max_redirects_will_error(false)
        .timeout_global(Some(CDP_PROBE_TIMEOUT))
        .build()
        .new_agent();

    let url = format!("http://127.0.0.1:{port}/json/version");
    let mut response = agent.get(&url).call().map_err(|err| {
        CliError::runtime(
            "browser",
            format!("Chrome DevTools socket did not answer on 127.0.0.1:{port}; open Chrome on the phone and try again ({err})"),
        )
    })?;

    let status = response.status().as_u16();
    if (300..400).contains(&status) {
        return Err(CliError::runtime(
            "browser",
            format!("DevTools endpoint on 127.0.0.1:{port} answered a redirect (HTTP {status}), which is not followed"),
        ));
    }
    if !(200..300).contains(&status) {
        return Err(CliError::runtime(
            "browser",
            format!("DevTools endpoint returned HTTP {status}"),
        ));
    }

    let body: Value = response.body_mut().read_json().map_err(|err| {
        CliError::runtime(
            "browser",
            format!("Chrome answered with invalid JSON: {err}"),
        )
    })?;
    let raw_ws = body
        .get("webSocketDebuggerUrl")
        .and_then(Value::as_str)
        .ok_or_else(|| {
            CliError::runtime(
                "browser",
                "Chrome answered without a DevTools WebSocket URL",
            )
        })?;
    let mut ws = Url::parse(raw_ws).map_err(|err| {
        CliError::runtime(
            "browser",
            format!("invalid webSocketDebuggerUrl '{raw_ws}': {err}"),
        )
    })?;
    if !matches!(ws.scheme(), "ws" | "wss") {
        return Err(CliError::runtime(
            "browser",
            format!("unexpected DevTools WebSocket scheme '{}'", ws.scheme()),
        ));
    }
    let _ = ws.set_scheme("ws");
    let _ = ws.set_host(Some("127.0.0.1"));
    let _ = ws.set_port(Some(port));
    Ok(ws.to_string())
}

fn choose_android_serial(explicit: Option<&str>) -> Result<String, CliError> {
    let devices = AdbClient::global()
        .list_devices()
        .map_err(|err| match err {
            AdbError::NotFound => {
                CliError::bad_request("device_route_unavailable", "adb not found on PATH")
            }
            other => CliError::bad_request("device_route_unavailable", other.to_string()),
        })?;

    if let Some(serial) = explicit {
        let Some(found) = devices.iter().find(|d| d.serial == serial) else {
            return Err(CliError::bad_request(
                "device_route_unavailable",
                format!("no device {serial} is attached over adb; lusor devices lists them"),
            ));
        };
        if !found.state.is_authorized() {
            return Err(CliError::bad_request(
                "device_route_unavailable",
                format!(
                    "device {serial} is {}; allow debugging on it and try again",
                    found.state.as_str()
                ),
            ));
        }
        return Ok(serial.to_string());
    }

    let ready: Vec<&str> = devices
        .iter()
        .filter(|d| d.state.is_authorized())
        .map(|d| d.serial.as_str())
        .collect();
    match ready.len() {
        0 => Err(CliError::bad_request(
            "device_route_unavailable",
            "no authorized Android device is attached over adb; connect one over Wi-Fi, USB, or an Android Emulator",
        )),
        1 => Ok(ready[0].to_string()),
        n => Err(CliError::bad_request(
            "device_required",
            format!(
                "{n} Android devices are attached ({}); pass --device <serial>",
                ready.join(", ")
            ),
        )),
    }
}

#[derive(Debug, Default)]
struct BrowserOptions {
    device: Option<String>,
    port: Option<u16>,
}

fn parse_browser_args(args: &[String]) -> Result<Option<BrowserOptions>, CliError> {
    let mut opts = BrowserOptions::default();
    let mut idx = 0usize;
    while idx < args.len() {
        let arg = args[idx].as_str();
        if arg == "-h" || arg == "--help" {
            return Ok(None);
        }
        if arg == "--device" || arg.starts_with("--device=") {
            take_unique_flag(args, &mut idx, "--device", &mut opts.device)?;
            continue;
        }
        if arg == "--port" || arg.starts_with("--port=") {
            if opts.port.is_some() {
                return Err(CliError::bad_request(
                    "bad_request",
                    "--port is given more than once",
                ));
            }
            let val = take_flag_value(args, &mut idx, "--port")?;
            let parsed = val
                .trim()
                .parse::<u16>()
                .ok()
                .filter(|&p| p > 0)
                .ok_or_else(|| {
                    CliError::bad_request(
                        "bad_request",
                        "--port must be an integer from 1 to 65535",
                    )
                })?;
            opts.port = Some(parsed);
            continue;
        }
        if arg.starts_with('-') {
            return Err(CliError::bad_request(
                "unsupported_option",
                format!("{arg} is not an option of lusor browser"),
            ));
        }
        return Err(CliError::bad_request(
            "bad_request",
            format!("browser takes no positional arguments (got \"{arg}\")"),
        ));
    }
    Ok(Some(opts))
}

/// Executes `lusor browser`.
#[must_use]
pub fn run_command(args: &[String]) -> u8 {
    let opts = match parse_browser_args(args) {
        Ok(Some(parsed)) => parsed,
        Ok(None) => return print_stdout_text(BROWSER_USAGE),
        Err(err) => return print_error_exit(&err),
    };

    let serial = match choose_android_serial(opts.device.as_deref()) {
        Ok(s) => s,
        Err(err) => return print_error_exit(&err),
    };

    let client = AdbClient::new(serial.clone());
    let port = match client.forward_chrome_cdp(opts.port) {
        Ok(p) => p,
        Err(err) => return print_error_exit(&CliError::runtime("browser", err.to_string())),
    };

    match probe_chrome_devtools(port) {
        Ok(ws_url) => print_json_exit(
            &BrowserEndpoint {
                mode: "local",
                device: serial,
                endpoint_url: format!("http://127.0.0.1:{port}"),
                ws_url,
                port,
            },
            EXIT_OK,
        ),
        Err(err) => {
            let _ = client.forward_remove(&format!("tcp:{port}"));
            print_error_exit(&err)
        }
    }
}

#[cfg(test)]
mod tests {
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::thread;

    use super::*;
    use crate::EXIT_BAD_REQUEST;

    #[test]
    fn probes_devtools_and_rewrites_ws_url() {
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind");
        let port = listener.local_addr().expect("addr").port();
        let body = r#"{"Browser":"Chrome/130","webSocketDebuggerUrl":"ws://localhost:9222/devtools/browser/abc"}"#;
        let server = thread::spawn(move || {
            let (mut stream, _) = listener.accept().expect("accept");
            let mut req = [0u8; 512];
            let _ = stream.read(&mut req);
            let reply = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            );
            stream.write_all(reply.as_bytes()).expect("write");
        });

        let ws = probe_chrome_devtools(port).expect("probe");
        server.join().expect("join");
        assert_eq!(ws, format!("ws://127.0.0.1:{port}/devtools/browser/abc"));
    }

    #[test]
    fn rejects_invalid_port_flag() {
        let err = parse_browser_args(&["--port".to_string(), "0".to_string()])
            .expect_err("port 0 invalid");
        assert_eq!(err.exit_code, EXIT_BAD_REQUEST);
    }
}
