//! Android `uiautomator` XML hierarchy parser.
//!
//! Converts raw XML from `uiautomator dump` into [`lusor_format::StructuredNode`]
//! values matching `@lusor/local`'s parser behavior, including single-quoted
//! attributes, XML entity decoding, visibility clipping, password redaction,
//! and Android 16 `drawing-order`.

use std::collections::HashMap;

use lusor_format::{Bounds, NodeFlags, StructuredNode};
use serde::{Deserialize, Serialize};

/// Screen dimensions in device pixels.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct ScreenSize {
    /// Display width in pixels.
    pub width: u32,
    /// Display height in pixels.
    pub height: u32,
}

impl ScreenSize {
    /// Creates a new screen size in pixels.
    #[must_use]
    pub const fn new(width: u32, height: u32) -> Self {
        Self { width, height }
    }
}

/// Output of a single-pass `uiautomator` XML hierarchy parse.
#[derive(Debug, Clone, PartialEq)]
pub struct ParsedHierarchy {
    /// Parsed visible accessibility nodes.
    pub nodes: Vec<StructuredNode>,
    /// Dominant visible foreground package name, if inferred.
    pub package_name: Option<String>,
    /// Display rotation (`0..=3`) reported on `<hierarchy rotation="...">`.
    pub rotation: u32,
    /// Effective display dimensions after accounting for rotation.
    pub screen: Option<ScreenSize>,
}

/// Decodes standard XML named entities and numeric character references.
#[must_use]
pub fn unescape_xml(value: &str) -> String {
    if !value.contains('&') {
        return value.to_string();
    }
    let bytes = value.as_bytes();
    let mut out = String::with_capacity(value.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'&' {
            if let Some(semi_rel) = bytes[i + 1..].iter().position(|&b| b == b';') {
                let entity = &value[i + 1..i + 1 + semi_rel];
                if let Some(decoded) = decode_entity(entity) {
                    out.push(decoded);
                    i += semi_rel + 2;
                    continue;
                }
            }
        }
        let Some(ch) = value[i..].chars().next() else {
            break;
        };
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

fn decode_entity(entity: &str) -> Option<char> {
    match entity {
        "amp" => Some('&'),
        "lt" => Some('<'),
        "gt" => Some('>'),
        "quot" => Some('"'),
        "apos" => Some('\''),
        _ => {
            let rest = entity.strip_prefix('#')?;
            let code = if let Some(hex) = rest.strip_prefix('x').or_else(|| rest.strip_prefix('X'))
            {
                if hex.is_empty() || !hex.bytes().all(|b| b.is_ascii_hexdigit()) {
                    return None;
                }
                u32::from_str_radix(hex, 16).ok()?
            } else {
                if rest.is_empty() || !rest.bytes().all(|b| b.is_ascii_digit()) {
                    return None;
                }
                rest.parse::<u32>().ok()?
            };
            char::from_u32(code)
        }
    }
}

/// Parses an Android bounds string formatted as `[left,top][right,bottom]`.
#[must_use]
pub fn parse_bounds(raw: &str) -> Option<Bounds> {
    let rest = raw.strip_prefix('[')?;
    let (first, second) = rest.split_once("][")?;
    let second = second.strip_suffix(']')?;
    let (left_str, top_str) = first.split_once(',')?;
    let (right_str, bottom_str) = second.split_once(',')?;
    Some(Bounds {
        left: left_str.parse().ok()?,
        top: top_str.parse().ok()?,
        right: right_str.parse().ok()?,
        bottom: bottom_str.parse().ok()?,
    })
}

fn visibility_pct(b: Bounds, screen: ScreenSize) -> u32 {
    let bw = i64::from(b.right) - i64::from(b.left);
    let bh = i64::from(b.bottom) - i64::from(b.top);
    let area = bw.saturating_mul(bh);
    let w = i64::from(b.right).min(i64::from(screen.width)) - i64::from(b.left).max(0);
    let h = i64::from(b.bottom).min(i64::from(screen.height)) - i64::from(b.top).max(0);
    if area <= 0 || w <= 0 || h <= 0 {
        return 0;
    }
    let pct = w.saturating_mul(h).saturating_mul(100) / area;
    u32::try_from(pct.clamp(0, 100)).unwrap_or(0)
}

#[derive(Debug)]
struct TagToken<'a> {
    name: &'a str,
    closing: bool,
    self_closing: bool,
    attrs_raw: &'a str,
}

fn is_attr_name_byte(b: u8) -> bool {
    b.is_ascii_alphanumeric() || matches!(b, b'_' | b':' | b'.' | b'-')
}

struct TagScanner<'a> {
    xml: &'a str,
    bytes: &'a [u8],
    pos: usize,
}

