//! Generational snapshot interaction engine for deterministic local control.
//!
//! Implements the Tier 1 generational snapshot ref model (`seq`, `e0..eN`,
//! `StaleRefError`) with cross-turn continuity verification and Tier 2 0-based
//! declarative selector targeting (`{ text | desc | res, index? }`), resolving
//! valid-frame non-slider targets directly at box center with zero external
//! vision calls.
//!
//! On iOS (`Platform::Ios`), `fill` on a `PickerWheel` dispatches
//! `/inputs/set_value` without tapping; on Android (`Platform::Android`),
//! `PickerWheel` never calls `set_value` and uses normal tap + text input.

use std::fmt;
use std::thread;
use std::time::Duration;

use lusor_format::{
    is_js_whitespace, js_round_midpoint, trim_js_whitespace, NodeRange, Platform, StructuredNode,
};
use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::adb::MAX_TEXT_CHARS;
use crate::uiautomator::ScreenSize;

/// Axis-aligned bounding rectangle formatted as `[x, y, width, height]`.
pub type Frame = [i32; 4];

/// Screen point in device pixels or points.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct Point {
    /// Horizontal coordinate.
    pub x: i32,
    /// Vertical coordinate.
    pub y: i32,
}

/// One addressable UI element inside a [`SnapshotScreen`].
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct InteractElement {
    /// Generational snapshot reference (`e0`, `e1`, ...).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub r#ref: Option<String>,
    /// Bounding rectangle `[x, y, width, height]`.
    pub frame: Frame,
    /// Visible text or label.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    /// Accessibility content description.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub desc: Option<String>,
    /// Resource ID or accessibility identifier.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    /// Native widget class name.
    pub class: String,
    /// Current control value if reported.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub value: Option<String>,
    /// Numeric range metadata for sliders and progress bars.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub range: Option<NodeRange>,
    /// Checked state for toggles/checkboxes when reported (used for continuity checks).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub checked: Option<bool>,
    /// Selected state for tabs/chips when reported (used for continuity checks).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub selected: Option<bool>,
    /// Disabled state when reported (used for continuity checks).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub disabled: Option<bool>,
}

impl InteractElement {
    /// Builds an [`InteractElement`] from a parsed [`StructuredNode`].
    #[must_use]
    pub fn from_structured_node(node: &StructuredNode) -> Self {
        let width = node.bounds.right.saturating_sub(node.bounds.left);
        let height = node.bounds.bottom.saturating_sub(node.bounds.top);
        Self {
            r#ref: None,
            frame: [node.bounds.left, node.bounds.top, width, height],
            text: node.text.clone(),
            desc: node.content_desc.clone(),
            id: node.resource_id.clone(),
            class: node.class_name.clone(),
            value: None,
            range: node.range,
            checked: node.flags.checked,
            selected: node.flags.selected,
            disabled: (!node.flags.enabled).then_some(true),
        }
    }

    /// Returns `true` when this element's class name is `PickerWheel` or `XCUIElementTypePickerWheel`.
    #[must_use]
    pub fn is_picker_wheel(&self) -> bool {
        is_picker_wheel(&self.class)
    }

    /// Returns `true` when this element behaves as a slider or seekbar.
    #[must_use]
    pub fn is_slider(&self) -> bool {
        let lower = self.class.to_ascii_lowercase();
        lower.contains("slider")
            || lower.contains("seekbar")
            || self
                .range
                .is_some_and(|r| r.min.is_finite() && r.max.is_finite() && r.max > r.min)
    }

    /// Returns a semantic label (`text`, else `desc`, else `id`), never a raw `eN` ref.
    #[must_use]
    pub fn semantic_label(&self) -> Option<String> {
        for value in [&self.text, &self.desc, &self.id].into_iter().flatten() {
            let trimmed = trim_js_whitespace(value);
            if !trimmed.is_empty() {
                return Some(trimmed.to_string());
            }
        }
        None
    }

    /// Returns the integer center point of the frame using JavaScript midpoint rounding
    /// when width and height are positive and the center lies within `screen` (if provided).
    #[must_use]
    pub fn frame_center(&self, screen: Option<ScreenSize>) -> Option<Point> {
        let [x, y, w, h] = self.frame;
        if w <= 0 || h <= 0 {
            return None;
        }
        let cx = js_round_midpoint(i64::from(x), i64::from(x) + i64::from(w));
        let cy = js_round_midpoint(i64::from(y), i64::from(y) + i64::from(h));
        if let Some(size) = screen {
            if size.width > 0
                && size.height > 0
                && (cx < 0 || cy < 0 || cx > i64::from(size.width) || cy > i64::from(size.height))
            {
                return None;
            }
        }
        Some(Point {
            x: i32::try_from(cx).ok()?,
            y: i32::try_from(cy).ok()?,
        })
    }
}

/// Returns `true` when `class_name` is `PickerWheel` or `XCUIElementTypePickerWheel`.
#[must_use]
pub fn is_picker_wheel(class_name: &str) -> bool {
    matches!(class_name, "PickerWheel" | "XCUIElementTypePickerWheel")
}

/// Unstamped screen capture returned by an [`InteractBackend`].
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RawScreen {
    /// Display dimensions if known.
    pub size: Option<ScreenSize>,
    /// Active foreground app identifier if known.
    pub app: Option<String>,
    /// Elements extracted from the current UI hierarchy.
    pub elements: Vec<InteractElement>,
    /// Optional formatted tree text from `lusor-format`.
    pub formatted: Option<String>,
}

/// Stamped snapshot carrying a monotonic `seq` and generational `e0..eN` refs.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SnapshotScreen {
    /// Monotonic generation sequence number for this snapshot.
    pub seq: u64,
    /// Display dimensions if known.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub size: Option<ScreenSize>,
    /// Active foreground app identifier if known.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub app: Option<String>,
    /// Elements stamped with `e0..eN` refs.
    pub elements: Vec<InteractElement>,
    /// Optional formatted tree text from `lusor-format`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub formatted: Option<String>,
}

/// Declarative selector matching mode.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SelectorKind {
    /// Matches element `text`.
    Text,
    /// Matches element `desc`, falling back to `text`.
    Desc,
    /// Matches element `id` (exact match, `:id/<value>`, or `/<value>`).
    Res,
}

impl SelectorKind {
    /// Returns the wire key name for this selector kind.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Text => "text",
            Self::Desc => "desc",
            Self::Res => "res",
        }
    }
}

/// Declarative 0-based selector targeting an element on the live screen.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Selector {
    /// Attribute matched by this selector.
    pub kind: SelectorKind,
    /// Target string to match.
    pub value: String,
    /// Optional 0-based match index when multiple elements match.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub index: Option<usize>,
    /// When `true` (default), matches normalized strings exactly; when `false`, matches substrings.
    #[serde(default = "default_exact")]
    pub exact: bool,
}

