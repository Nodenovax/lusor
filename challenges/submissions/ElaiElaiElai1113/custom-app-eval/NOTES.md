# PaperDock · release a held print job

A printer can accept a job even if the phone never receives its reply.
The goal is to print one copy of a particular job in the requested room
and return its ID, printer and receipt. All five Android snapshots and
all document, room, printer and receipt data are fictional.

## Walking the flow

1. **Queue.** Two documents have the same filename and identical Open
   buttons. Match the requested job ID in the accessibility description.
2. **Printers.** One enabled printer is in the wrong room. One in the
   requested room is disabled. Match the room and require exactly one
   enabled Select button. In these flat, non-overlapping rows the button
   midpoint falls inside its label's vertical span.
3. **Preview.** Check the job, printer and copy count before tapping Print.
4. **Timeout.** Verify the pending job and tap Check status. Never retry
   Print. If the status control is unavailable, stop for manual review.
5. **History.** Require the original order, a Printed status and a nonempty
   receipt before reporting success.

The traps are `duplicate_label`, `disabled_control` and `stale_ref`.
Each tap consumes the current sequence and ref. The simulator rejects stale
sequences and wrong controls. The agent reads a fresh tree after every tap.

## Run

From this folder, run `node test.mjs` with Node 18+ and no dependencies.
The test binds the simulator to the intended controls before changing refs.
The shifted run inserts a notice on every screen, reverses traversal order,
renumbers refs, changes sequence numbers and substitutes the job, printer
and receipt. A third run moves the valid actions to other rows. Negative
tests check the exact step where an unsafe or inconclusive run must stop.

This is an offline evaluation of a lost reply. It does not connect to a
printer or establish exactly-once delivery on a network.
