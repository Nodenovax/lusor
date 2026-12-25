//! Wire types for the Lusor UI formatter.
//!
//! [`StructuredNode`] is the JSON shape of one node in a phone's
//! accessibility-tree snapshot, matching `@lusor/format` field for field.
//! Optional fields are additive: `None` means "not reported" (unknown),
//! never `false`, zero, or empty.

use serde::{Deserialize, Serialize};

/// Axis-aligned rectangle in device pixels.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
pub struct Bounds {
    /// Left edge in pixels.
    pub left: i32,
    /// Top edge in pixels.
    pub top: i32,
    /// Right edge in pixels.
    pub right: i32,
    /// Bottom edge in pixels.
    pub bottom: i32,
}

/// Boolean flags from `AccessibilityNodeInfo`.
#[allow(clippy::struct_excessive_bools)]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
pub struct NodeFlags {
    /// Whether the node accepts click actions.
    pub clickable: bool,
    /// Whether the node can receive input focus.
    pub focusable: bool,
    /// Whether the node supports checked/unchecked state.
    pub checkable: bool,
    /// Whether the node is scrollable.
    pub scrollable: bool,
    /// Whether the node accepts long-click actions.
    pub long_clickable: bool,
    /// Whether the node currently holds focus.
    pub focused: bool,
    /// Whether the node is enabled.
    pub enabled: bool,
    /// On/off state of a checkable node (switch, checkbox, chip).
    /// `None` means "not reported", never `false`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub checked: Option<bool>,
    /// Active tab or chip state. `None` means "not reported", never `false`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub selected: Option<bool>,
    /// Whether the node is a password field. `None` means "not reported", never `false`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub password: Option<bool>,
}

/// Current, minimum, and maximum value of a slider, progress bar, or rating bar.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct NodeRange {
    /// Current numeric value.
    pub current: f64,
    /// Minimum numeric value.
    pub min: f64,
    /// Maximum numeric value.
    pub max: f64,
}

/// Row membership metadata for web and native lists.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct NodeRow {
    /// Zero-based row index inside the list.
    pub index: i32,
    /// Total rows reported by the list (`0` when unknown).
    pub count: i32,
    /// `stable_id` of the enclosing list container.
    pub list: String,
}

/// Scroll axis of an on-screen scrollable container.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ScrollAxis {
    /// Scrolls horizontally.
    Horizontal,
    /// Scrolls vertically.
    Vertical,
}

#[allow(clippy::cast_possible_truncation, clippy::trivially_copy_pass_by_ref)]
fn serialize_js_number<S>(value: &f64, serializer: S) -> Result<S::Ok, S::Error>
where
    S: serde::Serializer,
{
    let normalized = if *value == 0.0 { 0.0 } else { *value };
    if normalized.is_finite()
        && normalized.fract() == 0.0
        && (-9_007_199_254_740_992.0..=9_007_199_254_740_992.0).contains(&normalized)
    {
        serializer.serialize_i64(normalized as i64)
    } else {
        serializer.serialize_f64(normalized)
    }
}

/// One node from an accessibility-tree walk in depth-first pre-order.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct StructuredNode {
    /// Deterministic device-side ID for this dump, e.g. `"node_001"`.
    pub stable_id: String,
    /// Fully-qualified class name, e.g. `"android.widget.EditText"`.
    pub class_name: String,
    /// Resource ID if available, e.g. `"com.app:id/search"`.
    #[serde(default)]
    pub resource_id: Option<String>,
    /// Node text content.
    #[serde(default)]
    pub text: Option<String>,
    /// Accessibility content description.
    #[serde(default)]
    pub content_desc: Option<String>,
    /// Element bounds in device pixels.
    pub bounds: Bounds,
    /// Depth in the UI hierarchy tree (`0` = root).
    pub depth: usize,
    /// Fraction of the node visible on screen, `0..=100`.
    #[serde(serialize_with = "serialize_js_number")]
    pub visibility_pct: f64,
    /// Accessibility flags.
    pub flags: NodeFlags,
    /// Current, min, and max value of a slider, progress bar, or rating bar.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub range: Option<NodeRange>,
    /// `Some(true)` on off-screen web rows kept with their unclipped rectangle.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub offscreen: Option<bool>,
    /// List row membership metadata when reported.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub row: Option<NodeRow>,
    /// Whether a scrollable node can still scroll forward.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub can_scroll_forward: Option<bool>,
    /// Whether a scrollable node can still scroll backward.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub can_scroll_backward: Option<bool>,
    /// Primary scroll axis when reported.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scroll_axis: Option<ScrollAxis>,
    /// Paint position among siblings (`1` = painted first, underneath).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub drawing_order: Option<u32>,
    /// Last scroll-event item count when reported unambiguously.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub item_count: Option<u32>,
    /// First visible item index paired with `item_count`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub from_index: Option<u32>,
    /// Last visible item index paired with `item_count`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub to_index: Option<u32>,
    /// `Some(true)` when the node represents an on-screen keyboard window.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub input_method: Option<bool>,
}

