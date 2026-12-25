//! `WebDriverAgent` HTTP client helpers for local iPhone control.
//!
//! Covers iPhones reachable over an isolated tunnel (`--wda-url`), USB `iproxy`,
//! or an iOS Simulator. Dispatches Lusor WDA runner routes (`/status`, `/state`,
//! `/gestures/tap`, `/gestures/longPress`, `/gestures/swipe`, `/inputs/type`,
//! `/inputs/set_value`, `/inputs/launch`, `/inputs/kill`, and `/inputs/key`).

use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use thiserror::Error;
use url::Url;

use crate::interact::{Frame, InteractElement};
use crate::uiautomator::ScreenSize;

const DEFAULT_TIMEOUT_MS: u64 = 20_000;

/// Errors returned by [`WdaClient`].
#[derive(Debug, Error)]
pub enum WdaError {
    /// The supplied WDA base URL is invalid or contains disallowed components.
    #[error("invalid wda url: {0}")]
    InvalidUrl(String),
    /// A caller-supplied argument is invalid or unsupported on iOS WDA.
    #[error("invalid wda input: {0}")]
    InvalidInput(String),
    /// Network or transport failure while reaching the WDA server.
    #[error("wda request failed: {0}")]
    Transport(String),
    /// WDA returned a non-2xx HTTP status.
    #[error("wda returned HTTP {status}: {detail}")]
    HttpStatus {
        /// HTTP status code returned by WDA.
        status: u16,
        /// Extracted error detail or response snippet.
        detail: String,
    },
    /// WDA returned a response body that could not be decoded as expected.
    #[error("invalid wda response: {0}")]
    InvalidResponse(String),
}

/// Parsed fields from a `GET /status` response.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WdaStatus {
    /// Whether the WDA runner reports `ready: true`.
    pub ready: bool,
    /// Active session identifier, if reported.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub session_id: Option<String>,
    /// Device model string (for example `iPhone`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    /// iOS version string (for example `18.1`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ios_version: Option<String>,
    /// Device UDID if reported.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub udid: Option<String>,
    /// Runner instance identifier if reported by a Lusor WDA runner.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub runner_instance_id: Option<String>,
    /// Screen bounds in points if reported.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub screen_bounds: Option<ScreenSize>,
    /// Raw JSON payload returned by `/status`.
    pub raw: Value,
}

/// Parsed fields from a Lusor WDA runner `POST /state` response.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WdaStateResponse {
    /// Accessibility tree text returned by `/state`.
    pub a11y_tree: String,
    /// Screen bounds in points if reported in `device_context.screen_bounds`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub screen_bounds: Option<ScreenSize>,
    /// Foreground bundle identifier if reported in `phone_state.packageName`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub app: Option<String>,
}

/// Formats a rectangle in the `{{x,y},{w,h}}` wire shape expected by Lusor WDA routes.
#[must_use]
pub fn format_rect(x: i32, y: i32, w: i32, h: i32) -> String {
    format!("{{{{{x},{y}}},{{{w},{h}}}}}")
}

/// Normalizes a key name to the exact wire string accepted by `POST /inputs/key`.
#[must_use]
pub fn normalize_wda_key(raw: &str) -> Option<&'static str> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "home" => Some("home"),
        "back" => Some("back"),
        "app_switcher" | "recent" | "recents" | "app_switch" => Some("app_switcher"),
        "enter" | "return" | "confirm" | "search" => Some("enter"),
        "backspace" | "delete" | "del" => Some("backspace"),
        "volume_up" | "volumeup" | "vol_up" => Some("volume_up"),
        "volume_down" | "volumedown" | "vol_down" => Some("volume_down"),
        "lock" | "power" => Some("lock"),
        _ => None,
    }
}

