import { describeElements } from "./tap-elements.js";

const SEND_WORD = /\b(?:send|post|share|publish|pay|payment|pay now|submit|reply|tweet|donate|purchase|buy)\b/i;
const SMS_SEND_LABEL = /^\s*(?:(?:sim|slot)\s*\d+\s*[-:·/]?\s*)?(?:sms|mms)(?:\s*(?:\(\s*(?:sim|slot)\s*\d+\s*\)|[-:·/]?\s*(?:sim|slot)?\s*\d+))?\s*$/i;
const isSendText = (t: string) => SEND_WORD.test(t) || SMS_SEND_LABEL.test(t);
const SEND_ID = /send/i;
const DONE_LABEL = /^\s*done\s*$/i;
const EDITABLE = /edittext|textfield|textview\b.*editable|searchfield|securetextfield|textarea/i;
const ENTER_KEYCODES = new Set([66, 160]);
const ENTER_KEYS = new Set(["enter", "return"]);
const ICON = /^\s*(?:\[\d+\]\s*)?(?:<[\w.$]*(?:Image|Button|Icon)[\w.$]*[\s/>]|(?:Button|Image|Icon)\b)/;
const SYMBOL_NAME = /^[a-z0-9]+(?:\.[a-z0-9]+)+$/;
const MESSAGE_FIELD = /\b(?:message|messages|reply|comment|chat|tweet|post|caption|compose|sms|mms|write)\b|what'?s on your mind|say something/i;
const PAY_SCREEN = /\b(?:pay now|checkout|check out|place (?:your )?order|buy now|complete (?:purchase|payment)|confirm (?:payment|purchase|order)|card number|cvv|cvc)\b|\bpay\s+[$€£¥₹]?\s?\d/i;

const PAY_CONFIRM = /\b(?:confirm|complete|place (?:your )?order|order now|proceed|continue|checkout|check out|authori[sz]e)\b/i;
const PAY_NAV = /^(?:back|navigate up|go back|cancel|close|edit|change|remove|more options|menu|help|info|details|show|hide|add(?: (?:new )?card)?)\b/i;
const BROWSER_TOOLBAR_BUTTON = /^(?:home_button|tab_switcher_button|menu_button|optional_toolbar_button)$/;
const BROWSER_TOOLBAR = /^(?:control_container|toolbar_container)$/;
const NOT_ACTION = /<[\w.$]*(?:Radio|Check|Switch|Toggle|Spinner)|^\s*(?:\[\d+\]\s*)?(?:Switch|Toggle|Picker|PickerWheel|CheckBox)\b/;
const CONTAINER_ROLE = /(?:ScrollView|RecyclerView|ListView|GridView|WebView|ViewPager2?|DrawerLayout|CoordinatorLayout|AppBarLayout|CollapsingToolbarLayout|Toolbar|ActionBar|Application|Window|Table|CollectionView|NavigationBar|TabBar|StatusBar|Keyboard|Sheet|Alert|Dialog)\b/i;
const TEXT_ROLE = /(?:^|[.$])(?:TextView|AppCompatTextView|MaterialTextView|StaticText)$/;
const IMAGE_ROLE = /(?:^|[.$])(?:ImageView|AppCompatImageView|ShapeableImageView|Image)$/;

interface Line {
  raw: string;
  texts: string[];
  displayTexts: string[];
  id: string;
  indent: number;
  element: boolean;
  box?: [number, number, number, number];
  area: number;
}

interface TreeIndex {
  all: Line[];
  parent: number[];
  subtreeEnd: number[];
  hasBoxedNesting: boolean;
}

interface EnclosingWrapper {
  idx: number;
  line: Line;
  overlayTexts: string[];
  overlayIds: string[];
  childTexts: string[];
}

const ANDROID_BOUNDS = /\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/;
const IOS_FRAME = /\{\{\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\}\s*,\s*\{\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\}\}/;
const indentOf = (raw: string) => raw.replace(/^(\s*)\[\d+\] ?/, "$1").match(/^\s*/)![0].length;
const isElementLine = (raw: string, box?: [number, number, number, number]) =>
  box !== undefined || /^\s*(?:\[\d+\]\s*)?(?:<[\w.$]+|Application\b)/.test(raw);

function lines(tree: string): Line[] {
  return tree.split("\n").map((raw) => {
    const a = ANDROID_BOUNDS.exec(raw);
    const f = a ? null : IOS_FRAME.exec(raw);
    const box: [number, number, number, number] | undefined = a ? [+a[1]!, +a[2]!, +a[3]!, +a[4]!] : f ? [+f[1]!, +f[2]!, +f[1]! + +f[3]!, +f[2]! + +f[4]!] : undefined;
    const body = a ? raw.slice(0, a.index) : raw;
    const texts = [...body.matchAll(/"((?:[^"\\]|\\.)*)"|(?:label|title|value|placeholder): '([^']*)'/g)].map((m) => (m[1] ?? m[2] ?? "").trim()).filter(Boolean);
    const idMatch = /\bid="([^"]*)"|identifier: '([^']*)'/.exec(raw);
    const id = idMatch?.[1] ?? idMatch?.[2] ?? "";
    const displayTexts = texts.filter((t) => t !== id && !SYMBOL_NAME.test(t));
    return {
      raw,
      texts,
      displayTexts,
      id,
      indent: indentOf(raw),
      element: isElementLine(raw, box),
      box,
      area: box ? Math.abs((box[2] - box[0]) * (box[3] - box[1])) : Infinity,
    };
  });
}

