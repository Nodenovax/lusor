//! App-identifier grammar shared by Android package names and iOS bundle IDs.

/// Canonical reverse-DNS app-identifier regular expression source.
pub const APP_ID_RE: &str = r"^[A-Za-z][A-Za-z0-9_-]*(?:\.[A-Za-z][A-Za-z0-9_-]*)+$";

/// Maximum accepted length for an app identifier.
pub const APP_ID_MAX_LEN: usize = 255;

/// Returns `true` when `value` is a well-formed Android package name or iOS bundle ID.
///
/// Rules:
/// - Length is between `1` and [`APP_ID_MAX_LEN`] bytes.
/// - At least two dot-separated segments.
/// - Every segment starts with an ASCII letter `[A-Za-z]` and continues with `[A-Za-z0-9_-]`.
#[must_use]
pub fn is_valid_app_id(value: &str) -> bool {
    if value.is_empty() || value.len() > APP_ID_MAX_LEN {
        return false;
    }

    let mut segment_count = 0usize;
    for segment in value.split('.') {
        let bytes = segment.as_bytes();
        let Some(&first) = bytes.first() else {
            return false;
        };
        if !first.is_ascii_alphabetic() {
            return false;
        }
        if !bytes[1..]
            .iter()
            .all(|&b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
        {
            return false;
        }
        segment_count += 1;
    }

    segment_count >= 2
}