/// Validates and normalizes a `WebDriverAgent` `http://` or `https://` base URL.
///
/// # Errors
///
/// Returns [`WdaError::InvalidUrl`] when the URL uses another scheme or carries
/// embedded credentials, a query string, or a fragment.
pub fn normalize_wda_url(raw: &str) -> Result<String, WdaError> {
    let trimmed = raw.trim();
    let parsed = Url::parse(trimmed)
        .map_err(|err| WdaError::InvalidUrl(format!("'{raw}' is not a valid URL: {err}")))?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err(WdaError::InvalidUrl(
            "base URL must use http:// or https://".to_string(),
        ));
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err(WdaError::InvalidUrl(
            "base URL must not include credentials".to_string(),
        ));
    }
    if parsed.query().is_some() || parsed.fragment().is_some() {
        return Err(WdaError::InvalidUrl(
            "base URL must not include query parameters or fragments".to_string(),
        ));
    }
    let Some(host) = parsed.host_str() else {
        return Err(WdaError::InvalidUrl(
            "base URL is missing a host".to_string(),
        ));
    };
    let port_suffix = parsed.port().map_or(String::new(), |p| format!(":{p}"));
    let path = parsed.path().trim_end_matches('/');
    Ok(format!("{}://{host}{port_suffix}{path}", parsed.scheme()))
}

/// Synchronous HTTP client for Lusor iPhone `WebDriverAgent` runners.
#[derive(Debug, Clone)]
pub struct WdaClient {
    base_url: String,
    agent: ureq::Agent,
}

impl WdaClient {
    /// Creates a new [`WdaClient`] pointing at `base_url` with a 20-second timeout.
    ///
    /// # Errors
    ///
    /// Returns [`WdaError::InvalidUrl`] if `base_url` is not a valid HTTP(S) base URL.
    pub fn new(base_url: &str) -> Result<Self, WdaError> {
        Self::with_timeout(base_url, Duration::from_millis(DEFAULT_TIMEOUT_MS))
    }

    /// Creates a new [`WdaClient`] with an explicit per-request timeout.
    ///
    /// # Errors
    ///
    /// Returns [`WdaError::InvalidUrl`] if `base_url` is not a valid HTTP(S) base URL.
    pub fn with_timeout(base_url: &str, timeout: Duration) -> Result<Self, WdaError> {
        let normalized = normalize_wda_url(base_url)?;
        let config = ureq::Agent::config_builder()
            .http_status_as_error(false)
            .max_redirects(0)
            .max_redirects_will_error(false)
            .timeout_global(Some(timeout))
            .build();
        Ok(Self {
            base_url: normalized,
            agent: config.new_agent(),
        })
    }

    /// Returns the normalized base URL.
    #[must_use]
    pub fn base_url(&self) -> &str {
        &self.base_url
    }

    fn endpoint(&self, path: &str) -> String {
        format!("{}{path}", self.base_url)
    }

    fn get_json(&self, path: &str) -> Result<Value, WdaError> {
        let url = self.endpoint(path);
        let mut response = self
            .agent
            .get(&url)
            .call()
            .map_err(|err| WdaError::Transport(err.to_string()))?;
        decode_response(&mut response)
    }

    fn post_json(&self, path: &str, body: &Value) -> Result<Value, WdaError> {
        let url = self.endpoint(path);
        let mut response = self
            .agent
            .post(&url)
            .send_json(body)
            .map_err(|err| WdaError::Transport(err.to_string()))?;
        decode_response(&mut response)
    }

    /// Queries `GET /status` and extracts runner readiness and device metadata.
    ///
    /// # Errors
    ///
    /// Returns [`WdaError`] on network failure, non-2xx HTTP status, or non-JSON body.
    pub fn status(&self) -> Result<WdaStatus, WdaError> {
        let raw = self.get_json("/status")?;
        let value = raw.get("value").and_then(Value::as_object);
        let ios = value.and_then(|v| v.get("ios")).and_then(Value::as_object);
        let os = value.and_then(|v| v.get("os")).and_then(Value::as_object);

        let ready = value
            .and_then(|v| v.get("ready"))
            .and_then(Value::as_bool)
            .unwrap_or(false);
        let session_id = raw
            .get("sessionId")
            .and_then(Value::as_str)
            .or_else(|| {
                value
                    .and_then(|v| v.get("sessionId"))
                    .and_then(Value::as_str)
            })
            .filter(|s| !s.is_empty())
            .map(ToString::to_string);
        let model = ios
            .and_then(|o| o.get("model"))
            .and_then(Value::as_str)
            .or_else(|| value.and_then(|v| v.get("device")).and_then(Value::as_str))
            .filter(|s| !s.trim().is_empty())
            .map(|s| s.trim().to_string());
        let ios_version = os
            .and_then(|o| o.get("version"))
            .and_then(Value::as_str)
            .filter(|s| !s.trim().is_empty())
            .map(|s| s.trim().to_string());
        let udid = value
            .and_then(|v| v.get("udid"))
            .and_then(Value::as_str)
            .or_else(|| ios.and_then(|o| o.get("udid")).and_then(Value::as_str))
            .filter(|s| !s.trim().is_empty())
            .map(|s| s.trim().to_string());
        let runner_instance_id = ios
            .and_then(|o| o.get("runnerInstanceId"))
            .and_then(Value::as_str)
            .filter(|s| !s.trim().is_empty())
            .map(|s| s.trim().to_string());
        let screen_bounds = ios
            .and_then(|o| o.get("screen_bounds"))
            .and_then(parse_screen_bounds_json);

        Ok(WdaStatus {
            ready,
            session_id,
            model,
            ios_version,
            udid,
            runner_instance_id,
            screen_bounds,
            raw,
        })
    }