function parseTree(tree: string): TreeIndex {
  const all = lines(tree);
  const n = all.length;
  const parent = new Array<number>(n).fill(-1);
  const subtreeEnd = new Array<number>(n);
  const stack: number[] = [];
  let hasBoxedNesting = false;

  for (let i = 0; i < n; i++) {
    subtreeEnd[i] = i;
    const l = all[i]!;
    if (!l.element) continue;
    while (stack.length > 0 && all[stack[stack.length - 1]!]!.indent >= l.indent) stack.pop();
    if (stack.length > 0) {
      const p = stack[stack.length - 1]!;
      parent[i] = p;
      if (l.box && all[p]!.box) hasBoxedNesting = true;
    }
    stack.push(i);
  }
  for (let i = n - 1; i >= 0; i--) {
    const p = parent[i]!;
    if (p !== -1 && subtreeEnd[i]! > subtreeEnd[p]!) subtreeEnd[p] = subtreeEnd[i]!;
  }
  return { all, parent, subtreeEnd, hasBoxedNesting };
}

const sendLine = (l: Line) => SEND_ID.test(l.id) || l.texts.some(isSendText);

function composerVisible(tree: string): boolean {
  return lines(tree).some(sendLine);
}

const labelled = (l: Line) => l.displayTexts.length > 0;
const contains = (l: Line, x: number, y: number) => Boolean(l.box && x >= l.box[0] && x <= l.box[2] && y >= l.box[1] && y <= l.box[3]);
const point = (params: Record<string, unknown>) =>
  params.x !== undefined && params.y !== undefined && Number.isFinite(Number(params.x)) && Number.isFinite(Number(params.y))
    ? { x: Number(params.x), y: Number(params.y) } : null;
const indexedIndex = (all: Line[], idx: number) => all.findIndex((l) => new RegExp(`^\\s*\\[${idx}\\]`).test(l.raw));
const browserToolbarButton = (l: Line | undefined, all: Line[]) => Boolean(l?.box && isAndroidLine(l) && BROWSER_TOOLBAR_BUTTON.test(l.id) &&
  all.some((m) => m.box && BROWSER_TOOLBAR.test(m.id) && inside(l.box!, m.box)) &&
  !all.some((m) => m.box && /<[\w.$]*WebView\b/.test(m.raw) && inside(l.box!, m.box)));
const payScreen = (all: Line[]) => all.some((l) => l.texts.some((t) => PAY_SCREEN.test(t)));
const composerScreen = (all: Line[]) => all.some((l) => EDITABLE.test(l.raw) ? MESSAGE_FIELD.test(l.raw.replace(/_/g, " ")) : iosMessageTextView(l));
const iosMessageTextView = (l: Line) => /^\s*(?:\[\d+\]\s*)?TextView\b/.test(l.raw) && MESSAGE_FIELD.test(inputField(l)?.signals ?? "");
/** Enter: key 66 / 160, enter or return, or typed text with a line break. */
export const isEnter = (verb: string, params: Record<string, unknown>) => verb === "key"
  ? ENTER_KEYCODES.has(Number(params.keyCode)) || (typeof params.key === "string" && ENTER_KEYS.has(params.key.trim().toLowerCase()))
  : (verb === "type" || verb === "type_text") && typeof params.text === "string" && /[\r\n]/.test(params.text);
const TRAILING_BREAK = /[\r\n]\s*$/;
const SEND_CONTROL_WORD = /\b(?:send|post|publish|pay|payment|pay now|submit|reply|tweet|donate|purchase|buy)\b/i;
const sendControlVisible = (all: Line[]) => all.some((l) => !EDITABLE.test(l.raw) &&
  (SEND_ID.test(l.id) || l.texts.some((t) => SMS_SEND_LABEL.test(t) || (t.split(/\s+/).filter(Boolean).length <= 4 && SEND_CONTROL_WORD.test(t)))));
const lineName = (l: Line) => l.raw.replace(/^\s*\[\d+\]\s*/, "").replace(ANDROID_BOUNDS, "").replace(IOS_FRAME, "").replace(/\s+/g, " ").replace(/\s*,\s*,/g, ",").trim().slice(0, 120);

const isDescendant = (idx: number, ancestorIdx: number, tree: TreeIndex) =>
  idx > ancestorIdx && idx <= tree.subtreeEnd[ancestorIdx]!;

const sameBox = (a: [number, number, number, number], b: [number, number, number, number]) =>
  a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];

function tappedIndexAtPoint(p: { x: number; y: number }, tree: TreeIndex): number {
  const { all, parent, hasBoxedNesting } = tree;
  let bestIdx = -1;
  for (let i = 0; i < all.length; i++) {
    const l = all[i]!;
    if (!contains(l, p.x, p.y)) continue;
    if (bestIdx === -1 || l.area < all[bestIdx]!.area) {
      bestIdx = i;
    } else if (hasBoxedNesting && l.area === all[bestIdx]!.area) {
      const best = all[bestIdx]!;
      if (isDescendant(i, bestIdx, tree) || (parent[i] === parent[bestIdx] && l.box && best.box && sameBox(l.box, best.box) && !labelled(best) && labelled(l))) {
        bestIdx = i;
      }
    }
  }
  return bestIdx;
}

