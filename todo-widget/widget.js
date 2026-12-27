const M = Modifier, P = ColorProvider;
const K = { ground: P("#F3D350", "#2F2601"), ink: P("#261F01", "#F7F2DF"), soft: P("#564802", "#C4BDA1"), box: P("#E6C103", "#403400"), mate: P("#FFFFFF", "#A5DDFE"), onMate: P("#261F01", "#2F2601"), accent: P("#564700", "#E2C65B"), onAccent: P("#FFFFFF", "#2F2601"), track: P("#C8AD3F", "#5F5736") };
const edge = ctx => (ctx.width < 150 || ctx.height < 130 ? 16 : 20);
const say = (text, size, weight, color, m = M, more) => Text(String(text), m, { fontSize: size, fontWeight: weight, color, letterSpacing: 0, maxLines: 1, overflow: TextOverflow.Ellipsis, ...(more?.maxLines > 1 && size < 20 ? { lineHeight: size * 1.3 } : {}), ...more });
const disc = (icon, says, onClick, fill, ink, m = M, size = 40, enabled = true) => FilledIconButton(m.size(size), { onClick, enabled, colors: IconButtonDefaults.filledIconButtonColors({ containerColor: fill, contentColor: ink }) }, Icon(icon, M.size(20), { bold: true, contentDescription: says }));
const tick = (done, ring, fill, mark, says) => Box((done ? M.size(22).background(fill, CircleShape) : M.size(22).border(2, ring, CircleShape)).semantics({ contentDescription: says }), { contentAlignment: Alignment.Center }, done ? Icon("check", M.size(14), { tint: mark, bold: true }) : null);
const wide = t => [...t].reduce((w, c) => w + (c === " " ? 0.3 : c > "\u2E7F" ? 1.05 : 0.62), 0);   // the width of a text, in font sizes
const pick = (texts, size, room) => texts.find(t => wide(t) * size <= room * 0.92) ?? texts[texts.length - 1];
const isFull = s => s.items.length >= 99 || unescape(encodeURIComponent(JSON.stringify(s))).length > 60000;

