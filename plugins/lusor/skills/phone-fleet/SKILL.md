---
name: phone-fleet
description: Use when selecting among multiple phones, checking fleet health or busy queues, starting or stopping an entitled cloud phone, managing cloud phone wipes or removals, searching or installing supported free apps, or cleaning up active tasks across devices.
---

# Phone fleet, lifecycle, and app inventory

Use this skill to inspect workspace phones, keep target selection explicit, track device task queues, manage supported free apps, and stop entitled cloud phones cleanly. It works on its own without other Lusor skills.

## Check advertised tools first

- **Default shipped tools:** `lusor_list_phones`, `lusor_get_phone`, `lusor_check_connection`, `lusor_agent_status`, `lusor_stop`, and `lusor_interact_stop`. On API-key connections only (informational), `lusor_add_phone`, `lusor_remove_phone`, `lusor_wipe_phone`, `lusor_install_app`, and `lusor_list_app_installs` are also advertised; OAuth connections refuse them.
- **Optional preview tools (call only if advertised):** `lusor_capabilities`, `lusor_fleet_status`, `lusor_account_entitlements`, `lusor_start_phone`, `lusor_stop_phone`, `lusor_search_apps`, `lusor_list_apps`, and `lusor_stop_tasks`. Inspect each tool's advertised schema first and never invent arguments.
- **No-tool or denied handoff:** If required fleet tools are absent or denied, stop and direct the user to Phones in [app.lusor.ai](https://app.lusor.ai) (or to connect and sign in to the Lusor MCP server in their client).

## Inspect phones and keep target selection explicit

1. Call `lusor_list_phones` (or `lusor_fleet_status` if advertised) to read each device's `id`, `name`, `platform`, `type` (`own` or `cloud`), `online`, `status`, and `task_id`. Call `lusor_get_phone({ phone_id })` for full details on one phone. Pass a device's `id` as `phone_id` only on tools that accept `phone_id`.
2. If an existing phone is offline, paused, setting up, or route-unavailable, call `lusor_check_connection({ phone_id })` (read-only). Never re-pair an existing phone with `lusor_connect_phone`.
3. **Never silently substitute a busy or ambiguous phone.** Keep the user's selected target phone. If multiple phones match and the target is ambiguous, list the matching phones (`name`, `platform`, `id`, `status`) and ask the user to choose. If the selected phone is busy, call `lusor_agent_status({ phone_id })` to inspect its active task and ask the user whether to wait or switch to a specific idle phone.
4. **Never stop another user's task.** Never call `lusor_stop({ id })` (or `lusor_stop_tasks` if advertised) on a task owned by another user or workflow, and get explicit user confirmation before stopping any running task.

## Entitled cloud phone start, stop, and destructive boundaries

- **Existing iPhone access only.** Paired personal iPhones and existing Cloud iPhones operate only under existing terms. Never offer, attempt, or fall back to a timed iPhone start, timed iPhone pricing, or a purchase fallback.
- **Entitled timed Cloud Android start (`lusor_start_phone`, only if advertised):** Check entitlement and limits first (`lusor_account_entitlements` if advertised), inspect `lusor_start_phone`'s schema, show the exact preview and limits, and wait for explicit user confirmation. If blocked, absent, or denied, stop and direct the user to [app.lusor.ai](https://app.lusor.ai) with no purchase fallback and no user-action substitute.
- **Stop or release an entitled cloud phone (`lusor_stop_phone`, only if advertised):** Confirm no wanted task is still running, then stop or release cleanly. If `lusor_stop_phone` is absent or denied, direct the user to Phones in [app.lusor.ai](https://app.lusor.ai).
- **No purchases and no destructive routing for starts or stops.** Never instruct or initiate phone purchases via `lusor_add_phone` or `lusor_api_call`, and never route cloud-phone starts or stops to `lusor_add_phone`, `lusor_remove_phone`, or `lusor_wipe_phone`. Only if the user explicitly asks to remove or wipe an existing cloud phone and the API-key tool is advertised, follow its mandatory two-step confirmation (`confirm_preview_id` after quote review for `lusor_remove_phone`; exact `confirm_phone_name` typed by the user for `lusor_wipe_phone`) and never bypass confirmation via `lusor_api_call`.

## Supported free apps and incomplete catalogs

- Call `lusor_list_apps` or `lusor_search_apps` only when advertised after inspecting their schemas.
- **Handle incomplete catalogs explicitly:** If `lusor_search_apps` or `lusor_list_apps` is advertised without `lusor_install_app`, you can search or list only and cannot run catalog installs. State that clearly; on own phones where `lusor_agent` is available, offer a free App Store or Google Play install through `lusor_agent`, otherwise direct the user to [app.lusor.ai](https://app.lusor.ai).
- When `lusor_install_app` is advertised on a cloud phone, pass `phone_id` and `apps` for free supported catalog apps (Cloud iPhone accepts one app per call; Cloud Android accepts up to 24), then follow progress with `lusor_list_app_installs({ phone_id })` (which tracks `batch_id` or `install_id`, not a task `id`). Never buy paid apps.

## Progress, retries, and cleanup

- Follow each task by its returned `id` and never start duplicate tasks after an uncertain start; inspect `lusor_agent_status({ phone_id })` first.
- Never poll `lusor_screenshot` or `lusor_screen_state` on busy phones, and do not add extra per-action reads.
- Close finished interact sessions with `lusor_interact_stop({ id })`. Honor all workspace, organization, platform, and device permission refusals, and summarize results without raw errors, tokens, or signed or private media URLs.