function tappedLineIndex(params: Record<string, unknown>, tree: TreeIndex): number {
  if (params.index !== undefined) return indexedIndex(tree.all, Number(params.index));
  const p = point(params);
  if (p) return tappedIndexAtPoint(p, tree);
  if (typeof params.target === "string" && params.target.trim()) {
    const target = params.target.trim().toLowerCase();
    return tree.all.findIndex((l) => l.texts.some((t) => t.toLowerCase() === target));
  }
  return -1;
}

function unlabelledIcon(params: Record<string, unknown>, tree: string, treeIndex: TreeIndex): Line | null {
  if (params.index === undefined && !point(params)) return null;
  const idx = tappedLineIndex(params, treeIndex);
  const l = idx !== -1 ? treeIndex.all[idx] : undefined;
  if (!l || !ICON.test(l.raw) || EDITABLE.test(l.raw) || labelled(l)) return null;
  if (params.index !== undefined) {
    const elemIdx = Number(params.index);
    if ((describeElements(tree).find((e) => e.index === elemIdx)?.texts ?? []).some((t) => !SYMBOL_NAME.test(t))) return null;
  } else {
    const p = point(params)!;
    if (treeIndex.all.some((m) => labelled(m) && contains(m, p.x, p.y) && m.area <= 4 * l.area)) return null;
  }
  return l;
}

const editableNode = (l: Line) => EDITABLE.test(l.raw) || /AutoCompleteTextView/i.test(role(l));
const isControl = (l: Line) => clickable(l) && !CONTAINER_ROLE.test(role(l)) && !editableNode(l) && !NOT_ACTION.test(l.raw);
const isOverlayRole = (l: Line) => !CONTAINER_ROLE.test(role(l)) && !TEXT_ROLE.test(role(l)) && !IMAGE_ROLE.test(role(l));
const hasMeaningfulText = (l: Line) =>
  l.displayTexts.length > 0 && !(IMAGE_ROLE.test(role(l)) && l.id !== "" && l.displayTexts.every((t) => t.toLowerCase() === l.id.toLowerCase()));
const boxWidth = (b: [number, number, number, number]) => Math.abs(b[2] - b[0]);
const boxHeight = (b: [number, number, number, number]) => Math.abs(b[3] - b[1]);
const boxCenterX = (b: [number, number, number, number]) => (b[0] + b[2]) / 2;
const camelWords = (s: string) => s.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_\-.:/]+/g, " ");
const wordCount = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

function strippedLabelRemainder(label: string, childTexts: readonly string[]): string | null {
  const lower = label.toLowerCase();
  for (const child of childTexts) {
    if (child.length < 2) continue;
    const at = lower.indexOf(child.toLowerCase());
    if (at === -1) continue;
    const remainder = `${label.slice(0, at)} ${label.slice(at + child.length)}`.replace(/[:,\-\u2013\u2014|]+/g, " ").trim();
    if (remainder) return remainder;
  }
  return null;
}

function isShortActionText(label: string, childTexts: readonly string[]): boolean {
  if (SMS_SEND_LABEL.test(label) || wordCount(label) <= 4) return true;
  const remainder = strippedLabelRemainder(label, childTexts);
  return remainder !== null && wordCount(remainder) <= 4;
}

function isShortSendLabel(label: string, childTexts: readonly string[]): boolean {
  if (SMS_SEND_LABEL.test(label)) return true;
  if (wordCount(label) <= 4 && SEND_WORD.test(label)) return true;
  const remainder = strippedLabelRemainder(label, childTexts);
  return remainder !== null && wordCount(remainder) <= 4 && isSendText(remainder);
}

function isEnclosingSendId(id: string): boolean {
  if (!id) return false;
  if (SEND_ID.test(id) && !/\bsender\b/i.test(camelWords(id))) return true;
  return isShortSendLabel(id, []);
}

function wrapperTexts(wrapper: EnclosingWrapper): string[] {
  if (wrapper.overlayTexts.length === 0) return wrapper.line.displayTexts;
  const out = [...wrapper.line.displayTexts];
  for (const text of wrapper.overlayTexts) {
    if (!out.includes(text)) out.push(text);
  }
  return out;
}

function enclosingSendHit(wrapper: EnclosingWrapper): string | null {
  const texts = wrapperTexts(wrapper);
  const labelHit = wrapper.childTexts.length === 0
    ? texts.find(isSendText)
    : texts.find((t) => isShortSendLabel(t, wrapper.childTexts));
  if (labelHit) return labelHit;
  if (isEnclosingSendId(wrapper.line.id)) return wrapper.line.id;
  return wrapper.overlayIds.find(isEnclosingSendId) ?? null;
}