    /// Queries the Lusor WDA runner `POST /state` endpoint.
    ///
    /// # Errors
    ///
    /// Returns [`WdaError`] if the request fails or omits `a11y_tree`.
    pub fn state(&self) -> Result<WdaStateResponse, WdaError> {
        let resp = self.post_json("/state", &json!({}))?;
        let a11y_tree = resp
            .get("a11y_tree")
            .and_then(Value::as_str)
            .ok_or_else(|| {
                WdaError::InvalidResponse("POST /state response missing a11y_tree".to_string())
            })?
            .to_string();
        let screen_bounds = resp
            .get("device_context")
            .and_then(|c| c.get("screen_bounds"))
            .and_then(parse_screen_bounds_json);
        let app = resp
            .get("phone_state")
            .and_then(|p| p.get("packageName"))
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
            .map(ToString::to_string);
        Ok(WdaStateResponse {
            a11y_tree,
            screen_bounds,
            app,
        })
    }

    /// Sends a tap via `POST /gestures/tap`.
    ///
    /// # Errors
    ///
    /// Returns [`WdaError`] on transport or HTTP error.
    pub fn tap(&self, x: i32, y: i32) -> Result<Value, WdaError> {
        self.post_json(
            "/gestures/tap",
            &json!({
                "rect": format_rect(x, y, 0, 0),
                "count": 1,
                "long_press": false
            }),
        )
    }

    /// Sends a long press via `POST /gestures/longPress`.
    ///
    /// # Errors
    ///
    /// Returns [`WdaError`] on transport or HTTP error.
    pub fn long_press(&self, x: i32, y: i32, duration_ms: u32) -> Result<Value, WdaError> {
        self.post_json(
            "/gestures/longPress",
            &json!({
                "rect": format_rect(x, y, 0, 0),
                "duration_ms": duration_ms
            }),
        )
    }

    /// Sends a swipe via `POST /gestures/swipe`.
    ///
    /// # Errors
    ///
    /// Returns [`WdaError`] on transport or HTTP error.
    pub fn swipe(
        &self,
        start_x: i32,
        start_y: i32,
        end_x: i32,
        end_y: i32,
        duration_ms: u32,
    ) -> Result<Value, WdaError> {
        let dx = (i64::from(end_x) - i64::from(start_x)).abs();
        let dy = (i64::from(end_y) - i64::from(start_y)).abs();
        let direction = if dy > dx {
            if end_y < start_y {
                "up"
            } else {
                "down"
            }
        } else if end_x < start_x {
            "left"
        } else {
            "right"
        };
        self.post_json(
            "/gestures/swipe",
            &json!({
                "rect": format_rect(start_x, start_y, 0, 0),
                "direction": direction,
                "duration_ms": duration_ms,
                "end_x": end_x,
                "end_y": end_y
            }),
        )
    }

    /// Types text into the focused field via `POST /inputs/type`, honoring `clear`.
    ///
    /// # Errors
    ///
    /// Returns [`WdaError`] on transport or HTTP error.
    pub fn type_text(&self, text: &str, clear: bool) -> Result<Value, WdaError> {
        self.post_json(
            "/inputs/type",
            &json!({
                "rect": "",
                "text": text,
                "clear": clear
            }),
        )
    }

    /// Sets an iOS `PickerWheel` value directly via `POST /inputs/set_value`.
    ///
    /// # Errors
    ///
    /// Returns [`WdaError`] on transport or HTTP error.
    pub fn set_value(&self, rect: &str, value: &str) -> Result<Value, WdaError> {
        self.post_json(
            "/inputs/set_value",
            &json!({ "rect": rect, "value": value }),
        )
    }