impl<'a> TagScanner<'a> {
    const fn new(xml: &'a str) -> Self {
        Self {
            xml,
            bytes: xml.as_bytes(),
            pos: 0,
        }
    }
}

impl<'a> Iterator for TagScanner<'a> {
    type Item = TagToken<'a>;

    fn next(&mut self) -> Option<Self::Item> {
        while self.pos < self.bytes.len() {
            let lt_rel = self.bytes[self.pos..].iter().position(|&b| b == b'<')?;
            let start = self.pos + lt_rel;
            let mut cursor = start + 1;
            if cursor >= self.bytes.len() {
                self.pos = self.bytes.len();
                return None;
            }

            if self.bytes[cursor] == b'?' || self.bytes[cursor] == b'!' {
                if let Some(gt_rel) = self.bytes[cursor..].iter().position(|&b| b == b'>') {
                    self.pos = cursor + gt_rel + 1;
                    continue;
                }
                self.pos = self.bytes.len();
                return None;
            }

            let closing = if self.bytes[cursor] == b'/' {
                cursor += 1;
                true
            } else {
                false
            };

            let name_start = cursor;
            while cursor < self.bytes.len() && is_attr_name_byte(self.bytes[cursor]) {
                cursor += 1;
            }
            let name = &self.xml[name_start..cursor];
            if name != "hierarchy" && name != "node" {
                self.pos = cursor.max(start + 1);
                continue;
            }

            let attrs_start = cursor;
            let mut quote: Option<u8> = None;
            let mut end = None;
            while cursor < self.bytes.len() {
                let b = self.bytes[cursor];
                if let Some(q) = quote {
                    if b == q {
                        quote = None;
                    }
                } else if b == b'"' || b == b'\'' {
                    quote = Some(b);
                } else if b == b'>' {
                    end = Some(cursor);
                    break;
                }
                cursor += 1;
            }

            let Some(gt_pos) = end else {
                self.pos = self.bytes.len();
                return None;
            };

            let mut attrs_end = gt_pos;
            let mut self_closing = false;
            if !closing {
                let trimmed_end = self.xml[attrs_start..attrs_end].trim_end();
                if let Some(stripped) = trimmed_end.strip_suffix('/') {
                    self_closing = true;
                    attrs_end = attrs_start + stripped.len();
                }
            }

            self.pos = gt_pos + 1;
            return Some(TagToken {
                name,
                closing,
                self_closing,
                attrs_raw: &self.xml[attrs_start..attrs_end],
            });
        }

        None
    }
}

fn visit_attributes<'a>(raw: &'a str, mut on_attr: impl FnMut(&'a str, &'a str)) {
    let bytes = raw.as_bytes();
    let mut i = 0;

    while i < bytes.len() {
        while i < bytes.len() && bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        if i >= bytes.len() {
            break;
        }
        let key_start = i;
        while i < bytes.len() && is_attr_name_byte(bytes[i]) {
            i += 1;
        }
        if i == key_start {
            i += 1;
            continue;
        }
        let key = &raw[key_start..i];
        while i < bytes.len() && bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        if i >= bytes.len() || bytes[i] != b'=' {
            continue;
        }
        i += 1;
        while i < bytes.len() && bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        if i >= bytes.len() {
            break;
        }
        let quote = bytes[i];
        if quote != b'"' && quote != b'\'' {
            continue;
        }
        i += 1;
        let val_start = i;
        while i < bytes.len() && bytes[i] != quote {
            i += 1;
        }
        if i >= bytes.len() {
            break;
        }
        on_attr(key, &raw[val_start..i]);
        i += 1;
    }
}

