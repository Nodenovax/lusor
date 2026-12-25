export function makeDevice(screens) {
  let i = 0;
  return {
    snapshot: () => screens[i].elements,
    tap(ref, expectedRes) {
      const el = screens[i].elements.find((e) => e.ref === ref);
      if (!el || el.res !== expectedRes) throw new Error("stale ref");
      if (!el.enabled || !el.clickable) throw new Error("cannot tap");
      i++;
    },
  };
}

function tapByRes(device, res) {
  const el = device
    .snapshot()
    .find((e) => e.res === res && e.enabled && e.clickable);
  if (!el) throw new Error(`not found: ${res}`);
  device.tap(el.ref, res);
}

function read(device, res) {
  const el = device.snapshot().find((e) => e.res === res);
  if (!el) throw new Error(`not found: ${res}`);
  return el.text;
}

export function runAgent(device) {
  tapByRes(device, "com.example.ferry:id/promo_close");
  tapByRes(device, "com.example.ferry:id/trip_select");
  const total = read(device, "com.example.ferry:id/fare_total");
  tapByRes(device, "com.example.ferry:id/confirm");
  const code = read(device, "com.example.ferry:id/booking_code");
  return { code, total };
}