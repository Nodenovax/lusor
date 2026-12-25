//! Presentation-layer node filters matching `@lusor/format`.

use crate::types::{OnlyFilter, StructuredNode};

/// Regular-expression source for editable widget class names (case-insensitive).
pub const EDITABLE_CLASS: &str =
    r"EditText|TextField|SearchField|SecureTextField|AutoCompleteTextView|TextInput|\beditable\b";

const EDITABLE_SUBSTRINGS: [&str; 6] = [
    "EditText",
    "TextField",
    "SearchField",
    "SecureTextField",
    "AutoCompleteTextView",
    "TextInput",
];

fn contains_ascii_case_insensitive(haystack: &str, needle: &str) -> bool {
    let h = haystack.as_bytes();
    let n = needle.as_bytes();
    if n.is_empty() {
        return true;
    }
    if h.len() < n.len() {
        return false;
    }
    h.windows(n.len()).any(|w| w.eq_ignore_ascii_case(n))
}

#[inline]
const fn is_js_word_byte(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}

fn contains_word_editable(haystack: &str) -> bool {
    const NEEDLE: &[u8] = b"editable";
    let h = haystack.as_bytes();
    if h.len() < NEEDLE.len() {
        return false;
    }
    for i in 0..=h.len() - NEEDLE.len() {
        if h[i..i + NEEDLE.len()].eq_ignore_ascii_case(NEEDLE) {
            let before_ok = i == 0 || !is_js_word_byte(h[i - 1]);
            let after_idx = i + NEEDLE.len();
            let after_ok = after_idx == h.len() || !is_js_word_byte(h[after_idx]);
            if before_ok && after_ok {
                return true;
            }
        }
    }
    false
}

/// Returns `true` when the node can be acted on (tapped, focused, checked, scrolled), enabled or not.
#[must_use]
#[inline]
pub const fn is_actionable(node: &StructuredNode) -> bool {
    let f = &node.flags;
    f.clickable || f.long_clickable || f.scrollable || f.focusable || f.checkable
}

/// Returns `true` when the node should receive a `[N]` interactive index.
#[must_use]
#[inline]
pub const fn is_interactive(node: &StructuredNode) -> bool {
    node.flags.enabled && is_actionable(node)
}

/// Returns `true` when `node.class_name` matches [`EDITABLE_CLASS`].
#[must_use]
pub fn is_editable(node: &StructuredNode) -> bool {
    EDITABLE_SUBSTRINGS
        .iter()
        .any(|needle| contains_ascii_case_insensitive(&node.class_name, needle))
        || contains_word_editable(&node.class_name)
}

#[inline]
pub(crate) fn matches_only(node: &StructuredNode, only: OnlyFilter) -> bool {
    match only {
        OnlyFilter::All => true,
        OnlyFilter::Clickable => is_interactive(node),
        OnlyFilter::Focused => node.flags.focused,
        OnlyFilter::Editable => is_editable(node),
    }
}

/// Filters a node slice by `only`, preserving relative order.
#[must_use]
pub fn filter_by_type(nodes: &[StructuredNode], only: OnlyFilter) -> Vec<StructuredNode> {
    nodes
        .iter()
        .filter(|node| matches_only(node, only))
        .cloned()
        .collect()
}
