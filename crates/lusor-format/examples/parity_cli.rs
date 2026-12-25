//! JSON stdin/stdout CLI for cross-language parity verification against `@lusor/format`.

use std::io::{self, Read as _, Write as _};

use lusor_format::{
    app_id_for, filter_by_type, format_elements, is_actionable, is_editable, is_interactive,
    is_valid_app_id, sanitize_for_prompt, FormatOptions, FormatResult, OnlyFilter, Platform,
    StructuredNode, APP_ID_MAX_LEN, APP_NAMES, PRESS_KEYS, STATE_MARKERS_SOURCE,
};
use serde::{Deserialize, Serialize};

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "snake_case")]
enum Request {
    Format {
        nodes: Vec<StructuredNode>,
        #[serde(default)]
        opts: FormatOptions,
    },
    Filter {
        nodes: Vec<StructuredNode>,
        only: OnlyFilter,
    },
    Predicates {
        node: Box<StructuredNode>,
    },
    Sanitize {
        input: String,
    },
    IsValidAppId {
        value: String,
    },
    AppIdFor {
        host: String,
        platform: Platform,
    },
    Constants,
}

#[derive(Serialize)]
#[serde(untagged)]
enum Response {
    Format(FormatResult),
    Filter(Vec<StructuredNode>),
    Predicates {
        is_interactive: bool,
        is_actionable: bool,
        is_editable: bool,
    },
    Sanitize(String),
    Bool(bool),
    OptionalString(Option<String>),
    Constants {
        state_markers_source: &'static str,
        app_id_max_len: usize,
        press_keys: &'static [&'static str],
        app_names: Vec<(&'static str, &'static str, &'static str)>,
    },
}

fn handle(req: Request) -> Response {
    match req {
        Request::Format { nodes, opts } => Response::Format(format_elements(&nodes, &opts)),
        Request::Filter { nodes, only } => Response::Filter(filter_by_type(&nodes, only)),
        Request::Predicates { node } => Response::Predicates {
            is_interactive: is_interactive(&node),
            is_actionable: is_actionable(&node),
            is_editable: is_editable(&node),
        },
        Request::Sanitize { input } => Response::Sanitize(sanitize_for_prompt(&input)),
        Request::IsValidAppId { value } => Response::Bool(is_valid_app_id(&value)),
        Request::AppIdFor { host, platform } => {
            Response::OptionalString(app_id_for(&host, platform).map(str::to_owned))
        }
        Request::Constants => {
            const KEY_NAMES: [&str; 9] = [
                PRESS_KEYS[0].as_str(),
                PRESS_KEYS[1].as_str(),
                PRESS_KEYS[2].as_str(),
                PRESS_KEYS[3].as_str(),
                PRESS_KEYS[4].as_str(),
                PRESS_KEYS[5].as_str(),
                PRESS_KEYS[6].as_str(),
                PRESS_KEYS[7].as_str(),
                PRESS_KEYS[8].as_str(),
            ];
            let app_names = APP_NAMES
                .iter()
                .map(|(k, ids)| (*k, ids.android, ids.ios))
                .collect();
            Response::Constants {
                state_markers_source: STATE_MARKERS_SOURCE,
                app_id_max_len: APP_ID_MAX_LEN,
                press_keys: &KEY_NAMES,
                app_names,
            }
        }
    }
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut input = String::new();
    io::stdin().read_to_string(&mut input)?;
    let requests: Vec<Request> = serde_json::from_str(&input)?;
    let responses: Vec<Response> = requests.into_iter().map(handle).collect();
    let out = serde_json::to_string(&responses)?;
    let mut stdout = io::stdout().lock();
    stdout.write_all(out.as_bytes())?;
    stdout.write_all(b"\n")?;
    Ok(())
}
