//! Integration tests verifying byte-identical parity between `lusor-format` and `@lusor/format`.

use lusor_format::{
    app_id_for, filter_by_type, format_elements, is_actionable, is_editable, is_interactive,
    is_valid_app_id, sanitize_for_prompt, FormatOptions, FormatResult, OnlyFilter, Platform,
    StructuredNode, APP_ID_MAX_LEN, APP_NAMES, PRESS_KEYS, STATE_MARKERS_SOURCE,
};
use serde::Deserialize;

const GOLDEN_JSON: &str = include_str!("fixtures/golden_parity.json");

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "snake_case")]
enum GoldenCase {
    Format {
        name: String,
        nodes: Vec<StructuredNode>,
        #[serde(default)]
        opts: FormatOptions,
        expected: FormatResult,
    },
    Filter {
        name: String,
        nodes: Vec<StructuredNode>,
        only: OnlyFilter,
        expected: Vec<StructuredNode>,
    },
    Predicates {
        name: String,
        node: Box<StructuredNode>,
        expected: ExpectedPredicates,
    },
    Sanitize {
        name: String,
        input: String,
        expected: String,
    },
    IsValidAppId {
        name: String,
        value: String,
        expected: bool,
    },
    AppIdFor {
        name: String,
        host: String,
        platform: Platform,
        expected: Option<String>,
    },
    Constants {
        name: String,
        expected: ExpectedConstants,
    },
}

#[derive(Debug, PartialEq, Eq, Deserialize)]
struct ExpectedPredicates {
    is_interactive: bool,
    is_actionable: bool,
    is_editable: bool,
}

#[derive(Debug, PartialEq, Eq, Deserialize)]
struct ExpectedConstants {
    state_markers_source: String,
    app_id_max_len: usize,
    press_keys: Vec<String>,
    app_names: Vec<(String, String, String)>,
}

#[test]
fn golden_parity_matches_typescript_byte_for_byte() {
    let cases: Vec<GoldenCase> =
        serde_json::from_str(GOLDEN_JSON).expect("valid golden_parity.json");
    assert!(
        cases.len() >= 250,
        "expected comprehensive golden suite, got {}",
        cases.len()
    );

    for case in cases {
        match case {
            GoldenCase::Format {
                name,
                nodes,
                opts,
                expected,
            } => {
                let actual = format_elements(&nodes, &opts);
                assert_eq!(
                    actual.elements, expected.elements,
                    "elements diff in {name}"
                );
                assert_eq!(
                    actual.element_count, expected.element_count,
                    "element_count diff in {name}"
                );
                assert_eq!(
                    actual.interactive, expected.interactive,
                    "interactive diff in {name}"
                );
            }
            GoldenCase::Filter {
                name,
                nodes,
                only,
                expected,
            } => {
                let actual = filter_by_type(&nodes, only);
                assert_eq!(actual, expected, "filter_by_type diff in {name}");
            }
            GoldenCase::Predicates {
                name,
                node,
                expected,
            } => {
                let actual = ExpectedPredicates {
                    is_interactive: is_interactive(&node),
                    is_actionable: is_actionable(&node),
                    is_editable: is_editable(&node),
                };
                assert_eq!(actual, expected, "predicates diff in {name}");
            }
            GoldenCase::Sanitize {
                name,
                input,
                expected,
            } => {
                let actual = sanitize_for_prompt(&input);
                assert_eq!(actual, expected, "sanitize_for_prompt diff in {name}");
            }
            GoldenCase::IsValidAppId {
                name,
                value,
                expected,
            } => {
                let actual = is_valid_app_id(&value);
                assert_eq!(actual, expected, "is_valid_app_id diff in {name}");
            }
            GoldenCase::AppIdFor {
                name,
                host,
                platform,
                expected,
            } => {
                let actual = app_id_for(&host, platform).map(str::to_owned);
                assert_eq!(actual, expected, "app_id_for diff in {name}");
            }
            GoldenCase::Constants { name, expected } => {
                assert_eq!(
                    STATE_MARKERS_SOURCE, expected.state_markers_source,
                    "{name}"
                );
                assert_eq!(APP_ID_MAX_LEN, expected.app_id_max_len, "{name}");
                let actual_keys: Vec<String> =
                    PRESS_KEYS.iter().map(|k| k.as_str().to_owned()).collect();
                assert_eq!(actual_keys, expected.press_keys, "{name}");
                let actual_apps: Vec<(String, String, String)> = APP_NAMES
                    .iter()
                    .map(|(k, ids)| ((*k).to_owned(), ids.android.to_owned(), ids.ios.to_owned()))
                    .collect();
                assert_eq!(actual_apps, expected.app_names, "{name}");
            }
        }
    }
}