const fn default_exact() -> bool {
    true
}

impl Selector {
    /// Creates an exact text selector.
    #[must_use]
    pub fn text(value: impl Into<String>) -> Self {
        Self {
            kind: SelectorKind::Text,
            value: value.into(),
            index: None,
            exact: true,
        }
    }

    /// Creates an exact description selector.
    #[must_use]
    pub fn desc(value: impl Into<String>) -> Self {
        Self {
            kind: SelectorKind::Desc,
            value: value.into(),
            index: None,
            exact: true,
        }
    }

    /// Creates a resource-id selector.
    #[must_use]
    pub fn res(value: impl Into<String>) -> Self {
        Self {
            kind: SelectorKind::Res,
            value: value.into(),
            index: None,
            exact: true,
        }
    }

    /// Sets the 0-based match index.
    #[must_use]
    pub const fn with_index(mut self, index: usize) -> Self {
        self.index = Some(index);
        self
    }

    /// Sets exact vs substring matching.
    #[must_use]
    pub const fn with_exact(mut self, exact: bool) -> Self {
        self.exact = exact;
        self
    }
}

/// Target passed to [`InteractEngine::tap`] or [`InteractEngine::fill`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Target {
    /// Generational snapshot reference (`e0`, `@e0`, `s1:e0`) with optional explicit `seq`.
    Ref {
        /// Reference token.
        r#ref: String,
        /// Optional explicit generation sequence number.
        seq: Option<u64>,
    },
    /// Declarative selector resolved against the live screen.
    Selector(Selector),
    /// Direct pixel or point coordinates.
    Coords(Point),
}

/// Parsed canonical snapshot reference (`eN`) plus optional expected generation `seq`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedSnapshotRef {
    /// Canonical reference string (`e0`, `e1`, ...).
    pub canonical_ref: String,
    /// Expected snapshot sequence number if provided inline (`sN:eM`) or explicitly.
    pub expected_seq: Option<u64>,
}

/// Error returned when a snapshot reference does not belong to the active snapshot generation.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct StaleRefError {
    /// Canonical reference requested by the caller.
    pub r#ref: String,
    /// Snapshot generation expected by the caller, if supplied.
    pub expected_seq: Option<u64>,
    /// Current snapshot generation after any refresh.
    pub current_seq: u64,
    /// Fresh screen snapshot so the caller can reselect without another round trip.
    pub screen: Option<SnapshotScreen>,
    /// Human-readable explanation.
    pub reason: String,
}

impl fmt::Display for StaleRefError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            f,
            "stale_ref: {}; read the fresh snapshot and retry",
            self.reason
        )
    }
}

impl std::error::Error for StaleRefError {}

/// Errors returned by [`InteractEngine`].
#[derive(Debug, Error)]
pub enum InteractError {
    /// The requested snapshot ref is stale or invalidated; carries a fresh screen when available.
    #[error("{0}")]
    StaleRef(#[from] Box<StaleRefError>),
    /// The ref token or explicit `seq` is syntactically invalid.
    #[error("invalid snapshot ref: {0}")]
    InvalidRef(String),
    /// Target coordinates or parameters are invalid.
    #[error("invalid target: {0}")]
    InvalidTarget(String),
    /// Selector matched zero elements or the requested 0-based index was out of range.
    #[error("target not found: {0}")]
    NotFound(String),
    /// Declarative selector matched multiple elements without a 0-based `index`.
    #[error(
        "selector {selector} matched {count} elements; pass a 0-based index or use a snapshot ref"
    )]
    AmbiguousMatch {
        /// Selector description.
        selector: String,
        /// Number of matching elements.
        count: usize,
    },
    /// Matched element has no usable on-screen bounding box.
    #[error("invalid element frame: {0}")]
    InvalidFrame(String),
    /// Requested action is unsupported in deterministic local mode.
    #[error("unsupported action: {0}")]
    Unsupported(String),
    /// Underlying device driver reported an error.
    #[error("driver error: {0}")]
    Driver(String),
}

/// Resolution output from [`InteractEngine::resolve_target`].
#[derive(Debug, Clone, PartialEq)]
pub struct ResolvedTarget {
    /// Box-center (or explicit) target coordinates.
    pub point: Point,
    /// Matched element, when resolved from a ref or selector.
    pub element: Option<InteractElement>,
    /// Canonical snapshot reference, when available.
    pub r#ref: Option<String>,
    /// Semantic label of the matched element, never raw `eN`.
    pub semantic_label: Option<String>,
}

/// How [`InteractEngine::fill`] dispatched the fill action.
#[derive(Debug, Clone, PartialEq)]
pub enum FillDispatch {
    /// Dispatched iOS `PickerWheel` `/inputs/set_value` without tapping.
    SetValue {
        /// Resolved target details.
        resolved: ResolvedTarget,
        /// Element frame sent to `set_value`.
        frame: Frame,
    },
    /// Focused the target via tap and typed text.
    TapAndType {
        /// Resolved target details.
        resolved: ResolvedTarget,
    },
}

/// Device transport abstraction implemented by local drivers and test mocks.
pub trait InteractBackend {
    /// Target mobile platform (`Platform::Android` or `Platform::Ios`).
    fn platform(&self) -> Platform;

    /// Captures the current screen elements.
    ///
    /// # Errors
    ///
    /// Returns a descriptive error string when the device read fails.
    fn read_screen(&mut self) -> Result<RawScreen, String>;

    /// Taps the given coordinates.
    ///
    /// # Errors
    ///
    /// Returns a descriptive error string on driver failure.
    fn tap(&mut self, point: Point) -> Result<(), String>;

    /// Types text into the focused field, optionally clearing it first.
    ///
    /// # Errors
    ///
    /// Returns a descriptive error string on driver failure.
    fn type_text(&mut self, text: &str, clear: bool) -> Result<(), String>;

    /// Sets a picker wheel value directly (used only on iOS `PickerWheel` targets).
    ///
    /// # Errors
    ///
    /// Returns a descriptive error string on driver failure.
    fn set_value(&mut self, frame: Frame, value: &str) -> Result<(), String>;

    /// Swipes from `start` to `end` over `duration_ms`.
    ///
    /// # Errors
    ///
    /// Returns a descriptive error string on driver failure.
    fn swipe(&mut self, start: Point, end: Point, duration_ms: u32) -> Result<(), String>;

    /// Presses a named key or numeric keycode.
    ///
    /// # Errors
    ///
    /// Returns a descriptive error string on driver failure.
    fn key(&mut self, key: Option<&str>, key_code: Option<u32>) -> Result<(), String>;