function isFlatEnclosing(outerIdx: number, innerIdx: number, all: Line[]): boolean {
  const outer = all[outerIdx]!;
  const inner = all[innerIdx]!;
  if (!outer.box || !inner.box || outerIdx === innerIdx || !inside(inner.box, outer.box)) return false;
  if (outer.area > inner.area) return true;
  if (outer.area < inner.area) return false;
  const oc = isControl(outer);
  const ic = isControl(inner);
  if (oc !== ic) return oc;
  return outerIdx < innerIdx;
}

function ancestorsOf(tIdx: number, tree: TreeIndex): number[] {
  const { all, parent, hasBoxedNesting } = tree;
  if (hasBoxedNesting) {
    const out: number[] = [];
    for (let p = parent[tIdx]!; p !== -1; p = parent[p]!) out.push(p);
    return out;
  }
  const out: number[] = [];
  for (let i = 0; i < all.length; i++) {
    if (isFlatEnclosing(i, tIdx, all)) out.push(i);
  }
  out.sort((a, b) => {
    const da = all[a]!.area - all[b]!.area;
    if (da !== 0) return da;
    const ca = isControl(all[a]!) ? 0 : 1;
    const cb = isControl(all[b]!) ? 0 : 1;
    if (ca !== cb) return ca - cb;
    return b - a;
  });
  return out;
}

function descendantsOf(aIdx: number, tree: TreeIndex): number[] {
  const { all, subtreeEnd, hasBoxedNesting } = tree;
  if (hasBoxedNesting) {
    const out: number[] = [];
    for (let j = aIdx + 1; j <= subtreeEnd[aIdx]!; j++) {
      if (all[j]!.element) out.push(j);
    }
    return out;
  }
  const out: number[] = [];
  for (let j = 0; j < all.length; j++) {
    if (j !== aIdx && isFlatEnclosing(aIdx, j, all)) out.push(j);
  }
  return out;
}

function fitsSingleActionGeometry(inner: Line, outer: Line, outerClickable: boolean, innerClickable: boolean): boolean {
  if (!inner.box || !outer.box) return false;
  const iw = boxWidth(inner.box);
  const ih = boxHeight(inner.box);
  const ow = boxWidth(outer.box);
  const oh = boxHeight(outer.box);
  if (iw <= 0 || ih <= 0 || ow <= 0 || oh <= 0) return false;
  const tight = outer.area <= 4 * inner.area && ow <= 2.5 * iw && oh <= 2.5 * ih;
  if (tight) return true;
  const centered = Math.abs(boxCenterX(inner.box) - boxCenterX(outer.box)) <= ow * 0.25;
  if (!innerClickable) {
    if (!outerClickable || oh > 6 * ih) return false;
    if (TEXT_ROLE.test(role(inner)) && ow > 4 * iw && !centered) return false;
    return true;
  }
  if (!TEXT_ROLE.test(role(inner)) || oh > 3.5 * ih) return false;
  if (ow <= 4 * iw) return true;
  return outerClickable ? centered : ow <= 2 * oh && centered;
}

function enclosingSingleActionWrappers(tIdx: number, tree: TreeIndex): EnclosingWrapper[] {
  const { all, hasBoxedNesting } = tree;
  if (tIdx < 0 || tIdx >= all.length) return [];
  const t = all[tIdx]!;
  if (!t.box || editableNode(t) || NOT_ACTION.test(t.raw) || CONTAINER_ROLE.test(role(t))) return [];

  const inTSubtree = (idx: number) => (hasBoxedNesting ? isDescendant(idx, tIdx, tree) : isFlatEnclosing(tIdx, idx, all));
  const chainSet = new Set<number>([tIdx]);
  let ctrl: Line | null = isControl(t) ? t : null;
  let ctrlIdx = ctrl ? tIdx : -1;
  const wrappers: EnclosingWrapper[] = [];

  for (const aIdx of ancestorsOf(tIdx, tree)) {
    const a = all[aIdx]!;
    if (!a.box || CONTAINER_ROLE.test(role(a)) || editableNode(a) || NOT_ACTION.test(a.raw)) break;

    const desc = descendantsOf(aIdx, tree);
    const distinctTexts = new Map<string, string>();
    const overlayTexts: string[] = [];
    const overlayIds: string[] = [];
    const aClickable = isControl(a);
    const inCtrlSubtree = (idx: number) =>
      ctrlIdx !== -1 && (idx === ctrlIdx || (hasBoxedNesting ? isDescendant(idx, ctrlIdx, tree) : isFlatEnclosing(ctrlIdx, idx, all)));
    let valid = true;
    let innerClickableCount = 0;
    let hasNonEnclosingTextSibling = false;

    for (const dIdx of desc) {
      const d = all[dIdx]!;
      if (editableNode(d) || NOT_ACTION.test(d.raw)) {
        valid = false;
        break;
      }
      const onTBranch = chainSet.has(dIdx) || inTSubtree(dIdx);
      const isOverlay =
        aClickable &&
        dIdx !== tIdx &&
        !inTSubtree(dIdx) &&
        !clickable(d) &&
        isOverlayRole(d) &&
        d.box !== undefined &&
        inside(t.box, d.box);

      if (isOverlay) {
        if (hasMeaningfulText(d)) {
          for (const text of d.displayTexts) {
            if (!overlayTexts.includes(text)) overlayTexts.push(text);
          }
        }
        if (d.id && !overlayIds.includes(d.id)) overlayIds.push(d.id);
      } else if (hasMeaningfulText(d)) {
        if (!onTBranch) hasNonEnclosingTextSibling = true;
        for (const text of d.displayTexts) {
          const key = text.toLowerCase();
          if (!distinctTexts.has(key)) distinctTexts.set(key, text);
        }
        if (distinctTexts.size > 1) {
          valid = false;
          break;
        }
      }
      if (!onTBranch) {
        if (clickable(d)) {
          valid = false;
          break;
        }
        if (!aClickable && ctrl?.box && d.box && !inCtrlSubtree(dIdx) && !inside(ctrl.box, d.box)) {
          valid = false;
          break;
        }
        if (aClickable && d.box && !inside(t.box, d.box) && !TEXT_ROLE.test(role(d)) && !hasMeaningfulText(d) && d.area > 0.5 * a.area) {
          valid = false;
          break;
        }
      } else if (!chainSet.has(dIdx) && clickable(d)) {
        innerClickableCount++;
        if (innerClickableCount > 1) {
          valid = false;
          break;
        }
      }
    }
    if (!valid) break;

    const acceptedOverlayTexts = hasNonEnclosingTextSibling ? [] : overlayTexts;
    const acceptedOverlayIds = hasNonEnclosingTextSibling ? [] : overlayIds;

    if (ctrl === null) {
      if (!aClickable) {
        chainSet.add(aIdx);
        continue;
      }
      if (!fitsSingleActionGeometry(t, a, true, false)) break;
      wrappers.push({
        idx: aIdx,
        line: a,
        overlayTexts: acceptedOverlayTexts,
        overlayIds: acceptedOverlayIds,
        childTexts: [...distinctTexts.values()],
      });
      ctrl = a;
      ctrlIdx = aIdx;
      chainSet.add(aIdx);
      continue;
    }

    if (!fitsSingleActionGeometry(ctrl, a, aClickable, true)) break;
    wrappers.push({
      idx: aIdx,
      line: a,
      overlayTexts: acceptedOverlayTexts,
      overlayIds: acceptedOverlayIds,
      childTexts: [...distinctTexts.values()],
    });
    if (aClickable) {
      ctrl = a;
      ctrlIdx = aIdx;
    }
    chainSet.add(aIdx);
  }
  return wrappers;
}