#[allow(clippy::struct_excessive_bools)]
#[derive(Default)]
struct RawNodeAttrs<'a> {
    bounds: Option<&'a str>,
    package: Option<&'a str>,
    class: Option<&'a str>,
    resource_id: Option<&'a str>,
    text: Option<&'a str>,
    content_desc: Option<&'a str>,
    drawing_order: Option<&'a str>,
    clickable: bool,
    focusable: bool,
    checkable: bool,
    scrollable: bool,
    long_clickable: bool,
    focused: bool,
    enabled: bool,
    checked: bool,
    selected: bool,
    password: bool,
}

impl<'a> RawNodeAttrs<'a> {
    fn parse(raw: &'a str) -> Self {
        let mut attrs = Self::default();
        visit_attributes(raw, |key, val| match key {
            "bounds" => attrs.bounds = Some(val),
            "package" => attrs.package = Some(val),
            "class" => attrs.class = Some(val),
            "resource-id" => attrs.resource_id = Some(val),
            "text" => attrs.text = Some(val),
            "content-desc" => attrs.content_desc = Some(val),
            "drawing-order" => attrs.drawing_order = Some(val),
            "clickable" => attrs.clickable = val == "true",
            "focusable" => attrs.focusable = val == "true",
            "checkable" => attrs.checkable = val == "true",
            "scrollable" => attrs.scrollable = val == "true",
            "long-clickable" => attrs.long_clickable = val == "true",
            "focused" => attrs.focused = val == "true",
            "enabled" => attrs.enabled = val == "true",
            "checked" => attrs.checked = val == "true",
            "selected" => attrs.selected = val == "true",
            "password" => attrs.password = val == "true",
            _ => {}
        });
        attrs
    }
}

fn decode_non_empty(raw: Option<&str>) -> Option<String> {
    let val = raw?;
    if val.is_empty() {
        return None;
    }
    let decoded = unescape_xml(val);
    (!decoded.is_empty()).then_some(decoded)
}

fn parse_rotation_attr(attrs_raw: &str) -> Option<u32> {
    let mut found = None;
    visit_attributes(attrs_raw, |key, val| {
        if key == "rotation" {
            found = unescape_xml(val).parse::<u32>().ok();
        }
    });
    found
}

/// Extracts the display rotation (`0..=3`) reported on `<hierarchy rotation="...">`.
#[must_use]
pub fn uiautomator_rotation(xml: &str) -> u32 {
    for token in TagScanner::new(xml) {
        if token.name == "hierarchy" && !token.closing {
            return parse_rotation_attr(token.attrs_raw).unwrap_or(0);
        }
    }
    0
}

fn resolve_dominant_package(
    counts: &HashMap<String, usize>,
    order: Vec<String>,
    system_ui_count: usize,
) -> Option<String> {
    let mut best: Option<String> = None;
    let mut best_count = 0usize;
    for pkg in order {
        if let Some(&count) = counts.get(&pkg) {
            if count > best_count {
                best = Some(pkg);
                best_count = count;
            }
        }
    }
    best.or_else(|| (system_ui_count > 0).then(|| "com.android.systemui".to_string()))
}

fn record_package(
    raw_pkg: Option<&str>,
    counts: &mut HashMap<String, usize>,
    order: &mut Vec<String>,
    system_ui_count: &mut usize,
) {
    let Some(raw) = raw_pkg else {
        return;
    };
    let decoded = unescape_xml(raw);
    let pkg = decoded.trim();
    if pkg.is_empty() || pkg == "android" {
        return;
    }
    if pkg == "com.android.systemui" {
        *system_ui_count += 1;
        return;
    }
    if let Some(count) = counts.get_mut(pkg) {
        *count += 1;
    } else {
        let owned = pkg.to_string();
        order.push(owned.clone());
        counts.insert(owned, 1);
    }
}

