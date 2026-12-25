---
name: notion
author: GtaV121VatG
description: Search for an existing page in the Notion Android app and read its contents.
keywords:
  - notion
  - search
  - pages
  - notes
platform: android
app_package: notion.id
---

# Notion Android Page Search

## Purpose

Find an existing Notion page using the Android app, verify that it is the intended result, and read its contents without modifying the workspace.

## Workflow

1. Open Notion and locate the Search control.
2. Tap Search to open the search interface.
3. Enter the page title or relevant keywords.
4. Review the results and distinguish pages from database entries.
5. Check the page title and workspace location before opening a result.
6. If multiple results could match, ask the user to clarify.
7. Open the intended page.
8. Read the visible page title and content.
9. If the page contains a database, identify its current view and distinguish database entries from ordinary page content.
10. Report the result without making changes.

## Android interface observations

- The inspected app version was 0.6.4499.
- The app package is `notion.id`.
- The page interface exposes accessibility labels such as `Back`, `Share`, `Actions`, `Search`, and `Filter and Sort`.
- Some interface elements are rendered inside a WebView.

## Safety

- Do not open a similarly named page without checking its title and location.
- Do not edit, delete, archive, or share content during a read-only search.
- Do not expose private workspace information unnecessarily.
- Report when a page cannot be identified or accessed.
