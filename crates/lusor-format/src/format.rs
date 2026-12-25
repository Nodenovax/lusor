//! Renders a [`StructuredNode`] slice into an LLM-facing element tree string.

use std::fmt::Write as _;

use crate::filter::{is_actionable, is_editable, is_interactive, matches_only};
use crate::sanitize::sanitize_for_prompt;
use crate::types::{
    FormatOptions, FormatResult, InteractiveElement, OnlyFilter, StructuredNode, Verbosity,
};

/// Regular-expression source describing every state marker combination emitted by
/// [`format_elements`] in order, with no capturing groups.
pub const STATE_MARKERS_SOURCE: &str = r"(?: (?:Checked|Unchecked))?(?: Selected)?(?: Disabled)?(?: Value [^ ()]+ \(min [^ ()]+, max [^ ()]+\))?";

const EDITABLE_TEXT_LIMIT: usize = 2048;
const INCOMPLETE: &str = "…[truncated]";
const INCOMPLETE_UTF16_LEN: usize = 12;
const TEXT_LEGEND: &str = r"Text escapes: \n = real LF line break; \\n = literal backslash-n; \r = CR (JSON string escapes).";

#[inline]
fn short_class_name(class_name: &str) -> &str {
    match class_name.rfind('.') {
        Some(idx) => &class_name[idx + 1..],
        None => class_name,
    }
}

#[inline]
fn short_resource_id(resource_id: &str) -> &str {
    match resource_id.rfind('/') {
        Some(idx) => &resource_id[idx + 1..],
        None => resource_id,
    }
}

fn display_text(node: &StructuredNode) -> String {
    if let Some(text) = node.text.as_deref() {
        if !text.is_empty() {
            return sanitize_for_prompt(text);
        }
    }
    if let Some(desc) = node.content_desc.as_deref() {
        if !desc.is_empty() {
            return sanitize_for_prompt(desc);
        }
    }
    String::new()
}

#[inline]
fn has_text_escapes(text: &str) -> bool {
    text.bytes().any(|b| b == b'\\' || b == b'"' || b <= 0x1F)
}

fn format_js_number(buf: &mut String, value: f64) {
    if value.is_nan() {
        buf.push_str("NaN");
        return;
    }
    if value.is_infinite() {
        if value.is_sign_positive() {
            buf.push_str("Infinity");
        } else {
            buf.push_str("-Infinity");
        }
        return;
    }
    if value == 0.0 {
        buf.push('0');
        return;
    }
    let abs = if value.is_sign_negative() {
        buf.push('-');
        -value
    } else {
        value
    };

    // INVARIANT: Rust's `{:e}` emits shortest round-trip decimal digits with no trailing zeros.
    let sci = format!("{abs:e}");
    let Some((mantissa, exp_str)) = sci.split_once('e') else {
        buf.push_str(&sci);
        return;
    };
    let Ok(exp) = exp_str.parse::<i32>() else {
        buf.push_str(&sci);
        return;
    };

    let mut digits = String::with_capacity(mantissa.len());
    for ch in mantissa.chars() {
        if ch != '.' {
            digits.push(ch);
        }
    }
    let k = i32::try_from(digits.len()).unwrap_or(0);
    let n = exp + 1;

    if k <= n && n <= 21 {
        buf.push_str(&digits);
        for _ in 0..(n - k) {
            buf.push('0');
        }
    } else if 0 < n && n <= 21 {
        let split = usize::try_from(n).unwrap_or(0);
        buf.push_str(&digits[..split]);
        buf.push('.');
        buf.push_str(&digits[split..]);
    } else if -6 < n && n <= 0 {
        buf.push_str("0.");
        for _ in 0..(-n) {
            buf.push('0');
        }
        buf.push_str(&digits);
    } else {
        buf.push_str(&digits[..1]);
        if digits.len() > 1 {
            buf.push('.');
            buf.push_str(&digits[1..]);
        }
        buf.push('e');
        if exp >= 0 {
            buf.push('+');
        }
        let _ = write!(buf, "{exp}");
    }
}

fn write_state_markers(buf: &mut String, node: &StructuredNode) {
    let f = &node.flags;
    if f.checkable {
        if let Some(checked) = f.checked {
            buf.push_str(if checked { " Checked" } else { " Unchecked" });
        }
    }
    if f.selected == Some(true) {
        buf.push_str(" Selected");
    }
    if !f.enabled && is_actionable(node) {
        buf.push_str(" Disabled");
    }
    if let Some(range) = node.range {
        buf.push_str(" Value ");
        format_js_number(buf, range.current);
        buf.push_str(" (min ");
        format_js_number(buf, range.min);
        buf.push_str(", max ");
        format_js_number(buf, range.max);
        buf.push(')');
    }
}

