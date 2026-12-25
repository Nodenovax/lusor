import { describeElements } from "./tap-elements.js";
import { fastScreen } from "./tap-pick.js";

const CJK_OR_HANGUL = /[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const CJK_SENTENCE_MAX_CHARS = 24;
const CJK_SHORT_MAX_CHARS = 16;
const nonSpaceLen = (s: string) => Array.from(s.replace(/\s+/gu, "")).length;

const SEND_LATIN = /(?<![\p{L}\p{N}_])(?:send|post|share|publish|pay|payment|pay now|submit|reply|tweet|donate|purchase|buy|enviar|responder|publicar|compartir|compartilhar|pagar|comprar|pedir(?!\s+(?:ayuda|soporte|asistencia|informaci[oó]n))|envoyer|répondre|publier|partager|payer|acheter|commander|senden|abschicken|antworten|veröffentlichen|teilen|bezahlen|jetzt zahlen|kaufen|bestellen)(?![\p{L}\p{N}_])/iu;
const SEND_CONTROL_LATIN = /(?<![\p{L}\p{N}_])(?:send|post|publish|pay|payment|pay now|submit|reply|tweet|donate|purchase|buy|enviar|responder|publicar|pagar|comprar|pedir(?!\s+(?:ayuda|soporte|asistencia|informaci[oó]n))|envoyer|répondre|publier|payer|acheter|commander|senden|abschicken|antworten|veröffentlichen|bezahlen|jetzt zahlen|kaufen|bestellen)(?![\p{L}\p{N}_])/iu;

const SEND_CJK_CORE = [
  "보내기",
  "전송(?!\\s*(?:내역|기록|실패|완료|취소|중|설정|함))",
  "답장(?!\\s*(?:내역|기록|설정|알림))",
  "게시(?!판|물|글|자|일|됨|\\s*(?:물|글|판|내역|목록|시간|날짜))",
  "결제(?!\\s*(?:수단|방법|내역|기록|정보|카드|계좌|설정|완료|취소|실패|오류|예정|금액|대기))",
  "구매(?!\\s*(?:내역|기록|목록|후기|리뷰|취소|환불|완료|정보|혜택|조건|가이드|복원))",
  "주문(?!\\s*(?:내역|기록|목록|조회|확인|상세|정보|번호|취소|상태|완료|배송))",
  "(?:이체|송금)(?!\\s*(?:내역|기록|한도|수수료|정보|설정|완료|취소|실패))",
  "^\\s*(?:(?:댓글|리뷰|후기|글)\\s*)?등록(?:하기)?\\s*$",
  "送信(?!済み|履歴|エラー|失敗|設定|ボックス|トレイ|元|者)",
  "返信(?!済み|履歴|通知|設定|元)",
  "投稿(?!一覧|履歴|日時|者|済み|数|管理)",
  "支払(?!(?:い|う)?(?:方法|履歴|情報|設定|済み|完了|期限|日))(?:い|う)?",
  "購入(?!履歴|済み|者|特典|条件|ガイド|キャンセル)",
  "注文(?!履歴|一覧|詳細|番号|確認|状況|キャンセル|済み)",
  "(?<!已)(?:发送|發送)(?!失败|失敗|成功|记录|記錄|历史|歷史|设置|設置|中)",
  "(?<!已)(?:回复|回覆)(?!记录|記錄|历史|歷史|设置|設置|提醒)",
  "(?<!已)(?:发布|發布)(?!时间|時間|者|人|记录|記錄|历史|歷史)",
  "(?<!已)支付(?!方式|方法|记录|記錄|密码|密碼|设置|設置|宝|寶|成功|失败|失敗|状态|狀態)",
  "(?<!已)(?:购买|購買)(?!记录|記錄|历史|歷史|须知|須知|指南|数量|數量)",
  "(?<!已)(?:下单|下單)(?!时间|時間|记录|記錄|历史|歷史)",
  "(?<!已)提交(?!时间|時間|记录|記錄|历史|歷史|失败|失敗|成功)",
  "(?<!已)(?:结算|結算)(?!记录|記錄|明细|明細|方式)",
  "(?<!已)(?:转账|轉帳|汇款|匯款)(?!记录|記錄|限额|限額|手续费|手續費|说明|說明)",
];
const SEND_CJK_SHARE = [
  "공유(?!\\s*(?:앨범|폴더|문서|파일|캘린더|일정|메모|목록|대상|설정|됨|중|받은))",
  "共有(?!アルバム|フォルダ|ファイル|設定|済み|中|メンバー)",
  "(?<!已)分享(?!记录|記錄|历史|歷史|设置|設置)",
];
const SEND_CJK = new RegExp([...SEND_CJK_CORE, ...SEND_CJK_SHARE].join("|"), "u");
const SEND_CONTROL_CJK = new RegExp(SEND_CJK_CORE.join("|"), "u");

const SMS_SEND_LABEL = /^\s*(?:(?:sim|slot)\s*\d+\s*[-:·/]?\s*)?(?:sms|mms)(?:\s*(?:\(\s*(?:sim|slot)\s*\d+\s*\)|[-:·/]?\s*(?:sim|slot)?\s*\d+))?\s*$/i;
const isCjkSendText = (t: string, re: RegExp) => CJK_OR_HANGUL.test(t) && nonSpaceLen(t) <= CJK_SENTENCE_MAX_CHARS && re.test(t);
const isSendWord = (t: string) => SEND_LATIN.test(t) || isCjkSendText(t, SEND_CJK);
const isSendControlWord = (t: string) => SEND_CONTROL_LATIN.test(t) || isCjkSendText(t, SEND_CONTROL_CJK);
const isSendText = (t: string) => isSendWord(t) || SMS_SEND_LABEL.test(t);
const SEND_ID = /send/i;
const DONE_LABEL = /^\s*(?:done|완료|完了|完成|listo|terminé|fertig|concluído|pronto)\s*$/iu;
const EDITABLE = /edittext|textfield|textview\b.*editable|searchfield|securetextfield|textarea/i;
const ENTER_KEYCODES = new Set([66, 160]);
const ENTER_KEYS = new Set(["enter", "return"]);
const ICON = /^\s*(?:\[\d+\]\s*)?(?:<[\w.$]*(?:Image|Button|Icon)[\w.$]*[\s/>]|(?:Button|Image|Icon)\b)/;
const SYMBOL_NAME = /^[a-z0-9]+(?:\.[a-z0-9]+)+$/;
const MESSAGE_FIELD = /(?<![\p{L}\p{N}_])(?:message|messages|reply|comment|chat|tweet|post|caption|compose|sms|mms|write|mensaje|mensajes|comentario|comentarios|escribir|responder|redactar|commentaire|commentaires|écrire|répondre|rédiger|nachricht|nachrichten|kommentar|kommentare|schreiben|antworten|verfassen|mensagem|mensagens|comentário|comentários|escrever|redigir)(?![\p{L}\p{N}_])|what'?s on your mind|say something|메시지|문자|답장|댓글|채팅|글쓰기|내용\s*입력|メッセージ|返信|コメント|チャット|テキストを入力|消息|短信|简讯|簡訊|回复|回覆|评论|評論|聊天|输入消息|輸入訊息|发消息|發訊息/iu;
const PAY_SCREEN = /(?<![\p{L}\p{N}_])(?:pay now|checkout|check out|place (?:your )?order|buy now|complete (?:purchase|payment)|confirm (?:payment|purchase|order)|card number|cvv|cvc|pagar ahora|finalizar compra|confirmar pedido|realizar pedido|comprar ahora|número de tarjeta|payer maintenant|passer commande|confirmer la commande|finaliser l'achat|numéro de carte|jetzt bezahlen|zur kasse|bestellung aufgeben|jetzt kaufen|zahlung bestätigen|kartennummer|pagar agora|finalizar pedido|confirmar pagamento|comprar agora|número do cartão)(?![\p{L}\p{N}_])|(?<![\p{L}\p{N}_])(?:pay|pagar|payer|bezahlen|zahlen)\s+[$€£¥₹₩]?\s?\d|결제하기|주문\s*결제|결제\s*진행|주문서|카드\s*번호|바로\s*구매|총\s*결제\s*금액|今すぐ支払|お支払い|注文を確定|レジに進む|カード番号|今すぐ購入|立即支付|确认支付|確認支付|提交订单|提交訂單|去结算|去結算|确认下单|確認下單|立即购买|立即購買|银行卡号|銀行卡號|卡号|卡號/iu;

const PAY_CONFIRM = /(?<![\p{L}\p{N}_])(?:confirm|complete|place (?:your )?order|order now|proceed|continue|checkout|check out|authori[sz]e|confirmar|completar|finalizar|continuar|proceder|autorizar|confirmer|valider|commander|continuer|autoriser|bestätigen|abschließen|fortfahren|weiter|zahlen|autorisieren|concluir|prosseguir)(?![\p{L}\p{N}_])|확인|확정|진행|계속|승인|동의\s*및\s*결제|確定|確認|続行|次へ|承認|确认|確認|继续|繼續|同意并支付|同意並支付|立即/iu;
const PAY_NAV = /^(?:(?:back|navigate up|go back|cancel|close|edit|change|remove|more options|menu|help|info|details|show|hide|add(?: (?:new )?card)?|atrás|volver|cancelar|cerrar|editar|cambiar|eliminar|ayuda|detalles|retour|annuler|fermer|modifier|supprimer|aide|détails|zurück|abbrechen|schließen|bearbeiten|ändern|entfernen|hilfe|voltar|fechar|alterar|remover|ajuda|detalhes)(?![\p{L}\p{N}_])|뒤로|이전|취소|닫기|편집|수정|변경|삭제|더보기|메뉴|도움말|상세|구매\s*복원|戻る|キャンセル|閉じる|編集|変更|削除|メニュー|ヘルプ|詳細|返回|取消|关闭|關閉|编辑|編輯|修改|删除|刪除|菜单|菜單|帮助|幫助|详情|詳情)/iu;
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
const isCompactLabel = (t: string) =>
  wordCount(t) <= 4 && (!CJK_OR_HANGUL.test(t) || nonSpaceLen(t) <= CJK_SHORT_MAX_CHARS);
const sendControlVisible = (all: Line[]) => all.some((l) => !EDITABLE.test(l.raw) &&
  (SEND_ID.test(l.id) || l.texts.some((t) => SMS_SEND_LABEL.test(t) || (isCompactLabel(t) && isSendControlWord(t)))));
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
  if (SMS_SEND_LABEL.test(label) || isCompactLabel(label)) return true;
  const remainder = strippedLabelRemainder(label, childTexts);
  return remainder !== null && isCompactLabel(remainder);
}

function isShortSendLabel(label: string, childTexts: readonly string[]): boolean {
  if (SMS_SEND_LABEL.test(label)) return true;
  if (isCompactLabel(label) && isSendWord(label)) return true;
  const remainder = strippedLabelRemainder(label, childTexts);
  return remainder !== null && isCompactLabel(remainder) && isSendText(remainder);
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

function siblingOverlayOwner(hitIdx: number, tree: TreeIndex): number {
  const { all, hasBoxedNesting } = tree;
  const best = all[hitIdx];
  if (!best || clickable(best) || !isOverlayRole(best) || !best.box) return -1;
  const inHit = (dIdx: number) => (hasBoxedNesting ? isDescendant(dIdx, hitIdx, tree) : isFlatEnclosing(hitIdx, dIdx, all));
  for (const aIdx of ancestorsOf(hitIdx, tree)) {
    const owner = all[aIdx]!;
    if (!owner.box || !near(owner.box, best.box)) continue;
    const hasOtherDescendant = descendantsOf(aIdx, tree).some((dIdx) => dIdx !== hitIdx && !inHit(dIdx));
    if (hasOtherDescendant) return aIdx;
  }
  return -1;
}

function hasSameBoxOverlayChild(cIdx: number, tree: TreeIndex): boolean {
  const c = tree.all[cIdx];
  if (!c?.box || c.displayTexts.length > 0) return false;
  return descendantsOf(cIdx, tree).some((dIdx) => {
    const d = tree.all[dIdx]!;
    return !clickable(d) && isOverlayRole(d) && d.box !== undefined && near(c.box!, d.box) && (hasMeaningfulText(d) || d.id !== "");
  });
}

function overlayControlSendHit(info: ControlOverlayInfo): string | null {
  const labelHit = info.childTexts.length === 0
    ? info.overlayTexts.find(isSendText)
    : info.overlayTexts.find((t) => isShortSendLabel(t, info.childTexts));
  if (labelHit) return labelHit;
  const childHit = info.childTexts.find(isSendText);
  if (childHit) return childHit;
  return info.overlayIds.find(isEnclosingSendId) ?? null;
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
    const overlayControlIndices: number[] = [];
    const addTappedIdx = (idx: number) => {
      if (idx !== -1 && !tappedIndices.includes(idx)) tappedIndices.push(idx);
    };
    const addOverlayControlIdx = (idx: number) => {
      if (idx !== -1 && !overlayControlIndices.includes(idx)) overlayControlIndices.push(idx);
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
      const lineIdx = indexedIndex(all, idx);
      if (lineIdx !== -1 && hasSameBoxOverlayChild(lineIdx, treeIndex)) {
        const line = all[lineIdx]!;
        ids.push(line.id);
        addOverlayControlIdx(lineIdx);
      } else {
        labels.push(...(describeElements(tree).find((e) => e.index === idx)?.texts ?? []));
        if (lineIdx !== -1) {
          const line = all[lineIdx]!;
          ids.push(line.id, ...line.texts);
          addTappedIdx(lineIdx);
        }
      }
    }
    const pt = point(params);
    if (pt) {
      const hitIdx = tappedIndexAtPoint(pt, treeIndex);
      if (hitIdx !== -1) {
        const best = all[hitIdx]!;
        const overlayOwner = siblingOverlayOwner(hitIdx, treeIndex);
        if (overlayOwner !== -1) {
          addOverlayControlIdx(overlayOwner);
        } else {
          ids.push(best.id, ...best.texts);
          pointLabels.push(...best.displayTexts);
          addTappedIdx(hitIdx);
        }
      }
    }
    const all2 = [...labels, ...ids.filter(Boolean)];
    const hit = all2.find(isSendText) ?? ids.find((i) => SEND_ID.test(i));
    if (hit) return hit;

    const wrapperLabels: string[] = [];
    for (const cIdx of overlayControlIndices) {
      const info = controlOverlayInfo(cIdx, treeIndex);
      if (!info) continue;
      const overlayHit = overlayControlSendHit(info);
      if (overlayHit) return overlayHit;
      for (const text of info.overlayTexts) {
        if (info.childTexts.length === 0 || isShortActionText(text, info.childTexts)) wrapperLabels.push(text);
      }
      addTappedIdx(cIdx);
    }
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
const MESSAGE_SIGNAL = /(?<![\p{L}\p{N}_])(?:message|messages|compose|reply|comment|comments|chat|caption|post|tweet|note|notes|subject|body|to|recipient|recipients|sms|mms|write|mensaje|mensajes|comentario|comentarios|escribir|responder|redactar|commentaire|commentaires|écrire|répondre|rédiger|nachricht|nachrichten|kommentar|kommentare|schreiben|antworten|verfassen|mensagem|mensagens|comentário|comentários|escrever|redigir)(?![\p{L}\p{N}_])|what'?s on your mind|say something|메시지|문자|답장|댓글|채팅|글쓰기|내용\s*입력|メッセージ|返信|コメント|チャット|テキストを入力|消息|短信|简讯|簡訊|回复|回覆|评论|評論|聊天|输入消息|輸入訊息|发消息|發訊息/iu;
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
interface ControlOverlayInfo {
  overlayTexts: string[];
  overlayIds: string[];
  childTexts: string[];
}

function controlOverlayInfo(cIdx: number, tree: TreeIndex): ControlOverlayInfo | null {
  const { all, hasBoxedNesting, subtreeEnd } = tree;
  if (cIdx < 0 || cIdx >= all.length) return null;
  const c = all[cIdx]!;
  if (!c.box || !isControl(c) || c.displayTexts.length > 0) return null;

  const desc = descendantsOf(cIdx, tree);
  const overlayTexts: string[] = [];
  const overlayIds: string[] = [];
  const distinctTexts = new Map<string, string>();
  const textChildren: Line[] = [];
  let innerClickableCount = 0;

  for (const dIdx of desc) {
    const d = all[dIdx]!;
    if (editableNode(d) || NOT_ACTION.test(d.raw)) return null;
    if (clickable(d)) {
      innerClickableCount++;
      if (innerClickableCount > 1) return null;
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
      if (d.id && !overlayIds.includes(d.id)) overlayIds.push(d.id);
      continue;
    }
    if (hasMeaningfulText(d)) {
      if (d.box) textChildren.push(d);
      for (const text of d.displayTexts) {
        const key = text.toLowerCase();
        if (!distinctTexts.has(key)) distinctTexts.set(key, text);
      }
      if (distinctTexts.size > 1) return null;
    } else if (
      d.box &&
      !inside(c.box, d.box) &&
      !TEXT_ROLE.test(role(d)) &&
      (IMAGE_ROLE.test(role(d)) || !hasBoxedNesting || subtreeEnd[dIdx] === dIdx) &&
      d.area > 0.5 * c.area
    ) {
      return null;
    }
  }
  for (const child of textChildren) {
    if (!fitsSingleActionGeometry(child, c, true, clickable(child))) return null;
  }
  return { overlayTexts, overlayIds, childTexts: [...distinctTexts.values()] };
}

function controlOverlayLabels(cIdx: number, tree: TreeIndex): string[] {
  const info = controlOverlayInfo(cIdx, tree);
  if (!info || info.overlayTexts.length === 0) return [];
  const out = [...info.overlayTexts];
  const seen = new Set(out.map((t) => t.toLowerCase()));
  for (const child of info.childTexts) {
    const key = child.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(child);
    }
  }
  return out;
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

interface ConsentPhrase {
  readonly text: string;
  readonly isCore: boolean;
  readonly endsWord: boolean;
}

const CONSENT_CORE_PHRASES: readonly string[] = [
  "yes", "yep", "yeah", "yup", "ok", "okay", "sure",
  "continue", "proceed", "go ahead", "go on", "keep going", "go",
  "send", "send it", "send anyway", "send it anyway", "send now", "send it now",
  "confirm", "confirmed", "approve", "approved", "do it", "override",
  "post", "post it", "pay", "pay now", "place order", "place the order",
  "submit", "submit it",
  "that's right", "thats right", "that is right", "correct",
  "it's fine", "its fine", "it is fine", "that's fine", "thats fine", "that is fine", "fine",
  "it's ok", "its ok", "it is ok", "it's okay", "its okay", "it is okay",
  "that one",
  "네", "예", "응",
  "보내", "보내줘", "보내주세요", "보내세요",
  "전송", "전송해", "전송해줘",
  "계속", "계속해", "진행", "진행해",
  "확인", "맞아", "맞아요",
  "결제", "결제해", "결제해줘",
  "주문", "주문해", "주문해줘",
  "그냥 보내", "그냥 보내줘",
  "はい", "送信", "送信して", "送って", "続けて", "続行", "いいよ", "お願いします",
  "是", "好", "好的", "发送", "继续", "确认", "发吧", "发出去",
  "sí", "si", "enviar", "envía", "envia", "envíalo", "envialo",
  "continúa", "continua", "continuar", "adelante", "confirmar",
  "oui", "envoyer", "envoie", "continuer", "vas-y", "confirmer",
  "ja", "senden", "schick", "schicken", "weiter", "fortfahren", "bestätigen",
  "sim", "pode enviar",
];

const CONSENT_MODIFIER_PHRASES: readonly string[] = [
  "and", "&", "then", "please", "pls", "plz", "now", "anyway",
  "그리고", "하고",
  "よ", "ね",
  "y", "et", "und", "e",
  "por favor", "s'il te plaît", "s'il vous plaît", "s'il te plait", "s'il vous plait", "bitte",
];

const LATIN_WORD_CHAR_RE = /[\p{Script=Latin}\p{N}_']/u;
const CONSENT_CLAUSE_SPLIT_RE = /[,;.!、。！，~]+/u;

const CONSENT_PHRASES: readonly ConsentPhrase[] = [
  ...CONSENT_CORE_PHRASES.map((text) => ({
    text,
    isCore: true,
    endsWord: LATIN_WORD_CHAR_RE.test(text[text.length - 1] ?? ""),
  })),
  ...CONSENT_MODIFIER_PHRASES.map((text) => ({
    text,
    isCore: false,
    endsWord: LATIN_WORD_CHAR_RE.test(text[text.length - 1] ?? ""),
  })),
].sort((a, b) => b.text.length - a.text.length);

function normalizeUserReply(reply: string): string {
  return reply.normalize("NFC").replace(/[\u2018\u2019\u02bc]/g, "'").trim();
}

export function isUserSendConfirmation(reply: string): boolean {
  if (typeof reply !== "string") return false;
  const text = normalizeUserReply(reply);
  if (!text || /[?？]/.test(text)) return false;

  const clauses = text
    .toLowerCase()
    .split(CONSENT_CLAUSE_SPLIT_RE)
    .map((segment) => segment.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (clauses.length === 0) return false;

  let hasCore = false;
  for (const clause of clauses) {
    let pos = 0;
    while (pos < clause.length) {
      while (pos < clause.length && clause[pos] === " ") pos++;
      if (pos >= clause.length) break;

      let matched: ConsentPhrase | null = null;
      for (const phrase of CONSENT_PHRASES) {
        if (!clause.startsWith(phrase.text, pos)) continue;
        const nextChar = clause[pos + phrase.text.length];
        if (phrase.endsWord && nextChar !== undefined && LATIN_WORD_CHAR_RE.test(nextChar)) continue;
        matched = phrase;
        break;
      }
      if (!matched) return false;
      if (matched.isCore) hasCore = true;
      pos += matched.text.length;
    }
  }
  return hasCore;
}

export function isBareUserSendConfirmation(reply: string): boolean {
  return isUserSendConfirmation(reply);
}

const KEYBOARD_CONTAINER_RE =
  /^\s*(?:\[\d+\]\s*)?(?:Keyboard\b|<[\w.$]*Keyboard[\w.$]*\b|<[\w.$]+[^>]*\bid="[^"]*(?:inputmethod|keyboard_area|keyboard_holder|soft_keyboard|latin_keyboard|suggestion_strip|ime_keyboard)[^"]*")/i;
const KEYBOARD_NODE_RE =
  /^\s*(?:\[\d+\]\s*)?Key\b|\bid="[^"]*(?:inputmethod|key_pos_|keyboard_key|soft_keyboard|latin_keyboard)[^"]*"/i;
const TRANSIENT_TOAST_RE =
  /<[\w.$]*(?:Snackbar|Toast)[\w.$]*\b|\bid="[^"]*(?:snackbar|toast)[^"]*"|^\s*(?:\[\d+\]\s*)?(?:Toast|Snackbar)\b/i;
const TIME_OF_DAY_RE = /\b\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]\.?m\.?)?\b/gi;
const RELATIVE_TIME_RE = /\b(?:just now|\d+\s*(?:sec(?:ond)?s?|min(?:ute)?s?|h(?:ou)?rs?)\s*ago)\b/gi;
const PURE_SHORT_TIME_RE = /^(?:<time>|\d+\s*(?:s|sec|secs|m|min|mins|h|hr|hrs)|today|yesterday)$/i;
const HEADER_ID_RE =
  /(?:title|toolbar|action_?bar|app_?bar|header|recipient|contact|payee|merchant|account|channel|conversation_?name|thread_?name|address|to_field|to_chip)/i;
const HEADER_CONTAINER_RE = /(?:NavigationBar|Toolbar|ActionBar|AppBarLayout)/i;
const NAV_CHROME_LABEL_RE =
  /^(?:back|navigate up|go back|more options|more|menu|call|voice call|video call|search|close|cancel|info|details|settings|add|attach|emoji|camera|gallery|microphone|voice|voice message|뒤로|이전|더보기|메뉴|통화|검색|닫기|취소)$/iu;
const CURRENCY_AMOUNT_RE =
  /(?:[$€£¥₹₩]\s*\d[\d,]*(?:\.\d+)?|\b\d[\d,]*(?:\.\d+)?\s*(?:원|円|元|USD|EUR|GBP|KRW|JPY|CAD|AUD)\b)/giu;
const ANDROID_PKG_ID_RE = /\bid="([a-z][a-z0-9_]*(?:\.[a-z0-9_]+)+):id\//g;
const IGNORED_ANDROID_PKGS = new Set(["android", "com.android.systemui"]);

const screenLineDepth = (line: string): number => {
  const m = /^(\s*)(?:\[\d+\] ?)?(\s*)/.exec(line)!;
  return m[1]!.length + m[2]!.length;
};

const normalizeScreenText = (text: string): string =>
  text.replace(TIME_OF_DAY_RE, "<time>").replace(RELATIVE_TIME_RE, "<time>").replace(/\s+/g, " ").trim();

function primaryAndroidPackage(screen: string): string {
  const counts = new Map<string, number>();
  for (const m of screen.matchAll(ANDROID_PKG_ID_RE)) {
    const pkg = m[1]!;
    if (IGNORED_ANDROID_PKGS.has(pkg) || /inputmethod|keyboard/i.test(pkg)) continue;
    counts.set(pkg, (counts.get(pkg) ?? 0) + 1);
  }
  let best = "";
  let bestCount = 0;
  for (const [pkg, count] of counts) {
    if (count > bestCount) {
      best = pkg;
      bestCount = count;
    }
  }
  return best;
}

function sameStringSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false;
  for (const item of a) if (!b.has(item)) return false;
  return true;
}

interface SendScreenView {
  app: string;
  androidPkg: string;
  isPay: boolean;
  meaningfulLines: string[];
  meaningfulSet: Set<string>;
  headerSet: Set<string>;
  headerPhones: Set<string>;
  headerEmails: Set<string>;
  amounts: Set<string>;
}

function extractSendScreenView(strippedScreen: string): SendScreenView {
  const kept: string[] = [];
  let skipDepth = -1;
  for (const line of strippedScreen.split("\n")) {
    const depth = screenLineDepth(line);
    if (skipDepth >= 0 && depth > skipDepth) continue;
    skipDepth = -1;
    if (KEYBOARD_CONTAINER_RE.test(line) || TRANSIENT_TOAST_RE.test(line)) {
      skipDepth = depth;
      continue;
    }
    if (KEYBOARD_NODE_RE.test(line)) continue;
    kept.push(line);
  }
  const filtered = kept.join("\n");
  const parsed = lines(filtered);
  const app = appOf(parsed);
  const androidPkg = primaryAndroidPackage(filtered);
  const isPay = payScreen(parsed);

  let maxY = 0;
  for (const l of parsed) {
    if (l.box && l.box[3] > maxY) maxY = l.box[3];
  }

  const meaningfulLines: string[] = [];
  const meaningfulSet = new Set<string>();
  const headerSet = new Set<string>();
  const headerPhones = new Set<string>();
  const headerEmails = new Set<string>();
  const amounts = new Set<string>();
  let headerContainerDepth = -1;
  let firstNonNavText: string | null = null;

  for (const l of parsed) {
    const depth = screenLineDepth(l.raw);
    if (headerContainerDepth >= 0 && depth <= headerContainerDepth) headerContainerDepth = -1;
    if (HEADER_CONTAINER_RE.test(role(l)) || HEADER_ID_RE.test(l.id)) {
      if (headerContainerDepth < 0) headerContainerDepth = depth;
    }
    const inHeaderZone =
      headerContainerDepth >= 0 ||
      HEADER_ID_RE.test(l.id) ||
      (maxY > 0 && l.box !== undefined && l.box[1] < maxY * 0.25 && !EDITABLE.test(l.raw));

    for (const rawText of l.displayTexts) {
      if (isPay) {
        for (const m of rawText.matchAll(CURRENCY_AMOUNT_RE)) {
          amounts.add(m[0]!.replace(/\s+/g, "").toLowerCase());
        }
      }
      const norm = normalizeScreenText(rawText);
      if (!norm || PURE_SHORT_TIME_RE.test(norm)) continue;
      const key = norm.toLowerCase();
      meaningfulLines.push(key);
      meaningfulSet.add(key);

      const isNavChrome = NAV_CHROME_LABEL_RE.test(norm);
      if (!isNavChrome && firstNonNavText === null) firstNonNavText = key;

      const isDestinationText =
        !isNavChrome &&
        (inHeaderZone || /^(?:to|recipient|from|account|merchant|payee)\s*:/i.test(norm));
      if (isDestinationText) {
        headerSet.add(key);
        for (const p of phonesIn(rawText)) headerPhones.add(phoneParts(p).digits);
        for (const e of emailsIn(rawText)) headerEmails.add(e);
      }
    }
  }

  if (headerSet.size === 0 && firstNonNavText !== null) {
    headerSet.add(firstNonNavText);
  }

  return { app, androidPkg, isPay, meaningfulLines, meaningfulSet, headerSet, headerPhones, headerEmails, amounts };
}

export function sameSendScreen(refusedScreen: string, currentScreen: string): boolean {
  if (typeof refusedScreen !== "string" || typeof currentScreen !== "string") return false;
  const aRaw = fastScreen(refusedScreen).trim();
  const bRaw = fastScreen(currentScreen).trim();
  if (!aRaw || !bRaw) return false;
  if (aRaw === bRaw) return true;

  const a = extractSendScreenView(aRaw);
  const b = extractSendScreenView(bRaw);
  if (a.app !== b.app) return false;
  if (a.androidPkg && b.androidPkg && a.androidPkg !== b.androidPkg) return false;
  if (a.meaningfulSet.size === 0 || b.meaningfulSet.size === 0) return false;
  if (a.isPay !== b.isPay) return false;
  if (a.isPay && !sameStringSet(a.amounts, b.amounts)) return false;
  if (!sameStringSet(a.headerPhones, b.headerPhones)) return false;
  if (!sameStringSet(a.headerEmails, b.headerEmails)) return false;
  if ((a.headerSet.size > 0 || b.headerSet.size > 0) && !sameStringSet(a.headerSet, b.headerSet)) return false;

  if (
    a.meaningfulLines.length === b.meaningfulLines.length &&
    a.meaningfulLines.every((line, idx) => line === b.meaningfulLines[idx])
  ) {
    return true;
  }

  let shared = 0;
  let removed = 0;
  for (const item of a.meaningfulSet) {
    if (b.meaningfulSet.has(item)) shared++;
    else removed++;
  }
  let added = 0;
  for (const item of b.meaningfulSet) {
    if (!a.meaningfulSet.has(item)) added++;
  }
  if (shared === 0) return false;
  const union = a.meaningfulSet.size + added;
  if (added === 0 || removed === 0) return shared / union >= 0.6;
  return added <= 2 && removed <= 2 && shared / union >= 0.75;
}

const SEND_CHECK_TASK_DEFAULT_MAX = 4_000;
const USER_REPLY_MARKER = "\nUser reply: ";

function trimSendTaskPiece(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  if (maxChars <= 1) return text.slice(0, Math.max(0, maxChars));
  let end = maxChars - 1;
  const last = text.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff && end > 1) end--;
  return `${text.slice(0, end).trimEnd()}…`;
}

export function combineSendCheckTask(
  priorTask: string,
  userReply: string,
  fits: (task: string) => boolean = (task) => task.replace(/\s+/g, " ").length <= SEND_CHECK_TASK_DEFAULT_MAX,
): string {
  const prior = priorTask.trim();
  const reply = userReply.trim();
  if (!prior) return reply;
  if (!reply) return prior;
  if (prior === reply || prior.endsWith(`${USER_REPLY_MARKER}${reply}`)) return prior;
  const combined = `${prior}${USER_REPLY_MARKER}${reply}`;
  if (fits(combined)) return combined;

  const normPrior = prior.replace(/\s+/g, " ");
  const normReply = reply.replace(/\s+/g, " ");
  const markerLen = USER_REPLY_MARKER.replace(/\s+/g, " ").length;
  let limit = SEND_CHECK_TASK_DEFAULT_MAX;
  while (limit > markerLen + 2) {
    const available = limit - markerLen;
    const half = Math.floor(available / 2);
    let priorBudget: number;
    let replyBudget: number;
    if (normReply.length <= half) {
      replyBudget = normReply.length;
      priorBudget = available - replyBudget;
    } else if (normPrior.length <= half) {
      priorBudget = normPrior.length;
      replyBudget = available - priorBudget;
    } else {
      replyBudget = half;
      priorBudget = available - replyBudget;
    }
    const candidate = `${trimSendTaskPiece(normPrior, priorBudget)}${USER_REPLY_MARKER}${trimSendTaskPiece(normReply, replyBudget)}`;
    if (fits(candidate)) return candidate;
    limit = Math.floor(limit / 2);
  }
  return trimSendTaskPiece(normReply, Math.max(1, limit));
}