widget = {
  initialState: { items: [], next: 1 },
  actions: {
    add(ctx, a) {
      const text = String(a?.text ?? "").trim();
      if (!text) throw new Error("empty");
      if (isFull(ctx.state)) throw new Error("full");
      ctx.state.items = [{ id: ctx.state.next++, text, done: false }, ...ctx.state.items];
    },
    toggle(ctx, a) { ctx.state.items = ctx.state.items.map(i => (i.id === a.id ? { ...i, done: a.value ?? !i.done } : i)); },
    clear(ctx) { ctx.state.items = ctx.state.items.filter(i => !i.done); },
  },
  render(ctx) {
    const W = ctx.width, H = ctx.height, E = edge(ctx), isWide = ctx.size === "wide", flat = H < 160, high = H >= 280;
    const list = ctx.state.items, n = list.length, got = list.filter(i => i.done).length, left = n - got, full = isFull(ctx.state);
    const total = n + (got ? 1 : 0), p = 44 * Math.min(ctx.fontScale, 1.2);
    const headW = isWide ? (W >= 300 ? Math.round(W * 0.4) : 112) : W;
    const listW = isWide ? W - headW - E : W - 2 * E, narrow = listW < 120, rs = narrow ? 13 : 15;
    const words = full ? ["가득 참", "가득"] : n === 0 ? ["할 일 없음", "할 일"] : left ? ["할 일 " + left + "개 남음", left + "개 남음", left + "개"] : ["모두 완료", "완료"];
    const add = disc("add", full ? "가득 참" : "추가", action("add"), K.accent, K.onAccent, M, 40, !full);

    const row = (x, i, k) => {
      const two = (isWide ? H - 24 : high ? p * k : H - 2 * E - 40) / k >= rs * 2.6 * ctx.fontScale + 6;
      return Row(M.fillMaxWidth().fillParentMaxHeight(1 / k).toggleable(i.done, action("toggle", { id: i.id })), { horizontalArrangement: Arrangement.spacedBy(narrow ? 8 : 12), verticalAlignment: Alignment.CenterVertically },
        tick(i.done, K.soft, K.accent, K.onAccent, (i.done ? "완료, " : "미완료, ") + (x + 1) + "번"), say(i.text, rs, FontWeight.Medium, i.done ? K.soft : K.ink, M.weight(1), { maxLines: two ? 2 : 1 }));
    };
    const clearRow = k => Row(M.fillMaxWidth().fillParentMaxHeight(1 / k).clickable(action("clear")), { horizontalArrangement: Arrangement.spacedBy(narrow ? 8 : 12), verticalAlignment: Alignment.CenterVertically },
      narrow ? null : Box(M.size(22), { contentAlignment: Alignment.Center }, Icon("trash", M.size(20), { tint: K.soft })), say(listW < 200 ? "완료 지우기" : "완료 " + got + "개 지우기", rs, FontWeight.Medium, K.soft, M.weight(1)));
    const rows = (m, k) => LazyColumn(m, itemsIndexed(list, { key: (x, i) => "i" + i.id }, (x, i) => row(x, i, k)), item({ key: "clear" }, got ? clearRow(k) : Box(M.fillMaxWidth().fillParentMaxHeight(1 / k))));
    const empty = m => Column(m.background(K.box, RoundedCornerShape(16)).padding(12), { verticalArrangement: Arrangement.Center, horizontalAlignment: Alignment.CenterHorizontally },
      H >= 200 ? [Icon("checklist", M.size(32), { tint: K.accent }), Spacer(M.height(8))] : null, say("비어 있음", 15, FontWeight.Medium, K.soft));

    if (isWide) {
      const room = headW - 2 * E, k = Math.max(1, Math.floor((H - 24) / p)), value = pick(words, flat ? 17 : 20, room);
      const head = Column(M.fillMaxHeight().width(headW).padding(E),
        flat ? say(value, 17, FontWeight.SemiBold, K.ink) : [say("할 일", 15, FontWeight.Normal, K.soft), Spacer(M.height(4)), say(value, 20, FontWeight.Bold, K.ink)],
        Spacer(M.weight(1)), add);
      return Surface({ color: K.ground, contentColor: K.ink }, Row(M.fillMaxSize(), head,
        n ? rows(M.weight(1).fillMaxHeight().padding({ end: E, vertical: 12 }), k) : empty(M.weight(1).fillMaxHeight().padding({ end: 16, vertical: 16 }))));
    }

    const title = pick(high && n && !full ? ["할 일"] : words, 17, W - 2 * E - 48);
    const head = Row(M.fillMaxWidth().padding({ horizontal: E, top: E }).height(40), { verticalAlignment: Alignment.CenterVertically }, say(title, 17, FontWeight.Bold, K.ink, M.weight(1)), Spacer(M.width(8)), add);
    const first = Column(M.weight(1).fillMaxWidth().padding({ start: 16, end: 16, top: 8, bottom: 16 }).clip(RoundedCornerShape(16)).background(K.accent).clickable(action("add")).padding(12).semantics({ contentDescription: "첫 할 일 추가" }), { verticalArrangement: Arrangement.Center, horizontalAlignment: Alignment.CenterHorizontally },
      Icon("add", M.size(48), { tint: K.onAccent, bold: true }), Spacer(M.height(8)), say(pick(["첫 할 일 추가", "추가"], 15, W - 60), 15, FontWeight.Normal, K.onAccent));
    if (!high || n === 0) { const k = Math.max(1, Math.floor((H - 2 * E - 40) / p)); return Surface({ color: K.ground, contentColor: K.ink }, Column(M.fillMaxSize(), head,
      n === 0 ? (high ? first : empty(M.weight(1).fillMaxWidth().padding({ start: 16, end: 16, top: 8, bottom: 16 }))) : rows(M.weight(1).padding({ horizontal: E, top: 8, bottom: E - 8 }), k))); }
    const slim = W < 170, room = H - 2 * E - 48 - (slim ? 88 : 76), kMax = Math.max(1, Math.floor(room / p)), k = Math.min(n + 1, kMax);
    const plate = (m, value, name, fill, ink) => slim
      ? Row(m.fillMaxWidth().background(fill, RoundedCornerShape(12)).padding({ horizontal: 12 }), { verticalAlignment: Alignment.CenterVertically }, say(name, 15, FontWeight.Medium, ink, M.weight(1)), say(value, 17, FontWeight.Bold, ink))
      : Column(m.fillMaxHeight().background(fill, RoundedCornerShape(16)).padding({ horizontal: 14, vertical: 10 }), { verticalArrangement: Arrangement.Center }, say(value, 28, FontWeight.Bold, ink), Spacer(M.height(4)), say(name, 15, FontWeight.Medium, ink));
    const plates = [plate(M.weight(1), left, "남음", K.accent, K.onAccent), plate(M.weight(1), got, "완료", K.mate, K.onMate)];
    const top = slim ? Column(M.weight(1).fillMaxWidth().padding({ horizontal: 16, top: 8, bottom: 8 }), { verticalArrangement: Arrangement.spacedBy(8) }, plates)
      : Row(M.weight(1).fillMaxWidth().padding({ horizontal: 16, top: 8, bottom: 8 }), { horizontalArrangement: Arrangement.spacedBy(8) }, plates);
    return Surface({ color: K.ground, contentColor: K.ink }, Column(M.fillMaxSize(), head, top, rows(M.fillMaxWidth().height(k * room / kMax).padding({ horizontal: E }), k), Spacer(M.height(E - 8))));
  },
};