    /// Navigates back.
    ///
    /// # Errors
    ///
    /// Returns a descriptive error string on driver failure.
    fn back(&mut self) -> Result<(), String>;

    /// Navigates to the home screen.
    ///
    /// # Errors
    ///
    /// Returns a descriptive error string on driver failure.
    fn home(&mut self) -> Result<(), String>;

    /// Opens the app switcher / recents screen.
    ///
    /// # Errors
    ///
    /// Returns a descriptive error string on driver failure.
    fn recent(&mut self) -> Result<(), String>;

    /// Launches an app by package name or bundle ID.
    ///
    /// # Errors
    ///
    /// Returns a descriptive error string on driver failure.
    fn open_app(&mut self, app: &str, activity: Option<&str>) -> Result<(), String>;
}

/// Parses a snapshot ref string (`"e0"`, `"@e0"`, `"s1:e0"`, `"@s1:e0"`) and validates
/// it against an optional explicit `seq`.
///
/// Uses ECMAScript whitespace trimming (`U+0085` is not trimmed).
///
/// # Errors
///
/// Returns [`InteractError::InvalidRef`] if the ref format is invalid or if an inline
/// `sN:` generation conflicts with `explicit_seq`.
pub fn parse_snapshot_ref(
    raw: &str,
    explicit_seq: Option<u64>,
) -> Result<ParsedSnapshotRef, InteractError> {
    let trimmed = trim_js_whitespace(raw);
    let without_at = trimmed.strip_prefix('@').unwrap_or(trimmed);

    let (inline_seq, ref_part) = if let Some((prefix, rest)) = without_at.split_once(':') {
        let Some(seq_digits) = prefix.strip_prefix('s') else {
            return Err(InteractError::InvalidRef(format!(
                "invalid snapshot ref \"{raw}\": expected \"e0\", \"@e0\", or \"s<seq>:e0\""
            )));
        };
        let parsed = parse_canonical_non_neg_u64(seq_digits).ok_or_else(|| {
            InteractError::InvalidRef(format!("invalid snapshot seq in ref \"{raw}\""))
        })?;
        (Some(parsed), rest)
    } else {
        (None, without_at)
    };

    let Some(ref_digits) = ref_part.strip_prefix('e') else {
        return Err(InteractError::InvalidRef(format!(
            "invalid snapshot ref \"{raw}\": expected \"e0\", \"@e0\", or \"s<seq>:e0\""
        )));
    };
    if parse_canonical_non_neg_u64(ref_digits).is_none() {
        return Err(InteractError::InvalidRef(format!(
            "invalid snapshot ref \"{raw}\": expected \"e0\", \"@e0\", or \"s<seq>:e0\""
        )));
    }

    let expected_seq = match (inline_seq, explicit_seq) {
        (Some(inline), Some(explicit)) if inline != explicit => {
            return Err(InteractError::InvalidRef(format!(
                "conflicting snapshot seq: ref \"{raw}\" specifies {inline} but seq is {explicit}"
            )));
        }
        (Some(inline), _) => Some(inline),
        (None, explicit) => explicit,
    };

    Ok(ParsedSnapshotRef {
        canonical_ref: ref_part.to_string(),
        expected_seq,
    })
}

fn parse_canonical_non_neg_u64(digits: &str) -> Option<u64> {
    if digits.is_empty() || !digits.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    if digits.len() > 1 && digits.starts_with('0') {
        return None;
    }
    digits.parse::<u64>().ok()
}

fn normalize_words(raw: &str) -> String {
    raw.split(is_js_whitespace)
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

fn validate_engine_text(text: &str, verb: &str) -> Result<(), InteractError> {
    if text.is_empty() {
        return Err(InteractError::InvalidTarget(format!(
            "{verb} text must not be empty"
        )));
    }
    if text.contains('\0') {
        return Err(InteractError::InvalidTarget(format!(
            "{verb} text must not contain NUL bytes"
        )));
    }
    if text.encode_utf16().count() > MAX_TEXT_CHARS {
        return Err(InteractError::InvalidTarget(format!(
            "{verb} text must be at most {MAX_TEXT_CHARS} characters"
        )));
    }
    Ok(())
}

fn same_slider_range(a: Option<NodeRange>, b: Option<NodeRange>) -> bool {
    match (a, b) {
        (None, None) => true,
        (Some(ra), Some(rb)) => {
            ra.current.to_bits() == rb.current.to_bits()
                && ra.min.to_bits() == rb.min.to_bits()
                && ra.max.to_bits() == rb.max.to_bits()
        }
        _ => false,
    }
}

fn opt_str_eq(a: Option<&str>, b: Option<&str>) -> bool {
    a.unwrap_or("") == b.unwrap_or("")
}

fn is_snapshot_continuous(restored: &SnapshotScreen, live: &RawScreen) -> bool {
    let restored_app = restored.app.as_deref().map_or("", trim_js_whitespace);
    let live_app = live.app.as_deref().map_or("", trim_js_whitespace);
    if restored_app.is_empty() || restored_app != live_app {
        return false;
    }
    let (Some(restored_size), Some(live_size)) = (restored.size, live.size) else {
        return false;
    };
    if restored_size.width == 0 || restored_size.height == 0 || restored_size != live_size {
        return false;
    }
    if restored.elements.len() != live.elements.len() {
        return false;
    }
    for (a, b) in restored.elements.iter().zip(live.elements.iter()) {
        if !opt_str_eq(a.text.as_deref(), b.text.as_deref())
            || !opt_str_eq(a.desc.as_deref(), b.desc.as_deref())
            || !opt_str_eq(a.id.as_deref(), b.id.as_deref())
            || a.class != b.class
            || !opt_str_eq(a.value.as_deref(), b.value.as_deref())
            || a.checked != b.checked
            || a.selected.unwrap_or(false) != b.selected.unwrap_or(false)
            || a.disabled.unwrap_or(false) != b.disabled.unwrap_or(false)
            || !same_slider_range(a.range, b.range)
        {
            return false;
        }
        for k in 0..4 {
            if (i64::from(a.frame[k]) - i64::from(b.frame[k])).abs() > 1 {
                return false;
            }
        }
    }
    true
}

/// Matches elements in `elements` against a 0-based declarative [`Selector`].
#[must_use]
pub fn match_elements<'a>(
    elements: &'a [InteractElement],
    selector: &Selector,
) -> Vec<&'a InteractElement> {
    let want = normalize_words(&selector.value);
    if want.is_empty() {
        return Vec::new();
    }
    let text_matches = |candidate: Option<&String>| -> bool {
        let Some(raw) = candidate else {
            return false;
        };
        let norm = normalize_words(raw);
        if norm.is_empty() {
            return false;
        }
        if selector.exact {
            norm == want
        } else {
            norm.contains(&want)
        }
    };

    match selector.kind {
        SelectorKind::Text => elements
            .iter()
            .filter(|el| text_matches(el.text.as_ref()))
            .collect(),
        SelectorKind::Desc => {
            let by_desc: Vec<&InteractElement> = elements
                .iter()
                .filter(|el| text_matches(el.desc.as_ref()))
                .collect();
            if !by_desc.is_empty() {
                return by_desc;
            }
            elements
                .iter()
                .filter(|el| text_matches(el.text.as_ref()))
                .collect()
        }
        SelectorKind::Res => {
            let id_suffix = format!(":id/{want}");
            let slash_suffix = format!("/{want}");
            elements
                .iter()
                .filter(|el| {
                    let Some(raw_id) = el.id.as_ref() else {
                        return false;
                    };
                    let id = normalize_words(raw_id);
                    !id.is_empty()
                        && (id == want || id.ends_with(&id_suffix) || id.ends_with(&slash_suffix))
                })
                .collect()
        }
    }
}