#[inline]
fn escaped_utf16_len(s: &str) -> usize {
    s.chars()
        .map(|ch| match ch {
            '"' | '\\' | '\u{0008}' | '\u{000C}' | '\n' | '\r' | '\t' => 2,
            c if (c as u32) < 0x20 => 6,
            c => c.len_utf16(),
        })
        .sum()
}

fn json_escape_into(buf: &mut String, s: &str) {
    for ch in s.chars() {
        match ch {
            '"' => buf.push_str(r#"\""#),
            '\\' => buf.push_str(r"\\"),
            '\u{0008}' => buf.push_str(r"\b"),
            '\u{000C}' => buf.push_str(r"\f"),
            '\n' => buf.push_str(r"\n"),
            '\r' => buf.push_str(r"\r"),
            '\t' => buf.push_str(r"\t"),
            c if (c as u32) < 0x20 => {
                let _ = write!(buf, "\\u{:04x}", c as u32);
            }
            c => buf.push(c),
        }
    }
}

/// Splits the next token matching `/\[(?:REDACTED:[^\]]*|redacted \d+)\]|⟦\d+⟧|([\uE000-\uF8FF])\1|./gsu`.
fn next_redaction_token(s: &str) -> Option<(&str, &str)> {
    if s.is_empty() {
        return None;
    }

    if let Some(after) = s.strip_prefix("[REDACTED:") {
        if let Some(close) = after.find(']') {
            let end = "[REDACTED:".len() + close + 1;
            return Some((&s[..end], &s[end..]));
        }
    } else if let Some(after) = s.strip_prefix("[redacted ") {
        let digits = after
            .as_bytes()
            .iter()
            .take_while(|b| b.is_ascii_digit())
            .count();
        if digits > 0 && after.as_bytes().get(digits) == Some(&b']') {
            let end = "[redacted ".len() + digits + 1;
            return Some((&s[..end], &s[end..]));
        }
    } else if let Some(after) = s.strip_prefix('⟦') {
        let digits = after
            .as_bytes()
            .iter()
            .take_while(|b| b.is_ascii_digit())
            .count();
        if digits > 0 && after[digits..].starts_with('⟧') {
            let end = '⟦'.len_utf8() + digits + '⟧'.len_utf8();
            return Some((&s[..end], &s[end..]));
        }
    }

    let mut chars = s.chars();
    let first = chars.next()?;
    if ('\u{E000}'..='\u{F8FF}').contains(&first) && chars.next() == Some(first) {
        let end = first.len_utf8() * 2;
        return Some((&s[..end], &s[end..]));
    }

    let end = first.len_utf8();
    Some((&s[..end], &s[end..]))
}

fn write_shown_text_part(buf: &mut String, node: &StructuredNode, display: &str) {
    if display.is_empty() {
        return;
    }
    buf.push(' ');
    buf.push('"');

    let quoted_utf16_len = escaped_utf16_len(display) + 2;
    if !is_editable(node) || quoted_utf16_len <= EDITABLE_TEXT_LIMIT {
        json_escape_into(buf, display);
        buf.push('"');
        return;
    }

    let mut prefix_utf16_len = 0usize;
    let mut rest = display;
    while let Some((token, next)) = next_redaction_token(rest) {
        let token_utf16_len = escaped_utf16_len(token);
        if prefix_utf16_len + token_utf16_len + INCOMPLETE_UTF16_LEN + 2 > EDITABLE_TEXT_LIMIT {
            break;
        }
        json_escape_into(buf, token);
        prefix_utf16_len += token_utf16_len;
        rest = next;
    }
    buf.push_str(INCOMPLETE);
    buf.push('"');
}

#[inline]
fn write_indent(buf: &mut String, depth: usize) {
    for _ in 0..depth {
        buf.push_str("    ");
    }
}

fn write_id_attr(buf: &mut String, resource_id: Option<&str>) {
    if let Some(res) = resource_id {
        if !res.is_empty() {
            buf.push_str(" id=\"");
            buf.push_str(&sanitize_for_prompt(short_resource_id(res)));
            buf.push('"');
        }
    }
}

/// Computes the midpoint of two coordinates using JavaScript `Math.round((a + b) / 2)` semantics
/// (ties at `.5` round toward positive infinity).
#[inline]
#[must_use]
pub const fn js_round_midpoint(a: i64, b: i64) -> i64 {
    // INVARIANT: JS Math.round((a + b) / 2) rounds .5 toward +infinity, which equals
    // floor((a + b + 1) / 2) = (a + b + 1).div_euclid(2) for all integers.
    a.saturating_add(b).saturating_add(1).div_euclid(2)
}

fn format_line_default(buf: &mut String, node: &StructuredNode, prefix: &str, display: &str) {
    write_indent(buf, node.depth);
    buf.push_str(prefix);
    buf.push('<');
    buf.push_str(&sanitize_for_prompt(short_class_name(&node.class_name)));
    write_id_attr(buf, node.resource_id.as_deref());
    buf.push_str(" />");
    write_shown_text_part(buf, node, display);
    write_state_markers(buf, node);
    let b = &node.bounds;
    let _ = write!(buf, "  [{},{}][{},{}]", b.left, b.top, b.right, b.bottom);
}

fn format_line_compact(buf: &mut String, node: &StructuredNode, prefix: &str, display: &str) {
    if !prefix.is_empty() {
        buf.push_str(prefix);
        buf.push(' ');
    }
    buf.push_str(&sanitize_for_prompt(short_class_name(&node.class_name)));
    write_shown_text_part(buf, node, display);
    write_state_markers(buf, node);
    let cx = js_round_midpoint(i64::from(node.bounds.left), i64::from(node.bounds.right));
    let cy = js_round_midpoint(i64::from(node.bounds.top), i64::from(node.bounds.bottom));
    let _ = write!(buf, " @{cx},{cy}");
}

fn format_line_full(buf: &mut String, node: &StructuredNode, prefix: &str, display: &str) {
    write_indent(buf, node.depth);
    buf.push_str(prefix);
    buf.push('<');
    buf.push_str(&sanitize_for_prompt(short_class_name(&node.class_name)));
    write_id_attr(buf, node.resource_id.as_deref());
    buf.push_str(" class=\"");
    buf.push_str(&sanitize_for_prompt(&node.class_name));
    buf.push('"');
    let b = &node.bounds;
    let f = &node.flags;
    let _ = write!(
        buf,
        " bounds=\"[{},{}][{},{}]\" depth={} visibility=",
        b.left, b.top, b.right, b.bottom, node.depth,
    );
    format_js_number(buf, node.visibility_pct);
    let _ = write!(
        buf,
        " focused={} enabled={} clickable={} focusable={} checkable={} scrollable={} long_clickable={}",
        f.focused,
        f.enabled,
        f.clickable,
        f.focusable,
        f.checkable,
        f.scrollable,
        f.long_clickable,
    );
    if let Some(checked) = f.checked {
        let _ = write!(buf, " checked={checked}");
    }
    if let Some(selected) = f.selected {
        let _ = write!(buf, " selected={selected}");
    }
    if let Some(range) = node.range {
        buf.push_str(" range=");
        format_js_number(buf, range.current);
        buf.push('/');
        format_js_number(buf, range.min);
        buf.push('/');
        format_js_number(buf, range.max);
    }
    buf.push_str(" />");
    write_shown_text_part(buf, node, display);
}

/// Renders a UI node slice into an LLM-facing element tree string plus an interactive
/// index table for resolving `[N]` action targets.
#[must_use]
pub fn format_elements(nodes: &[StructuredNode], opts: &FormatOptions) -> FormatResult {
    let verbosity = opts.resolved_verbosity();
    let only = opts.resolved_only();
    let compact_filter = verbosity == Verbosity::Compact && only != OnlyFilter::Clickable;

    let mut interactive = Vec::new();
    let mut rendered_lines = String::with_capacity(nodes.len() * 64);
    let mut needs_legend = false;
    let mut prefix_buf = String::with_capacity(12);
    let mut line_count = 0usize;

    for node in nodes {
        if !matches_only(node, only) {
            continue;
        }
        if compact_filter && !is_interactive(node) {
            continue;
        }

        if line_count > 0 {
            rendered_lines.push('\n');
        }
        line_count += 1;

        let display = display_text(node);
        if !needs_legend && has_text_escapes(&display) {
            needs_legend = true;
        }

        prefix_buf.clear();
        if is_interactive(node) {
            let index = interactive.len() + 1;
            let _ = write!(prefix_buf, "[{index}]");
            interactive.push(InteractiveElement {
                index,
                bounds: node.bounds,
                stable_id: node.stable_id.clone(),
            });
        }

        match verbosity {
            Verbosity::Compact => {
                format_line_compact(&mut rendered_lines, node, &prefix_buf, &display);
            }
            Verbosity::Default => {
                format_line_default(&mut rendered_lines, node, &prefix_buf, &display);
            }
            Verbosity::Full => {
                format_line_full(&mut rendered_lines, node, &prefix_buf, &display);
            }
        }
    }

    let elements = if needs_legend {
        let mut with_legend = String::with_capacity(TEXT_LEGEND.len() + 1 + rendered_lines.len());
        with_legend.push_str(TEXT_LEGEND);
        if !rendered_lines.is_empty() {
            with_legend.push('\n');
            with_legend.push_str(&rendered_lines);
        }
        with_legend
    } else {
        rendered_lines
    };

    FormatResult {
        element_count: interactive.len(),
        elements,
        interactive,
    }
}