export function sendLikeCall(
  verb: string, params: Record<string, unknown>, tree: string,
  element?: { text?: string | null; content_desc?: string | null; resource_id?: string | null },
): string | null {
  const treeIndex = parseTree(tree);
  const { all } = treeIndex;
  const marked = params.irreversible === true;
  if (verb === "tap_element" || verb === "tap") {
    const labels: string[] = [];
    const ids: string[] = [element?.resource_id ?? ""];
    const pointLabels: string[] = [];
    const tappedIndices: number[] = [];
    const addTappedIdx = (idx: number) => {
      if (idx !== -1 && !tappedIndices.includes(idx)) tappedIndices.push(idx);
    };
    if (typeof params.target === "string") {
      labels.push(params.target);
      const wanted = params.target.trim().toLowerCase();
      if (wanted) {
        for (let i = 0; i < all.length; i++) {
          const l = all[i]!;
          if (l.texts.some((t) => t.toLowerCase() === wanted)) {
            ids.push(l.id);
            if (l.displayTexts.some((t) => t.toLowerCase() === wanted)) addTappedIdx(i);
          }
        }
      }
    }
    labels.push(element?.text ?? "", element?.content_desc ?? "");
    if (params.index !== undefined) {
      const idx = Number(params.index);
      labels.push(...(describeElements(tree).find((e) => e.index === idx)?.texts ?? []));
      const lineIdx = indexedIndex(all, idx);
      if (lineIdx !== -1) {
        const line = all[lineIdx]!;
        ids.push(line.id, ...line.texts);
        addTappedIdx(lineIdx);
      }
    }
    const pt = point(params);
    if (pt) {
      const hitIdx = tappedIndexAtPoint(pt, treeIndex);
      if (hitIdx !== -1) {
        const best = all[hitIdx]!;
        ids.push(best.id, ...best.texts);
        pointLabels.push(...best.displayTexts);
        addTappedIdx(hitIdx);
      }
    }
    const all2 = [...labels, ...ids.filter(Boolean)];
    const hit = all2.find(isSendText) ?? ids.find((i) => SEND_ID.test(i));
    if (hit) return hit;

    const wrapperLabels: string[] = [];
    for (const tIdx of tappedIndices) {
      for (const wrapper of enclosingSingleActionWrappers(tIdx, treeIndex)) {
        const wrapperHit = enclosingSendHit(wrapper);
        if (wrapperHit) return wrapperHit;
        for (const text of wrapperTexts(wrapper)) {
          if (wrapper.childTexts.length === 0 || isShortActionText(text, wrapper.childTexts)) wrapperLabels.push(text);
        }
      }
    }

    if ([...labels, ...wrapperLabels].some((t) => DONE_LABEL.test(t)) && all.some((l) => EDITABLE.test(l.raw))) return "Done";
    const icon = wrapperLabels.length === 0 ? unlabelledIcon(params, tree, treeIndex) : null;
    const pay = payScreen(all);
    const composer = composerScreen(all);
    if (icon && (marked || pay || composer)) return `unlabelled icon ${lineName(icon)}`;
    const named = [...labels, ...pointLabels, ...wrapperLabels].map((t) => t.trim()).filter((t) => t && !SYMBOL_NAME.test(t) && t !== element?.resource_id);
    const tappedIdx = tappedLineIndex(params, treeIndex);
    const tapped = tappedIdx !== -1 ? all[tappedIdx] : undefined;
    if (pay && !named.some((t) => PAY_NAV.test(t)) && !browserToolbarButton(tapped, all)) {
      const confirm = named.find((t) => PAY_CONFIRM.test(t));
      if (confirm) return confirm;
      if (!tapped || ICON.test(tapped.raw) && !EDITABLE.test(tapped.raw) && !NOT_ACTION.test(tapped.raw)) return named[0] ?? `${verb} on a payment screen`;
    }
    if (marked) return named[0] ?? `${verb} (marked irreversible)`;
    return null;
  }
  if (isEnter(verb, params)) {
    const content = verb !== "key" && !TRAILING_BREAK.test(String(params.text));
    const sendsHere = composerScreen(all) || (content ? sendControlVisible(all) : composerVisible(tree));
    return marked || (!navigationEnter(all) && sendsHere) ? "Enter" : null;
  }
  return marked ? `${verb} (marked irreversible)` : null;
}

