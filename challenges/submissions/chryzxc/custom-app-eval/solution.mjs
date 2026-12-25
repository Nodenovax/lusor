function one(screen, resource, description) {
  const matches = screen.elements.filter(e => e.res === resource &&
    (description === undefined || e.desc === description));
  if (matches.length > 1) throw Error(`ambiguous ${resource}`);
  return matches[0];
}

function rate(screen) {
  const match = /^\$(\d+)\.(\d{2})\/kWh$/.exec(one(screen, "rate")?.text);
  if (!match) throw Error("invalid rate");
  const cents = Number(match[1] + match[2]);
  if (!Number.isSafeInteger(cents)) throw Error("invalid rate");
  return cents;
}

export function charge(device, port, maxCents) {
  if (!port?.trim() || !Number.isSafeInteger(maxCents) || maxCents < 0) {
    throw Error("invalid connector or budget");
  }
  let screen = device.read();
  function tap(button) {
    if (!button?.clickable || !button.enabled) throw Error("unavailable control");
    device.tap(screen.seq, button.ref);
    screen = device.read();
  }

  if (one(screen, "offer")) tap(one(screen, "dismiss"));
  const target = () => one(screen, "select", port);
  if (!target() && one(screen, "next")) tap(one(screen, "next"));
  if (!target()?.enabled && one(screen, "refresh")) tap(one(screen, "refresh"));
  if (!target()?.enabled) throw Error("connector unavailable");
  const quote = rate(screen);
  if (quote > maxCents) throw Error("over budget");
  tap(target());

  if (one(screen, "port")?.text !== port) throw Error("connector changed");
  const cents = rate(screen);
  if (cents > quote) throw Error("rate increased");
  const start = one(screen, "start");
  if (!start?.clickable || !start.enabled) throw Error("start unavailable");

  // Once Start is attempted, even a failed read must not trigger a retry.
  try {
    device.tap(screen.seq, start.ref);
    const receipt = device.read();
    const session = one(receipt, "session")?.text.trim();
    if (session && one(receipt, "status")?.text === "Charging" &&
        one(receipt, "port")?.text === port && rate(receipt) === cents) {
      return { port, cents, session };
    }
  } catch (cause) {
    throw Error("session unconfirmed", { cause });
  }
  throw Error("session unconfirmed");
}