    /// Launches an iOS app by bundle identifier via `POST /inputs/launch`.
    ///
    /// # Errors
    ///
    /// Returns [`WdaError`] on transport or HTTP error.
    pub fn launch_app(&self, bundle_id: &str) -> Result<Value, WdaError> {
        self.post_json("/inputs/launch", &json!({ "bundle_identifier": bundle_id }))
    }

    /// Terminates an iOS app by bundle identifier via `POST /inputs/kill`.
    ///
    /// # Errors
    ///
    /// Returns [`WdaError`] on transport or HTTP error.
    pub fn kill_app(&self, bundle_id: &str) -> Result<Value, WdaError> {
        self.post_json("/inputs/kill", &json!({ "bundle_identifier": bundle_id }))
    }

    /// Sends a named key or navigation gesture (`home`, `back`, `app_switcher`, `enter`,
    /// `backspace`, `volume_up`, `volume_down`, `lock`) via `POST /inputs/key`.
    ///
    /// # Errors
    ///
    /// Returns [`WdaError::InvalidInput`] if `key` is unsupported on iOS WDA, or
    /// [`WdaError::Transport`] / [`WdaError::HttpStatus`] on request failure.
    pub fn press_key(&self, key: &str) -> Result<Value, WdaError> {
        let normalized = normalize_wda_key(key).ok_or_else(|| {
            WdaError::InvalidInput(format!(
                "unsupported iOS key '{key}'; expected one of home, back, app_switcher, enter, backspace, volume_up, volume_down, lock"
            ))
        })?;
        self.post_json("/inputs/key", &json!({ "key": normalized }))
    }
}

fn decode_response(response: &mut ureq::http::Response<ureq::Body>) -> Result<Value, WdaError> {
    let status = response.status().as_u16();
    let body_text = response
        .body_mut()
        .read_to_string()
        .map_err(|err| WdaError::Transport(err.to_string()))?;
    let parsed: Option<Value> = serde_json::from_str(&body_text).ok();
    if (200..300).contains(&status) {
        return parsed.ok_or_else(|| {
            WdaError::InvalidResponse(format!(
                "expected JSON body, got: {}",
                body_text.chars().take(200).collect::<String>()
            ))
        });
    }
    let detail = parsed
        .as_ref()
        .and_then(|json| {
            json.get("error")
                .and_then(Value::as_str)
                .or_else(|| json.get("message").and_then(Value::as_str))
                .or_else(|| {
                    json.get("value")
                        .and_then(|v| v.get("message"))
                        .and_then(Value::as_str)
                })
        })
        .filter(|s| !s.is_empty())
        .map_or_else(
            || body_text.chars().take(200).collect::<String>(),
            ToString::to_string,
        );
    Err(WdaError::HttpStatus { status, detail })
}

fn parse_screen_bounds_json(value: &Value) -> Option<ScreenSize> {
    let obj = value.as_object()?;
    let w = obj.get("width")?.as_f64()?;
    let h = obj.get("height")?.as_f64()?;
    if !w.is_finite() || !h.is_finite() || w <= 0.0 || h <= 0.0 {
        return None;
    }
    #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
    Some(ScreenSize::new(w.round() as u32, h.round() as u32))
}

/// Parses Lusor WDA runner compressed `a11y_tree` text lines into [`InteractElement`] entries.
///
/// Follows the exact ordered field grammar emitted by `LusorCompressedTree.m`:
/// `Type, {{x, y}, {w, h}}[, identifier: '...'][, label: '...'][, placeholderValue: '...'][, value: ...][, Selected][, Disabled][, Keyboard Focused|, Focused]`.
#[must_use]
pub fn parse_wda_a11y_tree(tree: &str) -> Vec<InteractElement> {
    let mut out = Vec::new();
    for line in tree.lines() {
        let trimmed = line.trim();
        let Some((head, frame, tail)) = split_wda_tree_frame(trimmed) else {
            continue;
        };
        let cls = strip_leading_index(head)
            .split(',')
            .next()
            .unwrap_or("")
            .trim()
            .to_string();
        if cls.is_empty() || frame[2] <= 0 || frame[3] <= 0 {
            continue;
        }
        let parsed = parse_compressed_tree_tail(tail);
        let text = parsed.label.clone().or(parsed.title).or(parsed.placeholder);
        out.push(InteractElement {
            r#ref: None,
            frame,
            text,
            desc: parsed.label,
            id: parsed.identifier,
            class: cls,
            value: parsed.value,
            range: None,
            checked: None,
            selected: parsed.selected.then_some(true),
            disabled: parsed.disabled.then_some(true),
        });
    }
    out
}

