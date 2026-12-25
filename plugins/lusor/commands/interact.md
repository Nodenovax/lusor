---
name: interact
description: Open a phone app screen and run a prompt, script, or direct actions on it across turns
argument-hint: <app://address> <prompt or task>
disable-model-invocation: true
---

# Lusor interact

Interact on: $ARGUMENTS

Follow the `phone-app-data` skill (and `phone-controls` for direct screen actions or watch-only live view when advertised):

1. If no target address or instruction was given, ask for the `app://` address (or existing session `id`) and what to do on that screen.
2. When starting a new session on a multi-phone workspace, pass the selected device's `id` from `lusor_list_phones` as `phone_id` (ask if ambiguous or busy; never silently switch phones). Do not pass `phone_id` on follow-up turns with `id`. Call `lusor_interact` with `url` or `id`, plus `prompt`, `code`, or `direct`, optional `formats`, and `wait_seconds: 50`. Do not add extra per-action screen reads.
3. If the turn is still running, check it by calling `lusor_interact` with only `id` and `wait_seconds: 50`. Never pass raw secrets in tool arguments and never use a watch-only live view for credential entry.
4. Return the turn's output and any requested Markdown, JSON, or screenshot without exposing unredacted sensitive fields, tokens, bearer live-view ticket URLs, internal widget metadata, signed or private media URLs, or raw errors. Call `lusor_interact_stop` once the user is done with the session.
