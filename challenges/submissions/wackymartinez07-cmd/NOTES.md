# StayBook debugging notes

1. The first dollar amount can be a promotion or a nightly rate. Read the three-night subtotal and taxes by resource ID, add them, then compare the sum with the confirmed charge.
2. The Plus sheet intercepted every tap. Dismiss it with “Not now” when present and check each tap result before continuing.
3. Applying the filter changes the snapshot and element references. Each successful tap returns a fresh snapshot to the caller. Resolve the hotel there after checking that free cancellation is active.
4. The sold-out room appears first. Require exactly one enabled, clickable Book control and stop if the choice is ambiguous.

The parser expects the fixture's whole-dollar USD amounts and English date labels. Run from the repository root:

```sh
python3 challenges/mobile-agent-debug/check.py challenges/submissions/wackymartinez07-cmd/solution.py
```

AI disclosure: OpenAI Codex generated the implementation and these notes and ran the offline verifier.
