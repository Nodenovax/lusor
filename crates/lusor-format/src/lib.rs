#![doc = include_str!("../README.md")]

pub mod app_id;
pub mod app_names;
pub mod filter;
pub mod format;
pub mod keys;
pub mod sanitize;
pub mod types;

pub use app_id::{is_valid_app_id, APP_ID_MAX_LEN, APP_ID_RE};
pub use app_names::{
    app_id_for, is_js_whitespace, trim_js_whitespace, AppIds, Platform, APP_NAMES,
};
pub use filter::{filter_by_type, is_actionable, is_editable, is_interactive, EDITABLE_CLASS};
pub use format::{format_elements, js_round_midpoint, STATE_MARKERS_SOURCE};
pub use keys::{ParsePressKeyError, PressKey, PRESS_KEYS};
pub use sanitize::sanitize_for_prompt;
pub use types::{
    Bounds, DeviceClock, FormatOptions, FormatResult, InteractiveElement, NodeFlags, NodeRange,
    NodeRow, OnlyFilter, ScrollAxis, StructuredNode, Verbosity,
};