const role = (l: Line) => (/<([\w.$]+)|^\s*(?:\[\d+\]\s*)?(\w+)/.exec(l.raw) ?? []).slice(1).find(Boolean) ?? "";
const enterFieldIndex = (all: Line[]) => {
  const inputs: number[] = [];
  for (let i = 0; i < all.length; i++) if (EDITABLE.test(all[i]!.raw)) inputs.push(i);
  return inputs.find((i) => /focused/i.test(all[i]!.raw))
    ?? inputs.find((i) => MESSAGE_FIELD.test(all[i]!.raw.replace(/_/g, " ")))
    ?? inputs[0]
    ?? -1;
};

const NAV_FIELD = /\b(?:url|uri|omnibox|search|query)\b/i;
const MESSAGE_SIGNAL = /\b(?:message|messages|compose|reply|comment|comments|chat|caption|post|tweet|note|notes|subject|body|to|recipient|recipients|sms|mms|write)\b|what'?s on your mind|say something/i;
const ANDROID_FIELD = /^\s*(?:\[\d+\]\s*)?<([\w.$]+)(.*?)\/>(.*)$/;
const IOS_FIELD = /^\s*(?:\[\d+\]\s*)?([A-Za-z]+)(?:, \{\{[^}]*\}, \{[^}]*\}\})?(?:, identifier: '(.*?)')?(?:, label: '(.*?)')?(?:, (?:placeholderValue|placeholder): '(.*?)')?(?:, value: .*?)?((?:, (?:Selected|Disabled|Keyboard Focused|Focused))*)$/;
function inputField(l: Line): { identity: string; signals: string; focused: boolean } | null {
  const words = (s: string) => s.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_\-.:/]+/g, " ");
  const a = ANDROID_FIELD.exec(l.raw);
  if (a) {
    const attrs = Object.fromEntries([...a[2]!.matchAll(/([\w-]+)=(?:"([^"]*)"|(\S+))/g)].map((m) => [m[1]!, m[2] ?? m[3] ?? ""]));
    const identity = words(`${attrs.id ?? ""} ${a[1]}`);
    return { identity, signals: `${identity} ${words(a[3]!.replace(ANDROID_BOUNDS, ""))}`, focused: attrs.focused === "true" };
  }
  const i = IOS_FIELD.exec(l.raw);
  if (!i) return null;
  const identity = words(`${i[2] ?? ""} ${i[1]} ${i[4] ?? ""}`);
  return { identity, signals: `${identity} ${words(i[3] ?? "")}`, focused: /Focused/.test(i[5] ?? "") };
}
const navigationField = (f: NonNullable<ReturnType<typeof inputField>>) => NAV_FIELD.test(f.identity) && !MESSAGE_SIGNAL.test(f.signals);
const navigationEnter = (all: Line[]) => {
  const inputs = all.filter((l) => EDITABLE.test(l.raw)).map(inputField);
  if (!inputs.length || inputs.some((f) => f === null)) return false;
  const fields = inputs as NonNullable<ReturnType<typeof inputField>>[];
  const focused = fields.filter((f) => f.focused);
  return focused.length === 1 ? navigationField(focused[0]!) : fields.every(navigationField);
};

const IOS_CONTROL = /^(?:Button|Cell|Link|MenuItem|MenuBarItem|Tab|Switch|Toggle|Slider|Stepper|SegmentedControl|TextField|SecureTextField|SearchField|TextView|Key|PickerWheel|Incrementor)$/;
const isAndroidLine = (l: Line) => /^\s*(?:\[\d+\]\s*)?</.test(l.raw);
const clickable = (l: Line) => (isAndroidLine(l) ? /^\s*\[\d+\]/.test(l.raw) : IOS_CONTROL.test(role(l)));
const inside = (a: [number, number, number, number], b: [number, number, number, number]) => a[0] >= b[0] && a[1] >= b[1] && a[2] <= b[2] && a[3] <= b[3];
function controlOverlayLabels(cIdx: number, tree: TreeIndex): string[] {
  const { all, hasBoxedNesting, subtreeEnd } = tree;
  if (cIdx < 0 || cIdx >= all.length) return [];
  const c = all[cIdx]!;
  if (!c.box || !isControl(c) || c.displayTexts.length > 0) return [];

  const desc = descendantsOf(cIdx, tree);
  const overlayTexts: string[] = [];
  const distinctTexts = new Map<string, string>();
  let innerClickableCount = 0;

  for (const dIdx of desc) {
    const d = all[dIdx]!;
    if (editableNode(d) || NOT_ACTION.test(d.raw)) return [];
    if (clickable(d)) {
      innerClickableCount++;
      if (innerClickableCount > 1) return [];
    }
    const isOverlay =
      !clickable(d) &&
      isOverlayRole(d) &&
      d.box !== undefined &&
      near(c.box, d.box);
    if (isOverlay) {
      if (hasMeaningfulText(d)) {
        for (const text of d.displayTexts) {
          if (!overlayTexts.includes(text)) overlayTexts.push(text);
        }
      }
      continue;
    }
    if (hasMeaningfulText(d)) {
      for (const text of d.displayTexts) {
        const key = text.toLowerCase();
        if (!distinctTexts.has(key)) distinctTexts.set(key, text);
      }
      if (distinctTexts.size > 1) return [];
    } else if (
      d.box &&
      !inside(c.box, d.box) &&
      !TEXT_ROLE.test(role(d)) &&
      (IMAGE_ROLE.test(role(d)) || !hasBoxedNesting || subtreeEnd[dIdx] === dIdx) &&
      d.area > 0.5 * c.area
    ) {
      return [];
    }
  }
  return overlayTexts;
}

function controlIdx(tIdx: number, tree: TreeIndex): number {
  const { all } = tree;
  const l = all[tIdx]!;
  const wrappers = enclosingSingleActionWrappers(tIdx, tree);
  let sendWrapperIdx = -1;
  for (const w of wrappers) {
    if (enclosingSendHit(w) !== null) sendWrapperIdx = w.idx;
  }
  if (sendWrapperIdx !== -1) return sendWrapperIdx;
  if (clickable(l) || !l.box) return tIdx;
  for (const aIdx of ancestorsOf(tIdx, tree)) {
    const a = all[aIdx]!;
    if (a.box && isControl(a)) return aIdx;
  }
  return tIdx;
}
const appOf = (all: Line[]) => all.map((l) => /^\s*(?:\[\d+\]\s*)?Application\b.*?label: '([^']*)'/.exec(l.raw)?.[1]).find((a) => a !== undefined) ?? "";

