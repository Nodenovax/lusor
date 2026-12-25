// Offline LaneTag phone. It plays back screens.json and applies what each tap really does,
// so a wrong tap has a wrong result instead of an error message that gives the answer away.

export class DeviceError extends Error {
  constructor(code, detail) {
    super(`${code}: ${detail}`);
    this.code = code;
  }
}

const clone = (v) => JSON.parse(JSON.stringify(v));
const is = (el, id) => el.res.endsWith(`:id/${id}`);
export const renumber = (screen) => screen.elements.forEach((e, i) => { e.ref = `e${i}`; });

export class LaneTagDevice {
  /** refreshesToPost: Refresh taps before the balance posts. loseReply: "after" or "before" the charge. */
  constructor(fixture, { refreshesToPost = 1, loseReply = null, deadSwitch = false } = {}) {
    this.screens = clone(fixture.screens);
    this.options = { refreshesToPost, loseReply, deadSwitch };
    this.seq = 0;
    this.charges = 0;
    this.enrolled = false;
    this.log = [];
    this.show(this.screens[0].name);
  }

  show(name) {
    this.current = clone(this.screens.find((s) => s.name === name));
    this.redraw();
  }

  /** Every visible change gives new refs and a new seq. */
  redraw() {
    renumber(this.current);
    this.seq += 1;
  }

  remove(id) {
    this.current.elements = this.current.elements.filter((e) => !is(e, id));
  }

  snapshot() {
    return clone({ ...this.current, seq: this.seq });
  }

  tap({ ref, seq }) {
    if (seq !== this.seq) throw new DeviceError("stale_ref", `seq ${seq}, screen is at ${this.seq}`);
    const el = this.current.elements.find((e) => e.ref === ref);
    if (!el) throw new DeviceError("stale_ref", `${ref} is not on screen`);
    if (this.current.modalOpen && el.layer !== "modal") {
      throw new DeviceError("intercepted", `a sheet covers "${el.text}"`);
    }
    if (!el.clickable || !el.enabled) throw new DeviceError("not_tappable", `"${el.text}"`);
    this.log.push(el.text);
    this.act(el);
  }

  act(el) {
    if (is(el, "sheet_accept")) this.enrolled = true;
    if (is(el, "sheet_accept") || is(el, "sheet_dismiss")) {
      if (this.current.name === "tags_low_balance_sheet") return this.show("tags");
      this.current.modalOpen = false;
      this.current.elements = this.current.elements.filter((e) => e.layer !== "modal");
      return this.redraw();
    }
    if (is(el, "tag_reload")) return this.show("amount");
    if (is(el, "amount_chip")) {
      for (const e of this.current.elements) if (is(e, "amount_chip")) e.selected = e === el;
      this.remove("recommended_note"); // the note above the chips goes away, so refs shift
      return this.redraw();
    }
    if (is(el, "auto_reload_switch")) {
      if (!this.options.deadSwitch) {
        el.checked = !el.checked;
        this.remove("auto_reload_note");
      }
      return this.redraw();
    }
    if (is(el, "review_button")) return this.show("review");
    if (is(el, "pay_button")) {
      const { loseReply } = this.options;
      if (loseReply !== "before") {
        this.charges += 1;
        this.show("processing");
      }
      if (loseReply) throw new DeviceError("timeout", "no reply to the tap");
      return undefined;
    }
    if (is(el, "refresh_button")) {
      this.options.refreshesToPost -= 1;
      return this.options.refreshesToPost <= 0 ? this.show("posted") : this.redraw();
    }
    if (is(el, "reload_again_button")) return this.show("amount");
    throw new DeviceError("not_tappable", `"${el.text}"`);
  }
}
