# Notion Android Skill Notes

## Scope

This submission focuses on one workflow: searching for an existing Notion page and reading its contents.

## Test environment

- Platform: Android emulator
- Emulator device profile: Medium Phone API
- App: Notion
- Package: `notion.id`
- Version name: `0.6.4499`
- Version code: `10499`
- Inspection method: Android UI Automator using `adb shell uiautomator dump`

## Observed interface

The workspace screen displayed a Search icon, a New page control, and a list of recent and private pages.

After searching, the interface displayed a Search heading, an Ask AI option, a Results section, matching pages, and a search field.

Opening a result displayed its page title, workspace location, and page contents.

The inspected page contained a database with a `To Do` view. Other visible controls included:

- `Back`
- `Share`
- `Actions`
- `Search`
- `Filter and Sort`
- `Settings`
- `More add options`
- `New page`

## Accessibility and hierarchy observations

The UI hierarchy exposed the package name `notion.id`.

The workspace toolbar included these resource IDs:

- `floating-toolbar.search-button`
- `floating-toolbar.agent-button`
- `floating-toolbar.create-button`

The toolbar controls inspected had empty content descriptions, although some visible text labels were available separately.

Much of the application interface was exposed through an Android WebView. The hierarchy therefore did not provide traditional native Android nodes for every visible control.

## Observed challenges

- Search results can include both pages and database entries.
- Similar result names make it important to verify the page title and workspace location.
- Some controls are exposed through accessibility descriptions rather than visible text.
- WebView content is not always represented as individual native Android elements in the UI hierarchy.

## Verification status

The Notion Android application was opened and inspected using an Android emulator. Screenshots and UI Automator output were used to document the visible interface.

This submission documents an inspected workflow. It does not claim that the complete workflow has been independently tested through Lusor agent execution.
