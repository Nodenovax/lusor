#![doc = include_str!("../README.md")]

pub mod adb;
pub mod interact;
pub mod uiautomator;
pub mod wda;

pub use adb::{
    adb_recovery_hint, adb_recovery_steps, android_keycode_for_name, android_keycode_for_press_key,
    classify_adb_connection, clipboard_unsupported_reason, encode_adb_text_args, parse_adb_devices,
    parse_wm_size, validate_activity_name, validate_package_name, validate_text, AdbClient,
    AdbConnection, AdbDevice, AdbDeviceState, AdbError, AndroidUiCapture, MAX_TEXT_CHARS,
};
pub use interact::{
    is_picker_wheel, match_elements, parse_snapshot_ref, FillDispatch, Frame, InteractBackend,
    InteractElement, InteractEngine, InteractError, ParsedSnapshotRef, Point, RawScreen,
    ResolvedTarget, Selector, SelectorKind, SnapshotScreen, StaleRefError, Target,
};
pub use uiautomator::{
    parse_bounds, parse_uiautomator_hierarchy, parse_uiautomator_xml, uiautomator_package,
    uiautomator_rotation, unescape_xml, ParsedHierarchy, ScreenSize,
};
pub use wda::{
    format_rect, normalize_wda_key, normalize_wda_url, parse_wda_a11y_tree, WdaClient, WdaError,
    WdaStateResponse, WdaStatus,
};