/**
 * A control a call was refused on, for the sticky refusal: its role, resource id, the labels a person reads (numbers
 * blanked; none for an input, whose text is what was typed) and frame, and the app it is in (iPhone; "" on Android, where the
 * tree names no package). For Enter, the input it landed in (all empty when none).
 */
export interface SendTarget { what: string; enter: boolean; app: string; role: string; id: string; label: string; box?: [number, number, number, number] }

function makeSendTarget(idx: number, tree: TreeIndex, what: string, enter: boolean, app: string): SendTarget {
  if (idx < 0 || idx >= tree.all.length) return { what, enter, app, role: "", id: "", label: "" };
  const l = tree.all[idx]!;
  const texts = EDITABLE.test(l.raw)
    ? []
    : l.displayTexts.length > 0
      ? l.displayTexts
      : controlOverlayLabels(idx, tree);
  const resolvedWhat = !enter && l.displayTexts.length === 0 && texts.length > 0
    ? `${what} ${JSON.stringify(texts[0])}`.slice(0, 120)
    : what;
  return {
    what: resolvedWhat,
    enter,
    app,
    role: role(l),
    id: l.id,
    box: l.box,
    label: texts.map((t) => t.replace(/\d+/g, "#")).join("\u0000"),
  };
}

/** The control a send-like call acts on (a tap's control, or Enter's input), or null when nothing resolves. */
export function sendTarget(verb: string, params: Record<string, unknown>, tree: string): SendTarget | null {
  const treeIndex = parseTree(tree);
  const { all } = treeIndex;
  const app = appOf(all);
  if (verb === "tap_element" || verb === "tap") {
    const tIdx = tappedLineIndex(params, treeIndex);
    if (tIdx === -1) return null;
    const cIdx = controlIdx(tIdx, treeIndex);
    return makeSendTarget(cIdx, treeIndex, lineName(all[cIdx]!), false, app);
  }
  return isEnter(verb, params) ? makeSendTarget(enterFieldIndex(all), treeIndex, "Enter", true, app) : null;
}

/** Two frames of one control: every edge within a tenth of its size (at least 4), so a reflow by a few pixels is the same place. */
function near(a: [number, number, number, number], b: [number, number, number, number]): boolean {
  const tx = Math.max(4, Math.abs(a[2] - a[0]) / 10), ty = Math.max(4, Math.abs(a[3] - a[1]) / 10);
  return Math.abs(a[0] - b[0]) <= tx && Math.abs(a[2] - b[2]) <= tx && Math.abs(a[1] - b[1]) <= ty && Math.abs(a[3] - b[3]) <= ty;
}