fn strip_leading_index(head: &str) -> &str {
    let trimmed = head.trim_start();
    if let Some(after_open) = trimmed.strip_prefix('[') {
        if let Some((digits, rest)) = after_open.split_once(']') {
            if !digits.is_empty() && digits.bytes().all(|b| b.is_ascii_digit()) {
                return rest.trim_start();
            }
        }
    }
    trimmed
}

#[derive(Default)]
struct CompressedTreeTail {
    identifier: Option<String>,
    label: Option<String>,
    title: Option<String>,
    placeholder: Option<String>,
    value: Option<String>,
    selected: bool,
    disabled: bool,
}

fn strip_quoted_ordered_field<'a>(
    rest: &'a str,
    prefix: &str,
    next_delimiters: &[&str],
) -> (Option<String>, &'a str) {
    let Some(body) = rest.strip_prefix(prefix) else {
        return (None, rest);
    };
    let mut best_end: Option<usize> = None;
    for delim in next_delimiters {
        if let Some(pos) = body.find(delim) {
            best_end = Some(best_end.map_or(pos, |cur| cur.min(pos)));
        }
    }
    if let Some(end) = best_end {
        let val = &body[..end];
        let after = &body[end + 1..];
        return ((!val.is_empty()).then(|| val.to_string()), after);
    }
    if let Some(val) = body.strip_suffix('\'') {
        return ((!val.is_empty()).then(|| val.to_string()), "");
    }
    (None, rest)
}

fn parse_compressed_tree_tail(tail: &str) -> CompressedTreeTail {
    let mut rest = tail.trim_end();
    let mut out = CompressedTreeTail::default();

    if let Some(before) = rest.strip_suffix(", Keyboard Focused") {
        rest = before;
    } else if let Some(before) = rest.strip_suffix(", Focused") {
        rest = before;
    }
    if let Some(before) = rest.strip_suffix(", Disabled") {
        out.disabled = true;
        rest = before;
    }
    if let Some(before) = rest.strip_suffix(", Selected") {
        out.selected = true;
        rest = before;
    }

    let (identifier, next) = strip_quoted_ordered_field(
        rest,
        ", identifier: '",
        &[
            "', label: '",
            "', title: '",
            "', placeholderValue: '",
            "', value: ",
        ],
    );
    out.identifier = identifier;
    rest = next;

    let (label, next) = strip_quoted_ordered_field(
        rest,
        ", label: '",
        &["', title: '", "', placeholderValue: '", "', value: "],
    );
    out.label = label;
    rest = next;

    let (title, next) = strip_quoted_ordered_field(
        rest,
        ", title: '",
        &["', placeholderValue: '", "', value: "],
    );
    out.title = title;
    rest = next;

    let (placeholder, next) =
        strip_quoted_ordered_field(rest, ", placeholderValue: '", &["', value: "]);
    out.placeholder = placeholder;
    rest = next;

    if let Some(raw_value) = rest.strip_prefix(", value: ") {
        if !raw_value.is_empty() {
            out.value = Some(raw_value.to_string());
        }
    }

    out
}

fn split_wda_tree_frame(line: &str) -> Option<(&str, Frame, &str)> {
    let start = line.find("{{")?;
    let end_rel = line[start..].find("}}")?;
    let end = start + end_rel + 2;
    let frame_str = &line[start..end];
    let inner = frame_str.strip_prefix("{{")?.strip_suffix("}}")?;
    let (origin, size) = inner.split_once("},")?;
    let size = size.trim().strip_prefix('{')?;
    let (x_str, y_str) = origin.split_once(',')?;
    let (w_str, h_str) = size.split_once(',')?;
    #[allow(clippy::cast_possible_truncation)]
    let parse_pt = |raw: &str| raw.trim().parse::<f64>().ok().map(|v| v.round() as i32);
    let frame = [
        parse_pt(x_str)?,
        parse_pt(y_str)?,
        parse_pt(w_str)?,
        parse_pt(h_str)?,
    ];
    Some((&line[..start], frame, &line[end..]))
}

#[cfg(test)]
mod tests {
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::{Arc, Mutex};
    use std::thread;

