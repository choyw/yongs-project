const M = Modifier, P = ColorProvider;
const K = { ground: P("#F3F1EC", "#1B2430"), ink: P("#1F2A37", "#F1EEE6"), soft: P("#59616E", "#B4BAC4"), box: P("#FFFFFF", "#263242"), mate: P("#F5EAD3", "#4A3B1C"), onMate: P("#6F4707", "#F2D9A0"), accent: P("#2F4A68", "#A9C4E4"), onAccent: P("#FFFFFF", "#14202E"), track: P("#D9D5CB", "#3A4656"), gold: P("#8A5A0B", "#E3B95B"), late: P("#A4332B", "#F0958C") };
const edge = ctx => (ctx.width < 150 || ctx.height < 130 ? 16 : 20);
const say = (text, size, weight, color, m = M, more) => Text(String(text), m, { fontSize: size, fontWeight: weight, color, letterSpacing: 0, maxLines: 1, overflow: TextOverflow.Ellipsis, ...(more?.maxLines > 1 && size < 20 ? { lineHeight: size * 1.3 } : {}), ...more });
const disc = (icon, says, onClick, fill, ink, m = M, size = 40, enabled = true) => FilledIconButton(m.size(size), { onClick, enabled, colors: IconButtonDefaults.filledIconButtonColors({ containerColor: fill, contentColor: ink }) }, Icon(icon, M.size(20), { bold: true, contentDescription: says }));
const tick = (done, ring, fill, mark, says) => Box((done ? M.size(22).background(fill, CircleShape) : M.size(22).border(2, ring, CircleShape)).semantics({ contentDescription: says }), { contentAlignment: Alignment.Center }, done ? Icon("check", M.size(14), { tint: mark, bold: true }) : null);
const wide = t => [...t].reduce((w, c) => w + (c === " " ? 0.3 : c > "\u2E7F" ? 1.05 : 0.62), 0);   // the width of a text, in font sizes
const pick = (texts, size, room) => texts.find(t => wide(t) * size <= room * 0.92) ?? texts[texts.length - 1];
const isFull = s => s.items.length >= 84 || unescape(encodeURIComponent(JSON.stringify(s))).length > 60000;
const midnights = (now, n = 3) => Array.from({ length: n }, (_, i) => { const d = new Date(now); return { at: new Date(d.getFullYear(), d.getMonth(), d.getDate() + i + 1).getTime() + 1000, state: {} }; });

// Reminders: what the daily scheduled task found in the mail and the calendars
const HOUR = 3600000, OLD = 49 * HOUR;
const text = (v, most) => (typeof v === "string" ? [...v.trim()].slice(0, most).join("") : "");
const reminders = s => (s.feed?.items ?? []).filter(r => !s.hidden.includes(r.id)).map(r => ({ ...r, done: s.checked.includes(r.id) }));
const ageOf = ctx => { const at = ctx.state.feed?.at; return at && ctx.now - at > OLD ? Math.floor((ctx.now - at) / (24 * HOUR)) : 0; };
const diffOf = (day, now) => { const p = /^(\d{4})-(\d\d)-(\d\d)$/.exec(day ?? ""); if (!p) return null; const n = new Date(now); return Math.round((new Date(+p[1], p[2] - 1, +p[3]) - new Date(n.getFullYear(), n.getMonth(), n.getDate())) / (24 * HOUR)); };
const whenOf = (r, now, tight) => {
  const diff = diffOf(r.day, now);
  if (diff === null) return "";
  const date = +r.day.slice(5, 7) + "/" + +r.day.slice(8, 10);
  if (diff < 0) return -diff + "일 지남";
  if (diff < 2) return (diff ? "내일" : "오늘") + (r.time && !(tight && diff) ? " " + r.time : "");
  return tight ? "D-" + diff : "D-" + diff + " · " + date + (r.time ? " " + r.time : "");
};
// A date in what the person types: "12/31 보고서", "내일 계약서", "오늘", "모레"
const pad = n => String(n).padStart(2, "0"), iso = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const dueOf = (words, now) => {
  const n = new Date(now), today = new Date(n.getFullYear(), n.getMonth(), n.getDate()), near = /(^|\s)(오늘|내일|모레)(?=\s|$)/.exec(words), md = /(^|\s)(\d{1,2})[\/.](\d{1,2})(?=\s|$)/.exec(words);
  if (md && +md[2] >= 1 && +md[2] <= 12 && +md[3] >= 1 && +md[3] <= 31) {
    let d = new Date(today.getFullYear(), +md[2] - 1, +md[3]);
    if (d.getMonth() !== +md[2] - 1) return "";
    if (today - d > 60 * 24 * HOUR) d = new Date(today.getFullYear() + 1, +md[2] - 1, +md[3]);
    return iso(d);
  }
  return near ? iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() + ["오늘", "내일", "모레"].indexOf(near[2]))) : "";
};
const logo = (s, size) => Box(M.size(s).background(K.accent, RoundedCornerShape(s * 0.28)).semantics({ contentDescription: "알파플러스" }), { contentAlignment: Alignment.Center }, Text("A+", { fontSize: size, fontWeight: FontWeight.Bold, color: K.onAccent, letterSpacing: 0, maxLines: 1 }));