fn build_structured_node(
    index: usize,
    attrs: &RawNodeAttrs<'_>,
    bounds: Bounds,
    depth: usize,
    visible: u32,
    parent_kept: bool,
) -> StructuredNode {
    let password = attrs.password;
    let drawing_order = if parent_kept {
        attrs
            .drawing_order
            .and_then(|raw| unescape_xml(raw).parse::<u32>().ok())
            .filter(|&order_val| order_val > 0)
    } else {
        None
    };
    let class_name = decode_non_empty(attrs.class).unwrap_or_else(|| "unknown".to_string());

    StructuredNode {
        stable_id: format!("node_{index:03}"),
        class_name,
        resource_id: decode_non_empty(attrs.resource_id),
        text: if password {
            None
        } else {
            decode_non_empty(attrs.text)
        },
        content_desc: if password {
            None
        } else {
            decode_non_empty(attrs.content_desc)
        },
        bounds,
        depth,
        visibility_pct: f64::from(visible),
        flags: NodeFlags {
            clickable: attrs.clickable,
            focusable: attrs.focusable,
            checkable: attrs.checkable,
            scrollable: attrs.scrollable,
            long_clickable: attrs.long_clickable,
            focused: attrs.focused,
            enabled: attrs.enabled,
            checked: Some(attrs.checked),
            selected: Some(attrs.selected),
            password: password.then_some(true),
        },
        drawing_order,
        ..StructuredNode::default()
    }
}

fn parse_uiautomator_internal(
    xml: &str,
    screen_input: Option<ScreenSize>,
    apply_rotation: bool,
    collect_nodes: bool,
    collect_packages: bool,
) -> ParsedHierarchy {
    let mut rotation = 0u32;
    let mut saw_hierarchy = false;
    let mut screen = screen_input;
    let mut effective = screen.unwrap_or(ScreenSize::new(u32::MAX, u32::MAX));

    let mut nodes = Vec::new();
    let mut kept: Vec<bool> = Vec::new();
    let mut depth: isize = -1;
    let mut counts: HashMap<String, usize> = HashMap::new();
    let mut order: Vec<String> = Vec::new();
    let mut system_ui_count = 0usize;

    for token in TagScanner::new(xml) {
        if token.name == "hierarchy" {
            if apply_rotation && !token.closing && !saw_hierarchy {
                saw_hierarchy = true;
                rotation = parse_rotation_attr(token.attrs_raw).unwrap_or(0);
                screen = screen_input.map(|size| {
                    if rotation % 2 == 1 {
                        ScreenSize::new(size.height, size.width)
                    } else {
                        size
                    }
                });
                effective = screen.unwrap_or(ScreenSize::new(u32::MAX, u32::MAX));
            }
            continue;
        }

        if token.closing {
            depth -= 1;
            continue;
        }
        depth += 1;

        let attrs = RawNodeAttrs::parse(token.attrs_raw);
        let bounds = attrs
            .bounds
            .and_then(|raw| parse_bounds(&unescape_xml(raw)));
        let visible = bounds.map_or(0, |b| visibility_pct(b, effective));
        let is_kept = bounds.is_some() && visible > 0;

        if collect_nodes {
            if let Ok(u_depth) = usize::try_from(depth) {
                if u_depth >= kept.len() {
                    kept.resize(u_depth + 1, false);
                }
                kept[u_depth] = is_kept;
            }
        }

        if let Some(bounds) = bounds.filter(|_| visible > 0) {
            if collect_packages {
                record_package(attrs.package, &mut counts, &mut order, &mut system_ui_count);
            }

            if collect_nodes {
                let u_depth = usize::try_from(depth).unwrap_or(0);
                let parent_kept = u_depth > 0 && kept.get(u_depth - 1).copied().unwrap_or(false);
                nodes.push(build_structured_node(
                    nodes.len() + 1,
                    &attrs,
                    bounds,
                    u_depth,
                    visible,
                    parent_kept,
                ));
            }
        }

        if token.self_closing {
            depth -= 1;
        }
    }

    ParsedHierarchy {
        nodes,
        package_name: if collect_packages {
            resolve_dominant_package(&counts, order, system_ui_count)
        } else {
            None
        },
        rotation,
        screen,
    }
}

/// Parses an Android `uiautomator` XML hierarchy in a single pass, extracting rotation,
/// rotated screen size, visible [`StructuredNode`] items, and the dominant foreground package.
#[must_use]
pub fn parse_uiautomator_hierarchy(
    xml: &str,
    physical_screen: Option<ScreenSize>,
) -> ParsedHierarchy {
    parse_uiautomator_internal(xml, physical_screen, true, true, true)
}

