# `lusor-format`

Rust formatter for Lusor UI structured-node payloads. It renders a phone accessibility-tree snapshot (`&[StructuredNode]`) as the element tree an LLM reads, with `[N]` indices on interactive nodes.

Output matches `@lusor/format` byte for byte across all verbosity tiers, filters, prompt sanitization rules, app identifier checks, keyboard keys, and app name lookups.

## Quick start

```rust
use lusor_format::{
    format_elements, Bounds, FormatOptions, NodeFlags, OnlyFilter, StructuredNode, Verbosity,
};

let nodes = vec![StructuredNode {
    stable_id: "node_001".to_string(),
    class_name: "android.widget.Button".to_string(),
    resource_id: Some("com.example.shop:id/buy".to_string()),
    text: Some("Buy".to_string()),
    content_desc: None,
    bounds: Bounds {
        left: 100,
        top: 200,
        right: 400,
        bottom: 300,
    },
    depth: 1,
    visibility_pct: 100.0,
    flags: NodeFlags {
        clickable: true,
        enabled: true,
        ..NodeFlags::default()
    },
    ..StructuredNode::default()
}];

let result = format_elements(&nodes, &FormatOptions::default());
assert_eq!(result.element_count, 1);

let compact = format_elements(
    &nodes,
    &FormatOptions::new()
        .with_verbosity(Verbosity::Compact)
        .with_only(OnlyFilter::Clickable),
);
assert_eq!(compact.elements, "[1] Button \"Buy\" @250,250");
```

## Features and exports

- `format_elements` and `STATE_MARKERS_SOURCE`: renders `Verbosity::Default`, `Verbosity::Compact`, and `Verbosity::Full` trees with 1-based `[N]` indices and JSON string escaping.
- `filter_by_type`, `is_interactive`, `is_actionable`, `is_editable`, and `EDITABLE_CLASS`: filters nodes by `OnlyFilter::All`, `OnlyFilter::Clickable`, `OnlyFilter::Focused`, or `OnlyFilter::Editable`.
- `sanitize_for_prompt`: neutralizes prompt envelope tags, escapes remaining `<`, and breaks common jailbreak phrases with zero-width spaces.
- `is_valid_app_id`, `APP_ID_MAX_LEN`, and `APP_ID_RE`: validates reverse-DNS Android package names and iOS bundle identifiers.
- `APP_NAMES`, `app_id_for`, `AppIds`, and `Platform`: resolves Lusor app names to Android and iOS identifiers.
- `PRESS_KEYS` and `PressKey`: canonical keyboard press keys.
- Wire types with `serde` support: `Bounds`, `NodeFlags`, `NodeRange`, `NodeRow`, `ScrollAxis`, `StructuredNode`, `Verbosity`, `OnlyFilter`, `FormatOptions`, `FormatResult`, `InteractiveElement`, and `DeviceClock`.

## Targets and testing

`lusor-format` depends only on `serde` at runtime (`serde_json` is a dev-dependency for parity tests and examples) and compiles cleanly for native targets and `wasm32-unknown-unknown`.

```bash
cargo test --jobs 2
cargo clippy --all-targets -- -D warnings
cargo check --target wasm32-unknown-unknown --jobs 2
```

## License

MIT. See [LICENSE](./LICENSE).
