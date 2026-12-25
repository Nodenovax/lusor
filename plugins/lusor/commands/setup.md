---
name: setup
description: Connect your Lusor account, verify your phones, and check that the Lusor MCP tools respond
disable-model-invocation: true
---

# Lusor setup

This plugin connects to Lusor's hosted MCP server (`https://mcp.lusor.ai/mcp`). It needs no local CLI and no API key pasted in chat.

1. Check whether the `lusor_*` MCP tools are available in this session. If they are, call `lusor_check_connection` (read-only, free) first to verify authentication and inspect paired phone status.
2. If the tools are missing or the call reports an authentication error, tell the user to open their client's Lusor MCP sign-in flow (for example the Connectors tab in Claude, or `/mcp` in Claude Code to select `lusor` and choose Authenticate) to sign in through the browser, then retry setup. Never ask the user to paste an API key or password into chat.
3. If `lusor_check_connection` shows an already-paired phone that is offline, paused, busy, or route-unavailable, follow the `phone-setup` skill. Report the API-verified findings separately from the manual on-phone checks, and never re-pair an existing offline or paused phone with `lusor_connect_phone`.
4. Only if no phone is paired yet for the user's platform, follow `phone-setup` to ask whether they want to connect an iPhone or Android, then call `lusor_connect_phone` with `platform: "iphone"` or `"android"` and guide them through the steps until the phone shows online.
5. Once at least one phone is connected and ready, list each connected phone's name and `id` (without exposing tokens or raw errors). Tell the user that plain requests work in every client, and clients that support plugin slash commands also provide `/lusor:agent`, `/lusor:scrape`, `/lusor:map`, `/lusor:crawl`, and `/lusor:interact`.
