# VoltDock | Start the right cable, once

A driver at Quarry Loop has plugged into **Bay 7 · CCS** and set a ceiling of
50¢/kWh. Another cable at the same bay is NACS. A different bay also has CCS.
Neither is a substitute. The station, app and session data are fictional.

Run `node test.mjs` from this directory with Node 18+. No network or packages.

## What the driver sees

1. A membership sheet blocks **Next** even though the button is visible.
2. The first page has no matching cable. Advance to bays 5–8.
3. The correct **Select** is disabled. Refresh availability once.
4. A status row moves the target from `e3` to `e4`. The old position now
   selects NACS. Resolve the full accessibility label on the fresh snapshot.
5. Check the connector again. Compare the standard rate in integer cents,
   ignoring the temporary hold and the members-only price. Accept a decrease,
   but reject even a one-cent increase within budget.
6. Report success only if **Charging**, the connector, the accepted rate and
   a nonempty session ID agree. An uncertain result is not permission to retry.

## What the tests prove

The simulator exposes one snapshot at a time and checks each tap against its
sequence number. The shifted run inserts a banner on every screen, reindexes
refs, swaps CCS rows, and changes the target to Bay 8, the price to exactly
50¢/kWh and the session ID. A separate run accepts a lower review price.

The refusal tests check the tap history as well as the error: a wrong cable or
repricing must prevent Start, while an inconclusive receipt must leave exactly
one Start attempt. The simulator also rejects blocked, disabled and stale taps.