/// Infers the dominant visible Android package name from a `uiautomator` XML dump.
#[must_use]
pub fn uiautomator_package(xml: &str, screen: ScreenSize) -> Option<String> {
    parse_uiautomator_internal(xml, Some(screen), false, false, true).package_name
}

/// Parses an Android `uiautomator` XML hierarchy into visible [`StructuredNode`] items.
#[must_use]
pub fn parse_uiautomator_xml(xml: &str, screen: ScreenSize) -> Vec<StructuredNode> {
    parse_uiautomator_internal(xml, Some(screen), false, true, false).nodes
}

#[cfg(test)]
mod tests {
    use super::*;
    use lusor_format::{format_elements, FormatOptions, Verbosity};

    #[test]
    fn parses_nested_layouts_and_formats_via_lusor_format() {
        let xml = r#"<?xml version='1.0' encoding='UTF-8' standalone='yes' ?>
<hierarchy rotation="0">
  <node index="0" text="" resource-id="" class="android.widget.FrameLayout" package="com.android.settings" content-desc="" checkable="false" checked="false" clickable="false" enabled="true" focusable="false" focused="false" scrollable="false" long-clickable="false" password="false" selected="false" bounds="[0,0][1080,2400]">
    <node index="0" text="Wi-Fi" resource-id="com.android.settings:id/title" class="android.widget.TextView" package="com.android.settings" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="false" scrollable="false" long-clickable="false" password="false" selected="false" bounds="[48,200][1032,320]" />
    <node index="1" text="Offscreen" resource-id="com.android.settings:id/hidden" class="android.widget.TextView" package="com.android.settings" content-desc="" clickable="true" enabled="true" bounds="[0,2500][1080,2600]" />
  </node>
</hierarchy>"#;

        let screen = ScreenSize::new(1080, 2400);
        let parsed = parse_uiautomator_hierarchy(xml, Some(screen));
        assert_eq!(parsed.rotation, 0);
        assert_eq!(parsed.screen, Some(screen));
        assert_eq!(parsed.package_name.as_deref(), Some("com.android.settings"));
        assert_eq!(parsed.nodes.len(), 2);
        assert_eq!(parsed.nodes, parse_uiautomator_xml(xml, screen));

        assert_eq!(parsed.nodes[0].stable_id, "node_001");
        assert_eq!(parsed.nodes[0].depth, 0);
        assert_eq!(parsed.nodes[1].stable_id, "node_002");
        assert_eq!(parsed.nodes[1].depth, 1);
        assert_eq!(parsed.nodes[1].text.as_deref(), Some("Wi-Fi"));
        assert_eq!(
            parsed.nodes[1].resource_id.as_deref(),
            Some("com.android.settings:id/title")
        );
        assert_eq!(
            parsed.nodes[1].visibility_pct.to_bits(),
            100.0_f64.to_bits()
        );
        assert_eq!(uiautomator_rotation(xml), 0);
        assert_eq!(
            uiautomator_package(xml, screen).as_deref(),
            Some("com.android.settings")
        );

        let formatted = format_elements(
            &parsed.nodes,
            &FormatOptions::new().with_verbosity(Verbosity::Compact),
        );
        assert_eq!(formatted.element_count, 1);
        assert_eq!(formatted.elements, "[1] TextView \"Wi-Fi\" @540,260");
    }

    #[test]
    fn single_pass_hierarchy_swaps_screen_on_odd_rotation() {
        let xml = r#"<hierarchy rotation="1">
  <node class="android.widget.Button" package="com.example.landscape" text="Landscape" clickable="true" enabled="true" bounds="[1800,100][2200,200]" />
</hierarchy>"#;
        let parsed = parse_uiautomator_hierarchy(xml, Some(ScreenSize::new(1080, 2400)));
        assert_eq!(parsed.rotation, 1);
        assert_eq!(parsed.screen, Some(ScreenSize::new(2400, 1080)));
        assert_eq!(parsed.nodes.len(), 1);
        assert_eq!(
            parsed.package_name.as_deref(),
            Some("com.example.landscape")
        );
    }

