// Only refs from the current snapshot can be tapped.
const byId = (screen, id) => screen.elements.filter(el => el.res.endsWith(':id/' + id));
const usable = el => el.clickable && el.enabled;

function one(items, id) {
  if (items.length !== 1) throw new Error('Expected one ' + id + ', found ' + items.length);
  return items[0];
}

// The UI tree is flat. Pair a button with the label under its vertical
// midpoint, even when a screen reader visits the button before the label.
function rowAction(screen, labelId, matches, actionId) {
  const labels = byId(screen, labelId).filter(matches);
  const pairs = [];
  for (const button of byId(screen, actionId).filter(usable)) {
    const y = (button.bounds[1] + button.bounds[3]) / 2;
    for (const label of labels) {
      if (label.bounds[1] <= y && y < label.bounds[3]) pairs.push({ label, button });
    }
  }
  return one(pairs, actionId);
}

export function release(device, { job, room }) {
  let screen = device.read();
  function tap(button) {
    device.tap(screen.seq, button.ref);
    screen = device.read();
  }
  const press = id => tap(one(byId(screen, id).filter(usable), id));
  const value = id => one(byId(screen, id), id).text;

  function verify(expected) {
    for (const [id, text] of Object.entries(expected)) {
      if (value(id) !== text) throw new Error(id + ' mismatch');
    }
  }

  tap(rowAction(screen, 'job', el => el.desc === 'Job ' + job, 'open').button);
  verify({ job_id: job });
  const choice = rowAction(screen, 'printer', el => el.desc === room, 'choose');
  const printer = choice.label.text;
  tap(choice.button);

  const order = { job_id: job, destination: printer, copies: '1' };
  verify(order);
  press('release');

  // A timeout says nothing about whether the printer received the job.
  // Only check the original attempt. Never send a second print command.
  verify({ job_id: job });
  press('check');
  verify({ ...order, status: 'Printed' });
  const receipt = value('receipt').trim();
  if (!receipt) throw new Error('Missing receipt');
  return { job, printer, receipt };
}
