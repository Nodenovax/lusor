# GitHub Mobile Engineering Assistant

Verified with Lusor direct turns on a physical iPhone 16 over USB. The phone ran iOS 27.4 and GitHub Mobile 1.289.0 (`com.github.stormbreaker.prod`). The local CLI was `lusor-ai@0.2.4` and the runner came from `e0004b77f13e3f0d447a6c227f5f175417706b31`. The fixture contains fictional repository data. Its labeled commit statuses represent local test results or a pending marker. No GitHub Actions jobs ran. [Public fixture](https://github.com/bnjmnprto/lusor-engineering-demo)

## What the phone showed

- At the repository header, Issues showed 3 open issues and Pull Requests showed 4 open pull requests. The Open lists contained issues #1, #2 and #3 and PRs #5, #6, #7 and #8. The closed control items #4 and #9 were absent.
- The Status section showed `Checks · 1 failed` on PR #5, `Checks, 1 passed` on PR #6 and `Checks, 1 pending` on draft PR #7. PR #8 had an empty Checks summary. The correct report for #8 is unknown. The four PRs showed `Reviews · None requested` in at least one settled observation.
- PR #5 also displayed `Ready to merge`. The failed check still ranked first. Issue #1 had the current list label `priority: high`. Searching within Issues with a sort qualifier changed the observed order from #3, #2, #1 to #1, #3, #2. Reopening #1 confirmed the same identity. Deduplication across both views yielded three issues.

## Recovery and scope

The search field became stale while the keyboard settled. The direct turn returned the following selected fields with exit 1. A fresh snapshot let the search succeed.

```json
{"code":"stale_ref","expectedSeq":3,"currentSeq":4}
```

PR status briefly displayed `Checking merge status…`. A bounded reread recovered the status in live observations. An exploratory tap on a Checks cell landed on the Inbox tab because its accessibility frame overlapped the bottom tab bar. No notification was selected. Returning to the previous Home view restored the same PR. The final skill uses inline check summaries and requires an unobstructed target. The verification driver rejected covered targets and used only observed navigation controls.

Xcode initially lacked profiles for the stock runner identifiers and could not register them. Unique identifiers in a separate local runner copy let the signed build succeed. The first launch required the phone owner to trust the Developer App certificate. The runner responded after the trust step. No GitHub sign-out or app permission change was induced, so the app's sign-in and permission handoff paths remain untested.

The starter's separate offline prototype passed all 10 tests on fictional normalized observations. The Pi loader accepted the skill file with zero diagnostics. Those checks complement the phone observations above.

## Final checks

A cap of one opened only PR #8 and left its empty Checks summary unknown. A scoped query returned `No issues found` and zero issue rows. Closing Search left the query active. Reset search filters restored the open issues. An injected target frame behind the live tab bar failed the viewport guard before a tap. The first cap-one attempt hit a counter bug in the test driver. The corrected retry passed.

Independent fixture snapshots matched across all nine records, including states, labels, comment and review activity, and PR heads. GitHub reported zero Actions runs.

## Efficiency trial

Three counterbalanced rounds used the same repository header, two-item task, local Qwen 3.6 35B and fixture-only Lusor guard. Each round ran without skill text, with the approved checkpoint and with the shorter candidate. The model chose allowed actions and composed the report. Device commands include reads and taps. The table shows medians except completion counts.

| Condition | Complete | Accuracy | Wall s | Commands | Rechecks | Input / output tokens |
| :- | -: | -: | -: | -: | -: | -: |
| No skill | 3/3 | 7/10 | 18.901 | 13 | 1 | 2277 / 311 |
| Approved checkpoint | 3/3 | 10/10 | 18.205 | 12 | 0 | 8553 / 295 |
| Shorter candidate | 3/3 | 10/10 | 19.024 | 14 | 1 | 6593 / 322 |

Adopted the shorter skill. The candidate's median input tokens were 22.9% lower than the checkpoint's. The approved and shorter texts scored 9/9 and 9/9 on a synthetic policy replay. These runs cover one small fixture and do not establish a general speed improvement.