    #[test]
    fn parses_single_quoted_attributes_and_entities() {
        let xml = r"<hierarchy rotation='1'>
  <node class='android.widget.Button' text='Search &quot;Coffee&quot; &amp; Tea &apos;Hot&apos;' content-desc='Open &lt;Menu&gt; &#65;' clickable='true' enabled='true' bounds='[10,20][210,120]' />
</hierarchy>";

        let screen = ScreenSize::new(1080, 2400);
        assert_eq!(uiautomator_rotation(xml), 1);

        let nodes = parse_uiautomator_xml(xml, screen);
        assert_eq!(nodes.len(), 1);
        assert_eq!(
            nodes[0].text.as_deref(),
            Some("Search \"Coffee\" & Tea 'Hot'")
        );
        assert_eq!(nodes[0].content_desc.as_deref(), Some("Open <Menu> A"));
        assert_eq!(
            nodes[0].bounds,
            Bounds {
                left: 10,
                top: 20,
                right: 210,
                bottom: 120
            }
        );
    }

    #[test]
    fn parses_android_16_drawing_order_with_parent_guard() {
        let xml = r#"<hierarchy rotation="0">
  <node class="android.widget.FrameLayout" drawing-order="1" bounds="[0,0][1080,2400]">
    <node class="android.widget.Button" text="Bottom" drawing-order="2" clickable="true" enabled="true" bounds="[0,0][500,100]" />
    <node class="android.widget.Button" text="Top" drawing-order="5" clickable="true" enabled="true" bounds="[0,0][500,100]" />
    <node class="android.widget.Button" text="Zero" drawing-order="0" clickable="true" enabled="true" bounds="[0,100][500,200]" />
  </node>
  <node class="android.widget.FrameLayout" bounds="[0,0][0,0]">
    <node class="android.widget.Button" text="Orphan" drawing-order="3" clickable="true" enabled="true" bounds="[0,200][500,300]" />
  </node>
</hierarchy>"#;

        let nodes = parse_uiautomator_xml(xml, ScreenSize::new(1080, 2400));
        assert_eq!(nodes.len(), 5);
        assert_eq!(nodes[0].drawing_order, None);
        assert_eq!(nodes[1].drawing_order, Some(2));
        assert_eq!(nodes[2].drawing_order, Some(5));
        assert_eq!(nodes[3].drawing_order, None);
        assert_eq!(nodes[4].text.as_deref(), Some("Orphan"));
        assert_eq!(nodes[4].drawing_order, None);
    }

    #[test]
    fn parses_korean_hangul_text_and_numeric_entities() {
        let xml = r#"<hierarchy rotation="0">
  <node class="android.widget.LinearLayout" package="com.example.kr" bounds="[0,0][1080,2400]">
    <node class="android.widget.TextView" package="com.example.kr" text="설정" content-desc="와이파이 연결" clickable="true" enabled="true" bounds="[40,100][540,220]" />
    <node class="android.widget.Button" package="com.example.kr" text="&#xD55C;&#xAE00; &#44160;&#49353;" clickable="true" enabled="true" bounds="[40,240][540,360]" />
  </node>
</hierarchy>"#;

        let nodes = parse_uiautomator_xml(xml, ScreenSize::new(1080, 2400));
        assert_eq!(nodes.len(), 3);
        assert_eq!(nodes[1].text.as_deref(), Some("설정"));
        assert_eq!(nodes[1].content_desc.as_deref(), Some("와이파이 연결"));
        assert_eq!(nodes[2].text.as_deref(), Some("한글 검색"));
    }

    #[test]
    fn redacts_password_nodes() {
        let xml = r#"<hierarchy rotation="0">
  <node class="android.widget.EditText" text="s3cret" content-desc="PIN" password="true" clickable="true" focusable="true" enabled="true" bounds="[0,0][400,100]" />
</hierarchy>"#;

        let nodes = parse_uiautomator_xml(xml, ScreenSize::new(1080, 2400));
        assert_eq!(nodes.len(), 1);
        assert_eq!(nodes[0].text, None);
        assert_eq!(nodes[0].content_desc, None);
        assert_eq!(nodes[0].flags.password, Some(true));
    }
}