/// Deterministic local interaction engine owning generational snapshot refs (`seq`, `e0..eN`).
#[derive(Debug)]
pub struct InteractEngine<B: InteractBackend> {
    backend: B,
    seq: u64,
    active_snapshot: Option<SnapshotScreen>,
    restored_unverified: bool,
}

impl<B: InteractBackend> InteractEngine<B> {
    /// Creates a new engine wrapping `backend` starting at `seq = 0`.
    #[must_use]
    pub const fn new(backend: B) -> Self {
        Self {
            backend,
            seq: 0,
            active_snapshot: None,
            restored_unverified: false,
        }
    }

    /// Returns a shared reference to the underlying backend.
    #[must_use]
    pub const fn backend(&self) -> &B {
        &self.backend
    }

    /// Returns a mutable reference to the underlying backend.
    pub fn backend_mut(&mut self) -> &mut B {
        &mut self.backend
    }

    /// Returns the target mobile platform.
    #[must_use]
    pub fn platform(&self) -> Platform {
        self.backend.platform()
    }

    /// Returns the latest monotonic snapshot generation number.
    #[must_use]
    pub const fn seq(&self) -> u64 {
        self.seq
    }

    /// Returns the currently active stamped snapshot, if it has not been invalidated.
    #[must_use]
    pub const fn active_snapshot(&self) -> Option<&SnapshotScreen> {
        self.active_snapshot.as_ref()
    }

    /// Moves the currently active stamped snapshot out of the engine without cloning.
    pub fn take_active_snapshot(&mut self) -> Option<SnapshotScreen> {
        self.restored_unverified = false;
        self.active_snapshot.take()
    }

    /// Restores cross-turn persisted `seq` and optional active snapshot.
    ///
    /// A restored snapshot requires live continuity verification before dispatching a ref
    /// and is never used to resolve declarative selectors.
    pub fn restore_persisted(&mut self, seq: u64, snapshot: Option<SnapshotScreen>) {
        self.seq = self.seq.max(seq);
        if let Some(snap) = snapshot {
            self.seq = self.seq.max(snap.seq);
            self.active_snapshot = Some(snap);
            self.restored_unverified = true;
        } else {
            self.active_snapshot = None;
            self.restored_unverified = false;
        }
    }

    /// Invalidates the active snapshot without losing the monotonic `seq` floor.
    pub fn invalidate(&mut self) {
        self.active_snapshot = None;
        self.restored_unverified = false;
    }

    fn adopt_raw_screen(&mut self, raw: RawScreen) -> &SnapshotScreen {
        self.seq = self.seq.saturating_add(1);
        let elements = raw
            .elements
            .into_iter()
            .enumerate()
            .map(|(idx, mut el)| {
                el.r#ref = Some(format!("e{idx}"));
                el
            })
            .collect();
        self.restored_unverified = false;
        self.active_snapshot.insert(SnapshotScreen {
            seq: self.seq,
            size: raw.size,
            app: raw.app,
            elements,
            formatted: raw.formatted,
        })
    }

    /// Reads the screen from the backend, advances `seq`, stamps `e0..eN`, and returns a borrow
    /// of the newly active snapshot without cloning.
    ///
    /// # Errors
    ///
    /// Returns [`InteractError::Driver`] when the backend screen read fails.
    pub fn state_ref(&mut self) -> Result<&SnapshotScreen, InteractError> {
        let raw = self.backend.read_screen().map_err(InteractError::Driver)?;
        Ok(self.adopt_raw_screen(raw))
    }

    /// Reads the screen from the backend, advances `seq`, stamps `e0..eN`, and returns a copy
    /// of the active snapshot.
    ///
    /// # Errors
    ///
    /// Returns [`InteractError::Driver`] when the backend screen read fails.
    pub fn state(&mut self) -> Result<SnapshotScreen, InteractError> {
        self.state_ref().cloned()
    }

