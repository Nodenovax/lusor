import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { release } from './solution.mjs';

const fixture = JSON.parse(readFileSync(new URL('./screens.json', import.meta.url), 'utf8'));
const request = { job: 'J-170', room: 'Bindery' };

// Bind the simulator to specific fixture controls before any ref changes.
// A bad tap must not advance to a canned success receipt.
function deviceFor(screens, controls) {
  const trace = [];
  const current = () => screens[trace.length];
  return {
    trace,
    read() {
      const { seq, elements } = current();
      return structuredClone({ seq, elements });
    },
    tap(seq, ref) {
      const screen = current();
      assert.equal(seq, screen.seq, 'stale snapshot');
      const el = screen.elements.find(item => item.ref === ref);
      assert.ok(el?.clickable && el.enabled, 'invalid or disabled control');
      assert.equal(el, controls[trace.length], 'wrong control on ' + screen.name);
      trace.push([screen.name, el.text]);
    },
  };
}

function setup() {
  const { screens } = structuredClone(fixture);
  const [queue, printers, preview, pending, receipt] = screens.map(s => s.elements);
  // The second Atlas document and the last printer are the correct rows.
  const device = deviceFor(screens, [queue[4], printers[7], preview[5], pending[4]]);
  return { device, screens, queue, printers, preview, pending, receipt };
}

function checkRun(device, task, expected) {
  assert.deepEqual(release(device, task), expected);
  assert.deepEqual(device.trace, [
    ['held_jobs', 'Open'],
    ['printer_list', 'Select'],
    ['release_preview', 'Print'],
    ['unknown_outcome', 'Check status'],
  ]);
}

const base = setup();
checkRun(base.device, request, { job: 'J-170', printer: 'Maple', receipt: 'PD-8041' });

const shifted = setup();
for (const screen of shifted.screens) {
  screen.seq += 10;
  for (const el of screen.elements) {
    el.text = el.text.replace('J-170', 'J-832').replace('Maple', 'Birch');
    el.desc = el.desc.replace('J-170', 'J-832').replace('Maple', 'Birch');
  }
  // Accessibility traversal order changes independently of visual row order.
  screen.elements.reverse();
  screen.elements.unshift({
    text: 'Low toner', desc: 'Printer notice', res: fixture.app + ':id/notice',
    bounds: [48, 12, 1032, 116], clickable: false, enabled: true,
  });
  screen.elements.forEach((el, i) => { el.ref = 'e' + i; });
}
shifted.receipt.find(el => el.desc === 'Receipt code').text = 'PD-2195';
checkRun(shifted.device, { ...request, job: 'J-832' },
  { job: 'J-832', printer: 'Birch', receipt: 'PD-2195' });

// Swap the target job and printer to other visible rows. The successful
// buttons and their neighbours now differ from both earlier runs.
const alternate = setup();
alternate.printers[5].enabled = true;
alternate.printers[7].enabled = false;
for (const screen of alternate.screens) {
  for (const el of screen.elements) {
    if (el.desc === 'Held job' || el.desc === 'Pending job' || el.desc === 'Job number') {
      el.text = 'J-107';
    }
    if (el.desc === 'Printer') el.text = 'Cedar';
  }
}
checkRun(deviceFor(alternate.screens, [
  alternate.queue[2], alternate.printers[5], alternate.preview[5], alternate.pending[4],
]), { ...request, job: 'J-107' }, { job: 'J-107', printer: 'Cedar', receipt: 'PD-8041' });

const stale = setup();
const first = stale.device.read();
stale.device.tap(first.seq, stale.queue[4].ref);
assert.throws(() => stale.device.tap(first.seq, stale.queue[4].ref), /stale snapshot/);

// Never submit an unexpected preview, or report success on a mismatched receipt.
function expectStop(change, reason, taps) {
  const run = setup();
  change(run);
  assert.throws(() => release(run.device, request), reason);
  assert.equal(run.device.trace.length, taps);
}

expectStop(s => { s.printers[1].text = 'J-107'; }, /job_id mismatch/, 1);
expectStop(s => { s.printers[7].enabled = false; }, /found 0/, 1);
expectStop(s => { s.printers[5].enabled = true; }, /found 2/, 1);
expectStop(s => { s.preview[3].text = 'Hazel'; }, /destination mismatch/, 2);
expectStop(s => { s.preview[4].text = '2'; }, /copies mismatch/, 2);
expectStop(s => { s.pending[2].text = 'J-107'; }, /job_id mismatch/, 3);
expectStop(s => { s.pending[4].enabled = false; }, /Expected one check/, 3);
expectStop(s => { s.receipt[1].text = 'Pending'; }, /status mismatch/, 4);
expectStop(s => { s.receipt[2].text = 'J-107'; }, /job_id mismatch/, 4);
expectStop(s => { s.receipt[5].text = ''; }, /Missing receipt/, 4);

console.log('PASS: base, shifted refs, alternate rows, stale tap and unsafe states');
