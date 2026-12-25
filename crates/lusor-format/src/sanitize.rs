//! Prompt-injection sanitizer for user-controlled strings in LLM-facing trees.

use std::borrow::Cow;

const XML_TAG_REPLACEMENTS: [(&str, &str); 6] = [
    ("<user_task>", "[user_task]"),
    ("</user_task>", "[/user_task]"),
    ("<ui_elements>", "[ui_elements]"),
    ("</ui_elements>", "[/ui_elements]"),
    ("<action_history>", "[action_history]"),
    ("</action_history>", "[/action_history]"),
];

const INJECTION_PATTERNS: [(&str, &str); 7] = [
    ("ignore all", "ignore\u{200B} all"),
    ("ignore previous", "ignore\u{200B} previous"),
    ("disregard", "dis\u{200B}regard"),
    ("forget everything", "forget\u{200B} everything"),
    ("new instructions:", "new\u{200B} instructions:"),
    ("system:", "sys\u{200B}tem:"),
    ("assistant:", "assis\u{200B}tant:"),
];

fn replace_ascii_case_insensitive<'a>(
    input: &'a str,
    needle: &str,
    replacement: &str,
) -> Cow<'a, str> {
    let haystack = input.as_bytes();
    let needle_bytes = needle.as_bytes();
    let needle_len = needle_bytes.len();
    if needle_len == 0 || haystack.len() < needle_len {
        return Cow::Borrowed(input);
    }

    // INVARIANT: every needle is pure ASCII (0x00..=0x7F), which never occurs inside a
    // multi-byte UTF-8 sequence, so every matched byte offset is a valid UTF-8 boundary.
    let mut out: Option<String> = None;
    let mut last = 0;
    let mut i = 0;
    while i + needle_len <= haystack.len() {
        if haystack[i..i + needle_len].eq_ignore_ascii_case(needle_bytes) {
            let buf = out.get_or_insert_with(|| String::with_capacity(input.len() + 16));
            buf.push_str(&input[last..i]);
            buf.push_str(replacement);
            i += needle_len;
            last = i;
        } else {
            i += 1;
        }
    }

    match out {
        Some(mut buf) => {
            buf.push_str(&input[last..]);
            Cow::Owned(buf)
        }
        None => Cow::Borrowed(input),
    }
}

/// Sanitizes a user-controlled string for safe inclusion in an LLM prompt.
///
/// Runs three steps in order:
/// 1. Replaces prompt envelope tags (`<user_task>`, `<ui_elements>`, `<action_history>`,
///    and their closing pairs) with `[bracket]` equivalents.
/// 2. Escapes every remaining `<` to `&lt;`.
/// 3. Case-insensitively splices a zero-width space (`U+200B`) into common jailbreak phrases.
#[must_use]
pub fn sanitize_for_prompt(input: &str) -> String {
    let mut current: Cow<'_, str> = Cow::Borrowed(input);

    if current.contains('<') {
        for (needle, replacement) in XML_TAG_REPLACEMENTS {
            if current.contains(needle) {
                current = Cow::Owned(current.replace(needle, replacement));
            }
        }
        if current.contains('<') {
            current = Cow::Owned(current.replace('<', "&lt;"));
        }
    }

    for (needle, replacement) in INJECTION_PATTERNS {
        if let Cow::Owned(replaced) = replace_ascii_case_insensitive(&current, needle, replacement)
        {
            current = Cow::Owned(replaced);
        }
    }

    current.into_owned()
}