    /// Resolves a [`Target`] into concrete screen coordinates without dispatching an action.
    ///
    /// # Errors
    ///
    /// Returns [`InteractError::StaleRef`] when a snapshot ref is stale, invalidated, or fails
    /// cross-turn continuity, [`InteractError::Unsupported`] for sliders, [`InteractError::NotFound`]
    /// or [`InteractError::AmbiguousMatch`] for selectors, or [`InteractError::InvalidFrame`] when
    /// the matched element lacks usable bounds.
    pub fn resolve_target(&mut self, target: &Target) -> Result<ResolvedTarget, InteractError> {
        match target {
            Target::Coords(point) => {
                if point.x < 0 || point.y < 0 {
                    return Err(InteractError::InvalidTarget(
                        "target coordinates must be 0 or greater".to_string(),
                    ));
                }
                Ok(ResolvedTarget {
                    point: *point,
                    element: None,
                    r#ref: None,
                    semantic_label: None,
                })
            }
            Target::Ref { r#ref, seq } => self.resolve_ref(r#ref, *seq),
            Target::Selector(selector) => self.resolve_selector(selector),
        }
    }

    fn resolve_ref(
        &mut self,
        raw_ref: &str,
        explicit_seq: Option<u64>,
    ) -> Result<ResolvedTarget, InteractError> {
        let parsed = parse_snapshot_ref(raw_ref, explicit_seq)?;

        let matched_idx = self.active_snapshot.as_ref().and_then(|snap| {
            if let Some(expected) = parsed.expected_seq {
                if expected != snap.seq {
                    return None;
                }
            }
            snap.elements
                .iter()
                .position(|el| el.r#ref.as_deref() == Some(parsed.canonical_ref.as_str()))
        });

        let Some(element_idx) = matched_idx else {
            let had_active = self
                .active_snapshot
                .as_ref()
                .map(|s| (s.seq, s.elements.len()));
            self.invalidate();
            let fresh = self.state().ok();
            let current_seq = fresh.as_ref().map_or(self.seq, |s| s.seq);
            let reason = match (had_active, parsed.expected_seq) {
                (None, _) => format!(
                    "snapshot ref \"{}\" is stale because the cached snapshot was invalidated (current snapshot seq is {current_seq})",
                    parsed.canonical_ref
                ),
                (Some((active_seq, _)), Some(expected)) if expected != active_seq => format!(
                    "snapshot ref \"{}\" belongs to snapshot seq {expected}, but current snapshot seq is {current_seq}",
                    parsed.canonical_ref
                ),
                (Some((_, count)), _) => format!(
                    "snapshot ref \"{}\" was not found on snapshot seq {current_seq} (snapshot lists {count} elements)",
                    parsed.canonical_ref
                ),
            };
            return Err(InteractError::StaleRef(Box::new(StaleRefError {
                r#ref: parsed.canonical_ref,
                expected_seq: parsed.expected_seq,
                current_seq,
                screen: fresh,
                reason,
            })));
        };

        if self.restored_unverified {
            let live = match self.backend.read_screen() {
                Ok(screen) => screen,
                Err(err) => {
                    self.invalidate();
                    return Err(InteractError::Driver(err));
                }
            };
            let continuous = self
                .active_snapshot
                .as_ref()
                .is_some_and(|restored| is_snapshot_continuous(restored, &live));
            if !continuous {
                let fresh = self.adopt_raw_screen(live).clone();
                let current_seq = fresh.seq;
                return Err(InteractError::StaleRef(Box::new(StaleRefError {
                    r#ref: parsed.canonical_ref.clone(),
                    expected_seq: parsed.expected_seq,
                    current_seq,
                    screen: Some(fresh),
                    reason: format!(
                        "snapshot ref \"{}\" is stale because the phone screen changed between turns (current snapshot seq is {current_seq})",
                        parsed.canonical_ref
                    ),
                })));
            }
            self.restored_unverified = false;
        }

        let snap = self.active_snapshot.as_ref().ok_or_else(|| {
            InteractError::Driver("active snapshot disappeared during ref resolution".to_string())
        })?;
        let element = &snap.elements[element_idx];
        if element.is_slider() {
            return Err(InteractError::Unsupported(format!(
                "snapshot ref \"{}\" points to a slider and requires a screen checker; nothing was tapped",
                parsed.canonical_ref
            )));
        }

        let Some(point) = element.frame_center(snap.size) else {
            return Err(InteractError::InvalidFrame(format!(
                "snapshot ref \"{}\" has no valid on-screen frame",
                parsed.canonical_ref
            )));
        };

        let semantic_label = element.semantic_label();
        Ok(ResolvedTarget {
            point,
            r#ref: Some(parsed.canonical_ref),
            semantic_label,
            element: Some(element.clone()),
        })
    }

    fn resolve_selector(&mut self, selector: &Selector) -> Result<ResolvedTarget, InteractError> {
        // INVARIANT: declarative selectors never resolve against a cross-turn restored snapshot.
        if self.active_snapshot.is_none() || self.restored_unverified {
            let _ = self.state_ref()?;
        }
        let screen = self.active_snapshot.as_ref().ok_or_else(|| {
            InteractError::Driver("missing live snapshot during selector resolution".to_string())
        })?;
        let matches = match_elements(&screen.elements, selector);
        let picked = if let Some(index) = selector.index {
            matches.get(index).copied().ok_or_else(|| {
                InteractError::NotFound(format!(
                    "selector {}=\"{}\"[{}] matched {} element(s)",
                    selector.kind.as_str(),
                    selector.value,
                    index,
                    matches.len()
                ))
            })?
        } else {
            match matches.len() {
                0 => {
                    return Err(InteractError::NotFound(format!(
                        "selector {}=\"{}\" was not found on the screen",
                        selector.kind.as_str(),
                        selector.value
                    )));
                }
                1 => matches[0],
                count => {
                    return Err(InteractError::AmbiguousMatch {
                        selector: format!("{}=\"{}\"", selector.kind.as_str(), selector.value),
                        count,
                    });
                }
            }
        };

        if picked.is_slider() {
            return Err(InteractError::Unsupported(format!(
                "selector {}=\"{}\" matched a slider and requires a screen checker; nothing was tapped",
                selector.kind.as_str(),
                selector.value
            )));
        }

        let Some(point) = picked.frame_center(screen.size) else {
            return Err(InteractError::InvalidFrame(format!(
                "selector {}=\"{}\" matched an element with no usable bounds",
                selector.kind.as_str(),
                selector.value
            )));
        };

        Ok(ResolvedTarget {
            point,
            r#ref: picked.r#ref.clone(),
            semantic_label: picked.semantic_label(),
            element: Some(picked.clone()),
        })
    }

    /// Resolves `target`, invalidates the active snapshot, and dispatches a tap at box center.
    ///
    /// # Errors
    ///
    /// Returns target resolution errors (including [`InteractError::StaleRef`]) or driver errors.
    pub fn tap(&mut self, target: &Target) -> Result<ResolvedTarget, InteractError> {
        let resolved = self.resolve_target(target)?;
        self.invalidate();
        self.backend
            .tap(resolved.point)
            .map_err(InteractError::Driver)?;
        Ok(resolved)
    }

    /// Fills `target` with `text`.
    ///
    /// Validates `text` (non-empty, no NUL bytes, within [`MAX_TEXT_CHARS`]) before resolving
    /// or tapping any element. On iOS (`Platform::Ios`), `PickerWheel` elements dispatch
    /// `set_value` without tapping; on Android (`Platform::Android`), `PickerWheel` never
    /// calls `set_value` and always focuses via tap before typing.
    ///
    /// # Errors
    ///
    /// Returns validation, target resolution (including [`InteractError::StaleRef`]), or driver errors.
    pub fn fill(
        &mut self,
        target: &Target,
        text: &str,
        clear: bool,
    ) -> Result<FillDispatch, InteractError> {
        validate_engine_text(text, "fill")?;
        let resolved = self.resolve_target(target)?;
        self.invalidate();

        // INVARIANT: only iOS PickerWheel targets bypass tap and call set_value.
        if self.backend.platform() == Platform::Ios {
            if let Some(el) = &resolved.element {
                if el.is_picker_wheel() {
                    let frame = el.frame;
                    self.backend
                        .set_value(frame, text)
                        .map_err(InteractError::Driver)?;
                    return Ok(FillDispatch::SetValue { resolved, frame });
                }
            }
        }

        self.backend
            .tap(resolved.point)
            .map_err(InteractError::Driver)?;
        self.backend
            .type_text(text, clear)
            .map_err(InteractError::Driver)?;
        Ok(FillDispatch::TapAndType { resolved })
    }

    /// Dispatches a swipe and invalidates the active snapshot.
    ///
    /// # Errors
    ///
    /// Returns [`InteractError::InvalidTarget`] on invalid coordinates or duration,
    /// or [`InteractError::Driver`] on driver failure.
    pub fn swipe(
        &mut self,
        start: Point,
        end: Point,
        duration_ms: u32,
    ) -> Result<(), InteractError> {
        if start.x < 0 || start.y < 0 || end.x < 0 || end.y < 0 || duration_ms == 0 {
            return Err(InteractError::InvalidTarget(
                "swipe requires non-negative coordinates and positive durationMs".to_string(),
            ));
        }
        self.invalidate();
        self.backend
            .swipe(start, end, duration_ms)
            .map_err(InteractError::Driver)
    }

    /// Types into the currently focused field and invalidates the active snapshot.
    ///
    /// # Errors
    ///
    /// Returns [`InteractError::InvalidTarget`] on invalid text or [`InteractError::Driver`].
    pub fn type_text(&mut self, text: &str, clear: bool) -> Result<(), InteractError> {
        validate_engine_text(text, "type")?;
        self.invalidate();
        self.backend
            .type_text(text, clear)
            .map_err(InteractError::Driver)
    }

    /// Sends a key or keycode and invalidates the active snapshot.
    ///
    /// # Errors
    ///
    /// Returns [`InteractError::Driver`] on driver failure.
    pub fn key(&mut self, key: Option<&str>, key_code: Option<u32>) -> Result<(), InteractError> {
        self.invalidate();
        self.backend
            .key(key, key_code)
            .map_err(InteractError::Driver)
    }

    /// Sends Back and invalidates the active snapshot.
    ///
    /// # Errors
    ///
    /// Returns [`InteractError::Driver`] on driver failure.
    pub fn back(&mut self) -> Result<(), InteractError> {
        self.invalidate();
        self.backend.back().map_err(InteractError::Driver)
    }

    /// Sends Home and invalidates the active snapshot.
    ///
    /// # Errors
    ///
    /// Returns [`InteractError::Driver`] on driver failure.
    pub fn home(&mut self) -> Result<(), InteractError> {
        self.invalidate();
        self.backend.home().map_err(InteractError::Driver)
    }

    /// Opens Recents / App Switcher and invalidates the active snapshot.
    ///
    /// # Errors
    ///
    /// Returns [`InteractError::Driver`] on driver failure.
    pub fn recent(&mut self) -> Result<(), InteractError> {
        self.invalidate();
        self.backend.recent().map_err(InteractError::Driver)
    }

    /// Opens an app and invalidates the active snapshot.
    ///
    /// # Errors
    ///
    /// Returns [`InteractError::Driver`] on driver failure.
    pub fn open_app(&mut self, app: &str, activity: Option<&str>) -> Result<(), InteractError> {
        self.invalidate();
        self.backend
            .open_app(app, activity)
            .map_err(InteractError::Driver)
    }

    /// Waits for `ms` milliseconds and invalidates the active snapshot.
    pub fn wait(&mut self, ms: u64) {
        self.invalidate();
        if ms > 0 {
            thread::sleep(Duration::from_millis(ms));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(Debug, PartialEq)]
    enum Call {
        ReadScreen,
        Tap(Point),
        TypeText(String, bool),
        SetValue(Frame, String),
        Swipe(Point, Point, u32),
        Key(Option<String>, Option<u32>),
        Back,
        Home,
        Recent,
        OpenApp(String, Option<String>),
    }

    struct MockBackend {
        platform: Platform,
        screen: RawScreen,
        calls: Vec<Call>,
    }

    impl MockBackend {
        fn new(platform: Platform, elements: Vec<InteractElement>) -> Self {
            Self {
                platform,
                screen: RawScreen {
                    size: Some(ScreenSize::new(1080, 2400)),
                    app: Some("com.example.app".to_string()),
                    elements,
                    formatted: None,
                },
                calls: Vec::new(),
            }
        }
    }

    impl InteractBackend for MockBackend {
        fn platform(&self) -> Platform {
            self.platform
        }

        fn read_screen(&mut self) -> Result<RawScreen, String> {
            self.calls.push(Call::ReadScreen);
            Ok(self.screen.clone())
        }

        fn tap(&mut self, point: Point) -> Result<(), String> {
            self.calls.push(Call::Tap(point));
            Ok(())
        }

        fn type_text(&mut self, text: &str, clear: bool) -> Result<(), String> {
            self.calls.push(Call::TypeText(text.to_string(), clear));
            Ok(())
        }

        fn set_value(&mut self, frame: Frame, value: &str) -> Result<(), String> {
            self.calls.push(Call::SetValue(frame, value.to_string()));
            Ok(())
        }

        fn swipe(&mut self, start: Point, end: Point, duration_ms: u32) -> Result<(), String> {
            self.calls.push(Call::Swipe(start, end, duration_ms));
            Ok(())
        }

        fn key(&mut self, key: Option<&str>, key_code: Option<u32>) -> Result<(), String> {
            self.calls
                .push(Call::Key(key.map(ToString::to_string), key_code));
            Ok(())
        }

        fn back(&mut self) -> Result<(), String> {
            self.calls.push(Call::Back);
            Ok(())
        }

        fn home(&mut self) -> Result<(), String> {
            self.calls.push(Call::Home);
            Ok(())
        }

        fn recent(&mut self) -> Result<(), String> {
            self.calls.push(Call::Recent);
            Ok(())
        }

        fn open_app(&mut self, app: &str, activity: Option<&str>) -> Result<(), String> {
            self.calls.push(Call::OpenApp(
                app.to_string(),
                activity.map(ToString::to_string),
            ));
            Ok(())
        }
    }

    fn sample_el(
        text: &str,
        desc: Option<&str>,
        id: Option<&str>,
        cls: &str,
        frame: Frame,
    ) -> InteractElement {
        InteractElement {
            r#ref: None,
            frame,
            text: (!text.is_empty()).then(|| text.to_string()),
            desc: desc.map(ToString::to_string),
            id: id.map(ToString::to_string),
            class: cls.to_string(),
            value: None,
            range: None,
            checked: None,
            selected: None,
            disabled: None,
        }
    }

    #[test]
    fn stamps_monotonic_seq_and_resolves_refs_at_box_center() {
        let backend = MockBackend::new(
            Platform::Android,
            vec![
                sample_el(
                    "Wi-Fi",
                    None,
                    Some("com.android.settings:id/wifi"),
                    "android.widget.TextView",
                    [100, 200, 400, 100],
                ),
                sample_el(
                    "Bluetooth",
                    Some("BT"),
                    Some("com.android.settings:id/bt"),
                    "android.widget.TextView",
                    [100, 320, 400, 100],
                ),
            ],
        );
        let mut engine = InteractEngine::new(backend);

        let snap = engine.state().expect("state");
        assert_eq!(snap.seq, 1);
        assert_eq!(snap.elements[0].r#ref.as_deref(), Some("e0"));
        assert_eq!(snap.elements[1].r#ref.as_deref(), Some("e1"));

        let resolved = engine
            .tap(&Target::Ref {
                r#ref: "s1:e0".to_string(),
                seq: Some(1),
            })
            .expect("tap ref");
        assert_eq!(resolved.point, Point { x: 300, y: 250 });
        assert_eq!(resolved.semantic_label.as_deref(), Some("Wi-Fi"));
        assert_eq!(
            engine.backend().calls,
            vec![Call::ReadScreen, Call::Tap(Point { x: 300, y: 250 })]
        );
    }

    #[test]
    fn frame_center_matches_lusor_format_js_rounding_for_odd_sizes() {
        let el = sample_el("Odd", None, None, "Button", [10, 20, 3, 5]);
        assert_eq!(
            el.frame_center(Some(ScreenSize::new(1080, 2400))),
            Some(Point { x: 12, y: 23 })
        );
    }

    #[test]
    fn uses_ecmascript_whitespace_trim_and_rejects_nel_on_refs_and_selectors() {
        assert!(parse_snapshot_ref("\u{FEFF}e0\u{00A0}", None).is_ok());
        assert!(parse_snapshot_ref("\u{0085}e0", None).is_err());

        let els = vec![sample_el(
            "Hello\u{00A0}World",
            None,
            None,
            "Button",
            [0, 0, 10, 10],
        )];
        assert_eq!(
            match_elements(&els, &Selector::text("Hello World")).len(),
            1
        );
        assert_eq!(
            match_elements(&els, &Selector::text("\u{0085}Hello World")).len(),
            0
        );
    }

    #[test]
    fn verifies_cross_turn_continuity_for_restored_refs_and_rejects_drifted_screens() {
        let el1 = sample_el(
            "Save",
            None,
            None,
            "android.widget.Button",
            [10, 20, 100, 40],
        );
        let mut turn1 = InteractEngine::new(MockBackend::new(Platform::Android, vec![el1.clone()]));
        let saved_snap = turn1.state().expect("turn1 state");

        let mut turn2_ok = InteractEngine::new(MockBackend::new(Platform::Android, vec![el1]));
        turn2_ok.restore_persisted(saved_snap.seq, Some(saved_snap.clone()));
        let tapped = turn2_ok
            .tap(&Target::Ref {
                r#ref: "e0".to_string(),
                seq: Some(1),
            })
            .expect("continuous screen taps");
        assert_eq!(tapped.point, Point { x: 60, y: 40 });
        assert_eq!(
            turn2_ok.backend().calls,
            vec![Call::ReadScreen, Call::Tap(Point { x: 60, y: 40 })]
        );

        let changed = sample_el(
            "Delete",
            None,
            None,
            "android.widget.Button",
            [10, 20, 100, 40],
        );
        let mut turn2_drifted =
            InteractEngine::new(MockBackend::new(Platform::Android, vec![changed]));
        turn2_drifted.restore_persisted(saved_snap.seq, Some(saved_snap));
        let err = turn2_drifted
            .tap(&Target::Ref {
                r#ref: "e0".to_string(),
                seq: Some(1),
            })
            .expect_err("drifted screen must return StaleRef");
        match err {
            InteractError::StaleRef(stale) => {
                assert_eq!(stale.expected_seq, Some(1));
                assert_eq!(stale.current_seq, 2);
                let fresh = stale.screen.expect("fresh screen");
                assert_eq!(fresh.elements[0].text.as_deref(), Some("Delete"));
            }
            other => panic!("expected StaleRef, got {other:?}"),
        }
        assert_eq!(turn2_drifted.backend().calls, vec![Call::ReadScreen]);
    }

    #[test]
    fn declarative_selectors_never_use_restored_snapshots_but_reuse_current_turn_reads() {
        let old_el = sample_el(
            "Old",
            None,
            None,
            "android.widget.Button",
            [10, 20, 100, 40],
        );
        let mut turn1 = InteractEngine::new(MockBackend::new(Platform::Android, vec![old_el]));
        let saved_snap = turn1.state().expect("turn1 state");

        let live_el = sample_el(
            "Live",
            None,
            None,
            "android.widget.Button",
            [50, 80, 100, 40],
        );
        let mut turn2 = InteractEngine::new(MockBackend::new(Platform::Android, vec![live_el]));
        turn2.restore_persisted(saved_snap.seq, Some(saved_snap));

        let missing = turn2
            .resolve_target(&Target::Selector(Selector::text("Old")))
            .expect_err("must not match stale restored snapshot");
        assert!(matches!(missing, InteractError::NotFound(_)));
        assert_eq!(turn2.backend().calls, vec![Call::ReadScreen]);

        let found = turn2
            .resolve_target(&Target::Selector(Selector::text("Live")))
            .expect("reuses current-turn live read");
        assert_eq!(found.point, Point { x: 100, y: 100 });
        assert_eq!(turn2.backend().calls, vec![Call::ReadScreen]);
    }

    #[test]
    fn rejects_slider_refs_and_selectors_with_unsupported_and_zero_taps() {
        let slider = sample_el(
            "Brightness",
            None,
            None,
            "android.widget.SeekBar",
            [40, 500, 800, 60],
        );
        let mut engine = InteractEngine::new(MockBackend::new(Platform::Android, vec![slider]));
        engine.state().expect("state");

        let ref_err = engine
            .tap(&Target::Ref {
                r#ref: "e0".to_string(),
                seq: Some(1),
            })
            .expect_err("slider ref must be unsupported");
        assert!(matches!(ref_err, InteractError::Unsupported(_)));

        let sel_err = engine
            .tap(&Target::Selector(Selector::text("Brightness")))
            .expect_err("slider selector must be unsupported");
        assert!(matches!(sel_err, InteractError::Unsupported(_)));
        assert_eq!(engine.backend().calls, vec![Call::ReadScreen]);
    }

    #[test]
    fn rejects_nul_bytes_in_fill_before_tap_or_clear() {
        let field = sample_el(
            "Email",
            None,
            None,
            "android.widget.EditText",
            [10, 20, 300, 60],
        );
        let mut engine = InteractEngine::new(MockBackend::new(Platform::Android, vec![field]));
        engine.state().expect("state");

        let err = engine
            .fill(
                &Target::Ref {
                    r#ref: "e0".to_string(),
                    seq: Some(1),
                },
                "abc\0def",
                true,
            )
            .expect_err("NUL must be rejected");
        assert!(matches!(err, InteractError::InvalidTarget(_)));
        assert_eq!(engine.backend().calls, vec![Call::ReadScreen]);
    }

    #[test]
    fn returns_stale_ref_error_with_fresh_screen_after_invalidation_or_seq_mismatch() {
        let backend = MockBackend::new(
            Platform::Android,
            vec![sample_el(
                "Save",
                None,
                None,
                "android.widget.Button",
                [10, 20, 100, 40],
            )],
        );
        let mut engine = InteractEngine::new(backend);

        let first = engine.state().expect("first state");
        assert_eq!(first.seq, 1);
        let second = engine.state().expect("second state");
        assert_eq!(second.seq, 2);

        let err = engine
            .tap(&Target::Ref {
                r#ref: "e0".to_string(),
                seq: Some(1),
            })
            .expect_err("must fail with stale ref");
        match err {
            InteractError::StaleRef(stale) => {
                assert_eq!(stale.r#ref, "e0");
                assert_eq!(stale.expected_seq, Some(1));
                assert_eq!(stale.current_seq, 3);
                assert!(stale.screen.is_some());
            }
            other => panic!("expected StaleRef, got {other:?}"),
        }
        assert!(engine
            .backend()
            .calls
            .iter()
            .all(|c| matches!(c, Call::ReadScreen)));

        engine.wait(0);
        let after_wait = engine
            .tap(&Target::Ref {
                r#ref: "e0".to_string(),
                seq: Some(3),
            })
            .expect_err("wait must invalidate refs");
        assert!(matches!(after_wait, InteractError::StaleRef(_)));
    }

    #[test]
    fn resolves_zero_based_declarative_selectors_across_text_desc_and_res() {
        let backend = MockBackend::new(
            Platform::Android,
            vec![
                sample_el(
                    "Item",
                    None,
                    Some("com.app:id/row_item"),
                    "android.widget.TextView",
                    [0, 100, 400, 80],
                ),
                sample_el(
                    "Item",
                    None,
                    Some("com.app:id/row_item"),
                    "android.widget.TextView",
                    [0, 200, 400, 80],
                ),
                sample_el(
                    "",
                    Some("Search Icon"),
                    Some("com.app:id/search_btn"),
                    "android.widget.ImageButton",
                    [900, 40, 100, 100],
                ),
            ],
        );
        let mut engine = InteractEngine::new(backend);

        let ambiguous = engine
            .resolve_target(&Target::Selector(Selector::text("Item")))
            .expect_err("ambiguous");
        assert!(matches!(
            ambiguous,
            InteractError::AmbiguousMatch { count: 2, .. }
        ));

        let zero = engine
            .resolve_target(&Target::Selector(Selector::text("Item").with_index(0)))
            .expect("index 0");
        assert_eq!(zero.point, Point { x: 200, y: 140 });

        let one = engine
            .resolve_target(&Target::Selector(Selector::text("Item").with_index(1)))
            .expect("index 1");
        assert_eq!(one.point, Point { x: 200, y: 240 });

        let oob = engine
            .resolve_target(&Target::Selector(Selector::text("Item").with_index(2)))
            .expect_err("oob");
        assert!(matches!(oob, InteractError::NotFound(_)));

        let by_desc = engine
            .resolve_target(&Target::Selector(Selector::desc("Search Icon")))
            .expect("desc");
        assert_eq!(by_desc.point, Point { x: 950, y: 90 });

        let by_res = engine
            .resolve_target(&Target::Selector(Selector::res("search_btn")))
            .expect("res");
        assert_eq!(by_res.point, Point { x: 950, y: 90 });
    }

    #[test]
    fn ios_picker_wheel_uses_set_value_without_tapping() {
        let backend = MockBackend::new(
            Platform::Ios,
            vec![
                sample_el(
                    "Hour",
                    Some("Hour"),
                    None,
                    "XCUIElementTypePickerWheel",
                    [20, 300, 120, 180],
                ),
                sample_el(
                    "Minute",
                    Some("Minute"),
                    None,
                    "PickerWheel",
                    [160, 300, 120, 180],
                ),
            ],
        );
        let mut engine = InteractEngine::new(backend);
        engine.state().expect("state");

        let dispatch = engine
            .fill(
                &Target::Ref {
                    r#ref: "e0".to_string(),
                    seq: Some(1),
                },
                "9",
                true,
            )
            .expect("fill ios wheel");
        assert!(matches!(
            dispatch,
            FillDispatch::SetValue {
                frame: [20, 300, 120, 180],
                ..
            }
        ));
        assert_eq!(
            engine.backend().calls,
            vec![
                Call::ReadScreen,
                Call::SetValue([20, 300, 120, 180], "9".to_string())
            ]
        );

        let short_name = engine
            .fill(&Target::Selector(Selector::text("Minute")), "30", false)
            .expect("fill short PickerWheel");
        assert!(matches!(short_name, FillDispatch::SetValue { .. }));
        assert_eq!(
            engine.backend().calls.last(),
            Some(&Call::SetValue([160, 300, 120, 180], "30".to_string()))
        );
    }

    #[test]
    fn android_picker_wheel_never_calls_set_value() {
        let backend = MockBackend::new(
            Platform::Android,
            vec![
                sample_el("Hour", None, None, "PickerWheel", [20, 300, 120, 180]),
                sample_el(
                    "Minute",
                    None,
                    None,
                    "XCUIElementTypePickerWheel",
                    [160, 300, 120, 180],
                ),
            ],
        );
        let mut engine = InteractEngine::new(backend);
        engine.state().expect("state");

        let dispatch = engine
            .fill(
                &Target::Ref {
                    r#ref: "e0".to_string(),
                    seq: Some(1),
                },
                "9",
                true,
            )
            .expect("fill android wheel");
        assert!(matches!(dispatch, FillDispatch::TapAndType { .. }));
        assert_eq!(
            engine.backend().calls,
            vec![
                Call::ReadScreen,
                Call::Tap(Point { x: 80, y: 390 }),
                Call::TypeText("9".to_string(), true),
            ]
        );

        let second = engine
            .fill(&Target::Selector(Selector::text("Minute")), "30", false)
            .expect("fill android second wheel");
        assert!(matches!(second, FillDispatch::TapAndType { .. }));
        assert!(engine
            .backend()
            .calls
            .iter()
            .all(|call| !matches!(call, Call::SetValue(_, _))));
    }
}
