---
name: agent
description: Run an autonomous multi-step task on a phone with Lusor's phone agent
argument-hint: <task description>
disable-model-invocation: true
---

# Lusor agent

Run on the phone: $ARGUMENTS

Follow the `phone-tasks` skill:

1. If no task was given, ask the user what the phone agent should do.
2. Call `lusor_list_phones` and pass the chosen device's `id` as `phone_id`. Never silently switch away from a busy or ambiguous phone, and never stop another user's task; ask the user how to proceed. If an existing phone is offline, paused, or unavailable, call `lusor_check_connection` (read-only) instead of re-pairing. Only guide first-time pairing with `lusor_connect_phone` when no phone is paired yet.
3. Call `lusor_agent` with a self-contained prompt naming the app, the goal, any stopping boundary, and what to report back, with `wait_seconds: 50`.
4. If the task is still running, poll with `lusor_agent_status` (`id` and `wait_seconds: 50`, without `phone_id`). Never start the same task a second time and never poll screenshots while it runs. If the start returned success without an `id`, call `lusor_agent_status` with `phone_id` and no `id` to locate it.
5. If status is `awaiting_human`, show the agent's question. Pass non-secret answers with `lusor_agent_reply`. If the question asks for a password, passcode, payment detail, or verification code, direct the user to enter it in the Lusor app (never in chat, tool arguments, or a watch-only live view).
6. Summarize the final answer and recording status (from `recording`) without exposing unredacted sensitive fields, tokens, bearer live-view ticket URLs, internal widget metadata, signed or private media URLs, or raw errors. Direct the user to `https://app.lusor.ai` (or open Lusor) to review recordings.