    use super::*;

    #[derive(Debug, Clone)]
    struct RecordedRequest {
        method: String,
        path: String,
        body: String,
    }

    struct MockServer {
        url: String,
        requests: Arc<Mutex<Vec<RecordedRequest>>>,
        handle: Option<thread::JoinHandle<()>>,
    }

    impl MockServer {
        fn start(responses: Vec<(u16, String)>) -> Self {
            let listener = TcpListener::bind("127.0.0.1:0").expect("bind loopback");
            let addr = listener.local_addr().expect("local addr");
            let requests = Arc::new(Mutex::new(Vec::new()));
            let req_clone = Arc::clone(&requests);

            let handle = thread::spawn(move || {
                for (status, body) in responses {
                    let (mut stream, _) = listener.accept().expect("accept");
                    let req = read_http_request(&mut stream);
                    req_clone.lock().expect("lock").push(req);
                    let reason = if (200..300).contains(&status) {
                        "OK"
                    } else {
                        "Error"
                    };
                    let reply = format!(
                        "HTTP/1.1 {status} {reason}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                        body.len()
                    );
                    stream.write_all(reply.as_bytes()).expect("write response");
                }
            });

            Self {
                url: format!("http://{addr}"),
                requests,
                handle: Some(handle),
            }
        }

        fn finish(mut self) -> Vec<RecordedRequest> {
            if let Some(handle) = self.handle.take() {
                handle.join().expect("server thread");
            }
            self.requests.lock().expect("lock").clone()
        }
    }

    fn read_http_request(stream: &mut std::net::TcpStream) -> RecordedRequest {
        let mut buf = Vec::new();
        let mut chunk = [0u8; 4096];
        let mut header_end = None;
        let mut content_length = 0usize;

        loop {
            let n = stream.read(&mut chunk).expect("read request");
            if n == 0 {
                break;
            }
            buf.extend_from_slice(&chunk[..n]);
            if header_end.is_none() {
                if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
                    header_end = Some(pos + 4);
                    let headers_text = String::from_utf8_lossy(&buf[..pos]);
                    for line in headers_text.lines() {
                        if let Some((k, v)) = line.split_once(':') {
                            if k.eq_ignore_ascii_case("content-length") {
                                content_length = v.trim().parse().unwrap_or(0);
                            }
                        }
                    }
                }
            }
            if let Some(end) = header_end {
                if buf.len() >= end + content_length {
                    break;
                }
            }
        }