widget = {
  initialState: { items: [], next: 1, feed: null, checked: [], hidden: [] },
  refreshMinutes: 60,
  async load(ctx) {
    const d = storage.get("data", null), s = ctx.state;
    if (!d || typeof d !== "object" || !Array.isArray(d.items)) return;
    const seen = new Set(), items = [];
    for (const r of d.items) {
      const id = text(r?.id, 200), title = text(r?.title, 80);
      if (!id || !title || seen.has(id) || items.length >= 15) continue;
      seen.add(id);
      items.push({ id, title, meet: r.kind === "meet", note: text(r.note, 140), day: text(r.day, 10), time: text(r.time, 5) });
    }
    const order = r => (r.day || "9999") + (r.time || "24:00");
    items.sort((a, b) => (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0));
    s.feed = { at: Date.parse(d.at) || 0, items };
    s.checked = s.checked.filter(id => seen.has(id));
  },
  timeline(ctx) {
    const at = ctx.state.feed?.at, days = midnights(ctx.now);
    const old = at ? [2, 3, 4].map((n, i) => ({ at: at + (i ? n * 24 : 49) * HOUR + 1000, state: {} })).filter(e => e.at > ctx.now) : [];
    return [...days, ...old].sort((a, b) => a.at - b.at);
  },
  actions: {
    add(ctx, a) {
      const words = String(a?.text ?? "").trim();
      if (!words) throw new Error("empty");
      if (isFull(ctx.state)) throw new Error("full");
      ctx.state.items = [{ id: ctx.state.next++, text: words, done: false, day: dueOf(words, ctx.now) }, ...ctx.state.items];
    },
    toggle(ctx, a) { ctx.state.items = ctx.state.items.map(i => (i.id === a.id ? { ...i, done: a.value ?? !i.done } : i)); },
    check(ctx, a) {
      const s = ctx.state, on = a.value ?? !s.checked.includes(a.id), rest = s.checked.filter(id => id !== a.id);
      s.checked = on ? [...rest, a.id] : rest;
    },
    clear(ctx) {
      const s = ctx.state;
      s.items = s.items.filter(i => !i.done);
      s.hidden = [...s.hidden, ...s.checked].slice(-60);
      s.checked = [];
    },
  },
  render(ctx) {
    const W = ctx.width, H = ctx.height, E = edge(ctx), isWide = ctx.size === "wide", flat = H < 160, high = H >= 280;
    const found = reminders(ctx.state), age = ageOf(ctx), old = age ? age + "일 전" : "";
    const list = [...found.map(r => ({ key: "r" + r.id, text: r.title, done: r.done, act: action("check", { id: r.id }), r })), ...ctx.state.items.map(i => ({ key: "i" + i.id, text: i.text, done: i.done, act: action("toggle", { id: i.id }), r: i.day ? { own: true, day: i.day, time: "", note: "" } : null }))]
      .map((i, x) => ({ ...i, x, order: i.r?.day ? i.r.day + (i.r.time || "24:00") : "9999" })).sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : a.x - b.x));
    const dated = list.filter(i => i.r), due = list.filter(i => !i.done && i.r && (diffOf(i.r.day, ctx.now) ?? 1) <= 0).length;
    const n = list.length, got = list.filter(i => i.done).length, left = n - got, full = isFull(ctx.state);
    const headW = isWide ? (W >= 300 ? Math.round(W * 0.4) : 112) : W;
    const listW = isWide ? W - headW - E : W - 2 * E, narrow = listW < 120, rs = narrow ? 13 : 15;
    const textW = listW - (narrow ? 30 : 34), longest = Math.max(0, ...dated.map(i => Math.min(40, wide(i.text)))), oneLine = longest * 15 <= textW * 0.9, ts = oneLine || (textW >= 120 && longest * 15 <= textW * 1.5) ? 15 : 13, notes = textW >= 230;
    const p = (!dated.length ? 44 : notes || !oneLine ? 62 : 54) * Math.min(ctx.fontScale, 1.2);   // a row's height
    const words = full ? ["가득 참", "가득"] : n === 0 ? ["할 일 없음", "할 일"] : !left ? ["모두 완료", "완료"] : due ? ["오늘까지 " + due + "개", "오늘 " + due + "개", due + "개"] : ["할 일 " + left + "개 남음", left + "개 남음", left + "개"];
    const aged = age ? [...words.map(w => w + " · " + old), old] : words;
    const add = disc("add", full ? "가득 참" : "추가", action("add"), K.accent, K.onAccent, M, 40, !full);

    const under = (r, done) => {
      const diff = diffOf(r.day, ctx.now), ink = done ? K.soft : diff === null || diff > 1 ? K.accent : diff < 0 ? K.late : K.gold, kind = r.own ? "할 일" : r.meet ? "일정" : "메일", when = pick([whenOf(r, ctx.now, false), whenOf(r, ctx.now, true)], 13, (textW - (narrow ? 0 : 26)) * 0.95);
      return Row(M.fillMaxWidth(), { horizontalArrangement: Arrangement.spacedBy(6), verticalAlignment: Alignment.CenterVertically },
        narrow ? null : Icon(r.own ? "checklist" : r.meet ? "calendar" : "email", M.size(20), { tint: ink, contentDescription: when ? kind : "" }),
        say(when || kind, 13, FontWeight.Bold, ink), notes && r.note ? say(r.note, 13, FontWeight.Normal, K.soft, M.weight(1), { maxLines: 2 }) : null);
    };
    const row = (x, i, k) => {
      const two = !i.r && (isWide ? H - 24 : high ? p * k : H - 2 * E - 40) / k >= rs * 2.6 * ctx.fontScale + 6;
      return Row(M.fillMaxWidth().fillParentMaxHeight(1 / k).toggleable(i.done, i.act), { horizontalArrangement: Arrangement.spacedBy(narrow ? 8 : 12), verticalAlignment: Alignment.CenterVertically },
        tick(i.done, K.soft, K.accent, K.onAccent, (i.done ? "완료, " : "미완료, ") + (x + 1) + "번"),
        i.r ? Column(M.weight(1), { verticalArrangement: Arrangement.spacedBy(2) }, say(i.text, ts, FontWeight.SemiBold, i.done ? K.soft : K.ink, M, { maxLines: oneLine ? 1 : 2 }), under(i.r, i.done))
          : say(i.text, rs, FontWeight.Medium, i.done ? K.soft : K.ink, M.weight(1), { maxLines: two ? 2 : 1 }));
    };
    const clearRow = k => Row(M.fillMaxWidth().fillParentMaxHeight(1 / k).clickable(action("clear")), { horizontalArrangement: Arrangement.spacedBy(narrow ? 8 : 12), verticalAlignment: Alignment.CenterVertically },
      narrow ? null : Box(M.size(22), { contentAlignment: Alignment.Center }, Icon("trash", M.size(20), { tint: K.soft })), say(listW < 200 ? "완료 지우기" : "완료 " + got + "개 지우기", rs, FontWeight.Medium, K.soft, M.weight(1)));
    const rows = (m, k) => LazyColumn(m, itemsIndexed(list, { key: (x, i) => i.key }, (x, i) => row(x, i, k)), item({ key: "clear" }, got ? clearRow(k) : Box(M.fillMaxWidth().fillParentMaxHeight(1 / k))));
    const empty = m => Column(m.background(K.box, RoundedCornerShape(16)).padding(12), { verticalArrangement: Arrangement.Center, horizontalAlignment: Alignment.CenterHorizontally },
      H >= 200 ? [Icon("checklist", M.size(32), { tint: K.accent }), Spacer(M.height(8))] : null, say("비어 있음", 15, FontWeight.Medium, K.soft));

    if (isWide) {
      const room = headW - 2 * E, k = Math.max(1, Math.floor((H - 24) / p)), urgent = due && left && !full, value = pick(flat ? aged : urgent ? [due + "개"] : words, flat ? 17 : 20, room), name = urgent ? "오늘까지" : "할 일";
      const head = Column(M.fillMaxHeight().width(headW).padding(E),
        flat ? say(value, 17, FontWeight.SemiBold, K.ink) : [Row({ verticalAlignment: Alignment.CenterVertically, horizontalArrangement: Arrangement.spacedBy(6) }, logo(24, 15), say(old ? pick([name + " · " + old, old], 15, room - 30) : pick([name, "오늘"], 15, room - 30), 15, FontWeight.Normal, K.soft)), Spacer(M.height(4)), say(value, 20, FontWeight.Bold, K.ink)],
        Spacer(M.weight(1)), add);
      return Surface({ color: K.ground, contentColor: K.ink }, Row(M.fillMaxSize(), head,
        n ? rows(M.weight(1).fillMaxHeight().padding({ end: E, vertical: 12 }), k) : empty(M.weight(1).fillMaxHeight().padding({ end: 16, vertical: 16 }))));
    }

    const mark = W >= 170, title = pick(high && n && !full ? (old ? ["할 일 · " + old, old] : ["할 일"]) : aged, 17, W - 2 * E - 48 - (mark ? 36 : 0));
    const head = Row(M.fillMaxWidth().padding({ horizontal: E, top: E }).height(40), { verticalAlignment: Alignment.CenterVertically }, mark ? [logo(28, 15), Spacer(M.width(8))] : null, say(title, 17, FontWeight.Bold, K.ink, M.weight(1)), Spacer(M.width(8)), add);
    const first = Column(M.weight(1).fillMaxWidth().padding({ start: 16, end: 16, top: 8, bottom: 16 }).clip(RoundedCornerShape(16)).background(K.accent).clickable(action("add")).padding(12).semantics({ contentDescription: "첫 할 일 추가" }), { verticalArrangement: Arrangement.Center, horizontalAlignment: Alignment.CenterHorizontally },
      Icon("add", M.size(48), { tint: K.onAccent, bold: true }), Spacer(M.height(8)), say(pick(["첫 할 일 추가", "추가"], 15, W - 60), 15, FontWeight.Normal, K.onAccent));
    if (!high || n === 0) { const k = Math.max(1, Math.floor((H - 2 * E - 40) / p)); return Surface({ color: K.ground, contentColor: K.ink }, Column(M.fillMaxSize(), head,
      n === 0 ? (high ? first : empty(M.weight(1).fillMaxWidth().padding({ start: 16, end: 16, top: 8, bottom: 16 }))) : rows(M.weight(1).padding({ horizontal: E, top: 8, bottom: E - 8 }), k))); }
    const slim = W < 170, room = H - 2 * E - 48 - (slim ? 88 : 76), kMax = Math.max(1, Math.floor(room / p)), k = Math.min(n + 1, kMax);
    const plate = (m, value, name, fill, ink) => slim
      ? Row(m.fillMaxWidth().background(fill, RoundedCornerShape(12)).padding({ horizontal: 12 }), { verticalAlignment: Alignment.CenterVertically }, say(name, 15, FontWeight.Medium, ink, M.weight(1)), say(value, 17, FontWeight.Bold, ink))
      : Column(m.fillMaxHeight().background(fill, RoundedCornerShape(16)).padding({ horizontal: 14, vertical: 10 }), { verticalArrangement: Arrangement.Center }, say(value, 28, FontWeight.Bold, ink), Spacer(M.height(4)), say(name, 15, FontWeight.Medium, ink));
    const plates = [plate(M.weight(1), due, slim ? "오늘" : pick(["오늘까지", "오늘"], 15, (W - 40) / 2 - 28), K.mate, K.onMate), plate(M.weight(1), left, "남음", K.accent, K.onAccent)];
    const top = slim ? Column(M.weight(1).fillMaxWidth().padding({ horizontal: 16, top: 8, bottom: 8 }), { verticalArrangement: Arrangement.spacedBy(8) }, plates)
      : Row(M.weight(1).fillMaxWidth().padding({ horizontal: 16, top: 8, bottom: 8 }), { horizontalArrangement: Arrangement.spacedBy(8) }, plates);
    return Surface({ color: K.ground, contentColor: K.ink }, Column(M.fillMaxSize(), head, top, rows(M.fillMaxWidth().height(k * room / kMax).padding({ horizontal: E }), k), Spacer(M.height(E - 8))));
  },
};