/**
 * The sticky refusal. When a call acts on a control a send was refused on this run, in the same app, the control's
 * name (else null): the call is then a send whatever the classifier says, so dropping the `irreversible` mark, or switching
 * between index (a button) and point (its icon inside it), is judged again. Never matched on the rest of the screen (a clock,
 * "typing…" or a new message does not release it). The same control is a control of the same role with, any one of, the same
 * resource id (wherever a keyboard moved it, whatever its label became), the same label, or the same place give or take a
 * small reflow; so a different control later at its old place, of another role, does not inherit it. Erring is toward
 * checking: a control of the same role in the same place is judged. Enter matches when it lands in the same input.
 */
export function refusedSendRetry(refused: readonly SendTarget[], verb: string, params: Record<string, unknown>, tree: string): string | null {
  if (!refused.length) return null;
  const treeIndex = parseTree(tree);
  const { all } = treeIndex;
  const app = appOf(all);
  const candidates: SendTarget[] = [];
  if (verb === "tap_element" || verb === "tap") {
    const tIdx = tappedLineIndex(params, treeIndex);
    if (tIdx === -1) return null;
    const primaryIdx = controlIdx(tIdx, treeIndex);
    const seen = new Set<number>([primaryIdx]);
    candidates.push(makeSendTarget(primaryIdx, treeIndex, lineName(all[primaryIdx]!), false, app));
    for (const w of enclosingSingleActionWrappers(tIdx, treeIndex)) {
      if (seen.has(w.idx)) continue;
      seen.add(w.idx);
      candidates.push(makeSendTarget(w.idx, treeIndex, lineName(w.line), false, app));
    }
  } else if (isEnter(verb, params)) {
    candidates.push(makeSendTarget(enterFieldIndex(all), treeIndex, "Enter", true, app));
  } else {
    return null;
  }
  const same = (r: SendTarget, t: SendTarget) => r.app === t.app && r.enter === t.enter && r.role === t.role &&
    (r.role === "" || (r.id !== "" && r.id === t.id) || (r.label !== "" && r.label === t.label) || (r.box !== undefined && t.box !== undefined && near(r.box, t.box)));
  for (const t of candidates) {
    if (refused.some((r) => same(r, t))) return t.what;
  }
  return null;
}

const PHONE_RE = /\+?\d[\d\s().-]{5,}\d/g;
const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const nameWords = (s: string) => fold(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const DEFAULT_COUNTRY_CODE = "1";
function phoneParts(raw: string): { explicit: boolean; digits: string } {
  const t = raw.trim();
  const digits = t.replace(/\D/g, "");
  if (t.startsWith("+")) return { explicit: true, digits };
  if (t.startsWith("00")) return { explicit: true, digits: digits.slice(2) };
  if (digits.length === 11 && digits.startsWith(DEFAULT_COUNTRY_CODE)) return { explicit: true, digits };
  return { explicit: false, digits };
}
function samePhone(a: string, b: string): boolean {
  const x = phoneParts(a);
  const y = phoneParts(b);
  if (x.digits.length < 7 || y.digits.length < 7) return false;
  if (x.explicit === y.explicit) return x.digits === y.digits;
  const [explicit, national] = x.explicit ? [x, y] : [y, x];
  return explicit.digits === DEFAULT_COUNTRY_CODE + national.digits;
}
const phonesIn = (s: string) => [...s.matchAll(PHONE_RE)].map((m) => m[0]).filter((p) => p.replace(/\D/g, "").length >= 7);
const emailsIn = (s: string) => [...s.matchAll(EMAIL_RE)].map((m) => m[0].toLowerCase());

export type DestinationCompare = {
  result: "match" | "mismatch" | "unknown";
  kind: "phone" | "email" | "name" | "mixed" | "none";
};

export function compareDestination(task: string | null, screen: string | null): DestinationCompare {
  if (!task?.trim() || !screen?.trim()) return { result: "unknown", kind: "none" };
  const [te, se] = [emailsIn(task), emailsIn(screen)];
  if (te.length || se.length) {
    if (!te.length || !se.length) return { result: "unknown", kind: "mixed" };
    return { result: te.some((e) => se.includes(e)) ? "match" : "mismatch", kind: "email" };
  }
  const [tp, sp] = [phonesIn(task), phonesIn(screen)];
  if (tp.length || sp.length) {
    if (!tp.length || !sp.length) return { result: "unknown", kind: "mixed" };
    return { result: tp.some((a) => sp.some((b) => samePhone(a, b))) ? "match" : "mismatch", kind: "phone" };
  }
  const [a, b] = [nameWords(task), nameWords(screen)];
  if (!a.length || !b.length) return { result: "unknown", kind: "none" };
  const within = (x: string[], y: string[]) => x.every((w) => y.includes(w));
  return { result: within(a, b) || within(b, a) ? "match" : "mismatch", kind: "name" };
}

export const destinationRefuses = (c: DestinationCompare) => c.result === "mismatch" && (c.kind === "phone" || c.kind === "email");