        let end = header_end.unwrap_or(buf.len());
        let header_str = String::from_utf8_lossy(&buf[..end]);
        let first_line = header_str.lines().next().unwrap_or("");
        let mut parts = first_line.split_whitespace();
        let method = parts.next().unwrap_or("").to_string();
        let path = parts.next().unwrap_or("").to_string();
        let body =
            String::from_utf8_lossy(&buf[end..buf.len().min(end + content_length)]).into_owned();
        RecordedRequest { method, path, body }
    }

    #[test]
    fn exercises_lusor_wda_status_state_and_gestures() {
        let server = MockServer::start(vec![
            (
                200,
                json!({
                    "sessionId": "sess-0",
                    "value": {
                        "ready": true,
                        "ios": {
                            "model": "iPhone 16 Pro",
                            "udid": "UDID-1234",
                            "runnerInstanceId": "runner-abc",
                            "screen_bounds": { "width": 393, "height": 852 }
                        },
                        "os": { "version": "18.2" }
                    }
                })
                .to_string(),
            ),
            (
                200,
                json!({
                    "a11y_tree": "Application, label: 'Settings'\n  Button, {{16.0, 120.0}, {361.0, 44.0}}, label: 'Don't Allow', value: 10, Selected",
                    "device_context": { "screen_bounds": { "width": 393, "height": 852 } },
                    "phone_state": { "packageName": "com.apple.Preferences" }
                })
                .to_string(),
            ),
            (200, json!({ "ok": true }).to_string()),
            (200, json!({ "ok": true }).to_string()),
            (200, json!({ "ok": true }).to_string()),
        ]);

        let client = WdaClient::new(&server.url).expect("create client");
        let status = client.status().expect("status");
        assert!(status.ready);
        assert_eq!(status.model.as_deref(), Some("iPhone 16 Pro"));
        assert_eq!(status.ios_version.as_deref(), Some("18.2"));
        assert_eq!(status.udid.as_deref(), Some("UDID-1234"));
        assert_eq!(status.runner_instance_id.as_deref(), Some("runner-abc"));
        assert_eq!(status.screen_bounds, Some(ScreenSize::new(393, 852)));

        let state = client.state().expect("state");
        assert_eq!(state.app.as_deref(), Some("com.apple.Preferences"));
        assert_eq!(state.screen_bounds, Some(ScreenSize::new(393, 852)));

        client.tap(100, 200).expect("tap");
        client.long_press(100, 200, 800).expect("long_press");
        client.swipe(200, 700, 200, 200, 300).expect("swipe");

        let recorded = server.finish();
        assert_eq!(recorded.len(), 5);
        assert_eq!(
            (recorded[0].method.as_str(), recorded[0].path.as_str()),
            ("GET", "/status")
        );
        assert_eq!(
            (recorded[1].method.as_str(), recorded[1].path.as_str()),
            ("POST", "/state")
        );
        assert_eq!(
            (recorded[2].method.as_str(), recorded[2].path.as_str()),
            ("POST", "/gestures/tap")
        );
        assert_eq!(
            serde_json::from_str::<Value>(&recorded[2].body).expect("json"),
            json!({ "rect": "{{100,200},{0,0}}", "count": 1, "long_press": false })
        );
        assert_eq!(
            (recorded[3].method.as_str(), recorded[3].path.as_str()),
            ("POST", "/gestures/longPress")
        );
        assert_eq!(
            serde_json::from_str::<Value>(&recorded[3].body).expect("json"),
            json!({ "rect": "{{100,200},{0,0}}", "duration_ms": 800 })
        );
        assert_eq!(
            (recorded[4].method.as_str(), recorded[4].path.as_str()),
            ("POST", "/gestures/swipe")
        );
        assert_eq!(
            serde_json::from_str::<Value>(&recorded[4].body).expect("json"),
            json!({ "rect": "{{200,700},{0,0}}", "direction": "up", "duration_ms": 300, "end_x": 200, "end_y": 200 })
        );
    }

    #[test]
    fn exercises_lusor_wda_inputs_and_keys() {
        let server = MockServer::start(vec![
            (200, json!({ "ok": true }).to_string()),
            (200, json!({ "ok": true }).to_string()),
            (200, json!({ "ok": true }).to_string()),
            (200, json!({ "ok": true }).to_string()),
            (200, json!({ "ok": true }).to_string()),
            (200, json!({ "ok": true }).to_string()),
            (200, json!({ "ok": true }).to_string()),
        ]);

        let client = WdaClient::new(&server.url).expect("create client");
        client.type_text("hi", true).expect("type");
        client
            .set_value(&format_rect(20, 300, 120, 180), "11")
            .expect("set_value");
        client.launch_app("com.apple.Preferences").expect("launch");
        client.kill_app("com.apple.Preferences").expect("kill");
        client.press_key("home").expect("home");
        client.press_key("back").expect("back");
        client.press_key("recent").expect("recent");

        let recorded = server.finish();
        assert_eq!(recorded.len(), 7);
        assert_eq!(
            (recorded[0].method.as_str(), recorded[0].path.as_str()),
            ("POST", "/inputs/type")
        );
        assert_eq!(
            serde_json::from_str::<Value>(&recorded[0].body).expect("json"),
            json!({ "rect": "", "text": "hi", "clear": true })
        );
        assert_eq!(
            (recorded[1].method.as_str(), recorded[1].path.as_str()),
            ("POST", "/inputs/set_value")
        );
        assert_eq!(
            serde_json::from_str::<Value>(&recorded[1].body).expect("json"),
            json!({ "rect": "{{20,300},{120,180}}", "value": "11" })
        );
        assert_eq!(
            (recorded[2].method.as_str(), recorded[2].path.as_str()),
            ("POST", "/inputs/launch")
        );
        assert_eq!(
            serde_json::from_str::<Value>(&recorded[2].body).expect("json"),
            json!({ "bundle_identifier": "com.apple.Preferences" })
        );
        assert_eq!(
            (recorded[3].method.as_str(), recorded[3].path.as_str()),
            ("POST", "/inputs/kill")
        );
        assert_eq!(
            serde_json::from_str::<Value>(&recorded[3].body).expect("json"),
            json!({ "bundle_identifier": "com.apple.Preferences" })
        );
        assert_eq!(
            (recorded[4].method.as_str(), recorded[4].path.as_str()),
            ("POST", "/inputs/key")
        );
        assert_eq!(
            serde_json::from_str::<Value>(&recorded[4].body).expect("json"),
            json!({ "key": "home" })
        );
        assert_eq!(
            (recorded[5].method.as_str(), recorded[5].path.as_str()),
            ("POST", "/inputs/key")
        );
        assert_eq!(
            serde_json::from_str::<Value>(&recorded[5].body).expect("json"),
            json!({ "key": "back" })
        );
        assert_eq!(
            (recorded[6].method.as_str(), recorded[6].path.as_str()),
            ("POST", "/inputs/key")
        );
        assert_eq!(
            serde_json::from_str::<Value>(&recorded[6].body).expect("json"),
            json!({ "key": "app_switcher" })
        );
    }

    #[test]
    fn preserves_state_errors_and_rejects_unsupported_ios_keys() {
        let server = MockServer::start(vec![(
            503,
            json!({ "error": "app_not_responding: foreground app did not answer" }).to_string(),
        )]);
        let client = WdaClient::new(&server.url).expect("create client");
        let err = client.state().expect_err("state must fail");
        assert!(matches!(err, WdaError::HttpStatus { status: 503, .. }));
        assert!(err.to_string().contains("app_not_responding"));
        let recorded = server.finish();
        assert_eq!(recorded.len(), 1);
        assert_eq!(recorded[0].path, "/state");

        let key_err = client.press_key("Tab").expect_err("Tab unsupported on iOS");
        assert!(matches!(key_err, WdaError::InvalidInput(_)));
    }

    #[test]
    fn parses_compressed_a11y_tree_with_bare_values_apostrophes_and_markers() {
        let tree = "\
Application, label: 'Settings'
  PickerWheel, {{20.0, 300.0}, {120.0, 180.0}}, label: 'Hour', value: 10
  Button, {{16.0, 120.0}, {361.0, 44.0}}, identifier: 'user's_btn', label: 'Don't Allow', placeholderValue: 'Can't be empty', value: It's 1,234, Selected, Disabled, Keyboard Focused
  [3] TextField, {{20.0, 200.0}, {350.0, 40.0}}, placeholderValue: 'Search', value: , Focused
";
        let els = parse_wda_a11y_tree(tree);
        assert_eq!(els.len(), 3);

        assert_eq!(els[0].class, "PickerWheel");
        assert_eq!(els[0].frame, [20, 300, 120, 180]);
        assert_eq!(els[0].text.as_deref(), Some("Hour"));
        assert_eq!(els[0].value.as_deref(), Some("10"));

        assert_eq!(els[1].class, "Button");
        assert_eq!(els[1].id.as_deref(), Some("user's_btn"));
        assert_eq!(els[1].text.as_deref(), Some("Don't Allow"));
        assert_eq!(els[1].desc.as_deref(), Some("Don't Allow"));
        assert_eq!(els[1].value.as_deref(), Some("It's 1,234"));
        assert_eq!(els[1].selected, Some(true));
        assert_eq!(els[1].disabled, Some(true));

        assert_eq!(els[2].class, "TextField");
        assert_eq!(els[2].text.as_deref(), Some("Search"));
        assert_eq!(els[2].value, None);
        assert_eq!(els[2].selected, None);
        assert_eq!(els[2].disabled, None);
    }

    #[test]
    fn rejects_invalid_wda_urls() {
        assert!(WdaClient::new("ftp://127.0.0.1:8100").is_err());
        assert!(WdaClient::new("http://user:pass@127.0.0.1:8100").is_err());
        assert!(WdaClient::new("http://127.0.0.1:8100?token=1").is_err());
        assert_eq!(
            normalize_wda_url("http://127.0.0.1:8100/").expect("valid"),
            "http://127.0.0.1:8100"
        );
        assert_eq!(
            normalize_wda_url("http://[::1]:8100").expect("valid ipv6"),
            "http://[::1]:8100"
        );
        assert_eq!(
            normalize_wda_url("http://[::1]:8100/").expect("valid ipv6 trailing slash"),
            "http://[::1]:8100"
        );
        assert_eq!(
            normalize_wda_url("https://[2001:db8::1]:8443/prefix/").expect("valid ipv6 path"),
            "https://[2001:db8::1]:8443/prefix"
        );
    }
}
