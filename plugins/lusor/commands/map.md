---
name: map
description: List the known app:// screen addresses Lusor has mapped for a phone app
argument-hint: <app://app> [search words]
disable-model-invocation: true
---

# Lusor map

List known screens for: $ARGUMENTS

Follow the `phone-app-data` skill:

1. If no app was given, ask which app to map (for example `app://settings`).
2. Call `lusor_map` with `url` (and optional `search`, `limit`, and `phone_id` from a device's `id` in `lusor_list_phones` when targeting one platform). This is instant, read-only, and does not open the app on the phone.
3. Group and return the discovered `app://` addresses with their titles without exposing raw errors.
4. If no screens are mapped yet, tell the user the map is empty and offer to run `lusor_scrape` or a filtered `lusor_crawl` in the app to record its screens.