/// The device's own wall clock as reported by `device_clock`.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct DeviceClock {
    /// Device wall clock in milliseconds since the Unix epoch.
    pub epoch_ms: i64,
    /// Local time formatted as ISO-8601 with offset, e.g. `"2023-10-15T14:03:22-04:00"`.
    pub local: String,
    /// IANA time zone identifier, e.g. `"America/New_York"`.
    pub tz: String,
    /// Active UTC offset in minutes, daylight saving included, e.g. `-240`.
    pub utc_offset_minutes: i32,
    /// `Some(true)` when the time is approximate rather than read directly from the device.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub approximate: Option<bool>,
}

/// Presentation tier for [`crate::format_elements`].
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Verbosity {
    /// Flat list of interactive nodes with `@cx,cy` center points.
    Compact,
    /// Indented tree, one line per node, ending in `[L,T][R,B]` bounds.
    #[default]
    Default,
    /// Indented tree with full class name, depth, visibility, and every flag.
    Full,
}

/// Subset filter applied before `[N]` indices are assigned.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum OnlyFilter {
    /// Keep every node.
    #[default]
    All,
    /// Keep interactive nodes (`is_interactive`).
    Clickable,
    /// Keep nodes with `flags.focused == true`.
    Focused,
    /// Keep nodes whose class name matches `EDITABLE_CLASS`.
    Editable,
}

/// Options controlling [`crate::format_elements`].
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
pub struct FormatOptions {
    /// Output verbosity tier. Defaults to [`Verbosity::Default`].
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub verbosity: Option<Verbosity>,
    /// Pre-numbering node filter. Defaults to [`OnlyFilter::All`].
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub only: Option<OnlyFilter>,
}

impl FormatOptions {
    /// Creates default formatting options (`Verbosity::Default`, `OnlyFilter::All`).
    #[must_use]
    pub const fn new() -> Self {
        Self {
            verbosity: None,
            only: None,
        }
    }

    /// Sets the verbosity tier.
    #[must_use]
    pub const fn with_verbosity(mut self, verbosity: Verbosity) -> Self {
        self.verbosity = Some(verbosity);
        self
    }

    /// Sets the `only` node filter.
    #[must_use]
    pub const fn with_only(mut self, only: OnlyFilter) -> Self {
        self.only = Some(only);
        self
    }

    /// Returns the effective verbosity tier.
    #[must_use]
    pub const fn resolved_verbosity(&self) -> Verbosity {
        match self.verbosity {
            Some(v) => v,
            None => Verbosity::Default,
        }
    }

    /// Returns the effective `only` filter.
    #[must_use]
    pub const fn resolved_only(&self) -> OnlyFilter {
        match self.only {
            Some(o) => o,
            None => OnlyFilter::All,
        }
    }
}

/// Entry in [`FormatResult::interactive`] mapping a 1-based `[N]` index to its node bounds and ID.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct InteractiveElement {
    /// 1-based index matching the `[N]` prefix in the formatted output.
    pub index: usize,
    /// Element bounds in device pixels.
    pub bounds: Bounds,
    /// Stable ID from the source node.
    pub stable_id: String,
}

/// Rendered tree string and interactive index table returned by [`crate::format_elements`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FormatResult {
    /// The rendered LLM-facing element tree string.
    pub elements: String,
    /// Count of interactive `[N]`-indexed elements in the output.
    pub element_count: usize,
    /// Index-to-element table for action resolution.
    pub interactive: Vec<InteractiveElement>,
}
