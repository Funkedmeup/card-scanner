// Card shows. A show has a name, a date, starting cash and a binder: the cards from My cards that come along. Every deal is logged with the prices of
// that moment, moves cards in and out of My cards and the binder, and adds up to what was made that day.
let shows = mem.get('shows', []), deal = mem.get('deal', null), at = null; // at: the show on screen
// show: {id, name, date, cash, cur, bring: {uid: how many}, start: {value, cash, at} once the first deal begins, deals: [...]}
// deal: the one being put together: {show, pct, out, in, note}. Its cards are in the trays 'mine' and 'theirs'.
const storeShows = () => { const a = mem.set('shows', shows), b = mem.set('deal', deal); return a && b; };
const here = (v, u) => conv(v, u)[0], sumOf = l => l.reduce((s, c) => s + (each(c) || 0) * (c.qty || 1), 0), countOf = l => l.reduce((s, c) => s + (c.qty || 1), 0);
const plusMoney = n => (n < -.004 ? '−' : n > .004 ? '+' : '') + plainMoney(Math.abs(n)), tone = (e, n) => { e.classList.toggle('up', n > .004); e.classList.toggle('down', n < -.004); };
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }, niceDay = d => { const [y, m, n] = d.split('-').map(Number); return new Date(y, m - 1, n).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: y === new Date().getFullYear() ? undefined : 'numeric' }); };
const binderOf = s => saved.filter(c => s.bring[c.uid] > 0).map(c => ({ c, n: Math.min(s.bring[c.uid], c.qty || 1) })), binderValue = s => binderOf(s).reduce((t, { c, n }) => t + (each(c) || 0) * n, 0), binderCount = s => binderOf(s).reduce((t, x) => t + x.n, 0);
const madeIn = s => s.deals.reduce((t, d) => t + here(d.up, d.cur), 0), cashIn = s => s.deals.reduce((t, d) => t + here(d.in - d.out, d.cur), 0);
const btn = (text, cls, f) => { const b = el('button', text); if (cls) b.className = cls; b.onclick = f; return b; };
const line = (a, b, cls) => { const d = el('div'); d.className = 'ln' + (cls ? ' ' + cls : ''); d.append(el('span', a), el('b', b)); return d; };

/* ---------- the trays ---------- */
/* The camera fills one tray at a time: the everyday one, cards for a show's binder, my side of a deal, or theirs. */
function usePool(name) {
  pools[pool] = tray; pool = name; tray = pools[name]; mem.set('pool', pool); saveTray(); drawPool(); drawTray(); catchUp();
}
function drawPool() {
  const s = shows.find(x => x.id === (deal?.show ?? at)), on = pool !== 'tray'; $('cam').classList.toggle('pooled', on); $('foot2').hidden = !on; $('nav1').hidden = on; $('toTrade').hidden = on; if (!on) { $('trayNone').lastChild.textContent = 'Scanned cards collect here'; return; }
  $('trayNone').lastChild.textContent = pool === 'binder' ? `Scan the cards you’re bringing${s ? ' to ' + s.name : ''}` : pool === 'mine' ? 'Scan the cards you’re giving' : 'Scan the cards you’re getting';
  if (pool === 'binder') return $('foot2').replaceChildren(btn('Cancel', '', () => { pools.binder = tray = []; usePool('tray'); openShow(at); }), btn(tray.length ? `Add ${cards(countOf(tray))} to binder` : 'Done', 'go2', binderDone));
  const tab = (p, t) => { const b = btn('', '', () => usePool(p)); b.append(t, el('b', plainMoney(sumOf(p === pool ? tray : pools[p])))); b.setAttribute('aria-pressed', p === pool); return b; };
  $('foot2').replaceChildren(tab('mine', 'My side'), tab('theirs', 'Their side'), btn('Review', 'go2', openDeal));
}
/* A card scanned on my side is one I already have: it takes on the finish, grade and price set in My cards. */
function findMine(c, used) {
  const s = shows.find(x => x.id === deal?.show), left = x => (x.qty || 1) - (used?.get(x.uid) || 0), name = x => x.kinds?.[x.kind]?.label;
  const l = saved.filter(x => x.id === c.id && Grade.name(x.grade) === Grade.name(c.grade) && left(x) > 0); return l.find(x => x.uid === c.src) || l.sort((a, b) => (s?.bring[b.uid] > 0) - (s?.bring[a.uid] > 0) || (name(b) === name(c)) - (name(a) === name(c)) || (condOf(b) === condOf(c)) - (condOf(a) === condOf(c)))[0] || null;
}
function adopt(c) { if (pool !== 'mine' || c.src) return; const m = findMine(c); if (m) { c.src = m.uid; if (m.kinds) { c.kinds = m.kinds; c.kind = m.kind; } if (m.own) c.own = { ...m.own }; if (m.mark) c.mark = m.mark; if (condTag(m)) c.cond = condOf(m); } }

/* ---------- list of shows ---------- */
function openShows() { getRates(); drawShows(); show('shows'); }
function drawShows(msg = '') {
  const today = dayKey(Date.now()), sum = shows.reduce((t, s) => t + madeIn(s), 0), n = shows.reduce((t, s) => t + s.deals.length, 0); $('shTotal').hidden = !n; $('shTotal').textContent = plusMoney(sum); tone($('shTotal'), sum); $('shSub').textContent = n ? `Made on ${n} ${n === 1 ? 'deal' : 'deals'} at ${shows.filter(s => s.deals.length).length} ${shows.filter(s => s.deals.length).length === 1 ? 'show' : 'shows'}, against market value` : 'Build a show, fill its binder, then log every deal you make there.';
  $('shRows').replaceChildren(...[...shows].sort((a, b) => b.date.localeCompare(a.date)).map(s => { const li = el('li'), b = btn('', '', () => openShow(s.id)), w = el('div'), v = el('b', s.deals.length ? plusMoney(madeIn(s)) : s.date >= today ? plainMoney(binderValue(s)) : ''); if (s.deals.length) tone(v, madeIn(s)); w.append(el('strong', s.name), el('small', [s.date === today ? 'Today' : niceDay(s.date), s.deals.length ? `${s.deals.length} ${s.deals.length === 1 ? 'deal' : 'deals'}` : `${cards(binderCount(s))} in the binder`].join(' · '))); b.append(w, v); li.append(b); return li; }));
  const b = mem.get('backup', 0); $('shCam').textContent = `${VERSION.replace('scanner-', 'Version ')}${$('video').videoWidth ? `, live camera ${$('video').videoWidth} × ${$('video').videoHeight}` : ''}${noStill ? ', no still photos' : stillSize ? `, photo ${stillSize}` : ''}`; $('shBack').textContent = msg || (b ? `Last backup: ${when(b)}.` : 'Everything is kept on this phone only. Save a backup file so a lost phone or cleared browser can’t take it with it.');
}
let editing = null;
function editShow(s) {
  editing = s; $('seTitle').textContent = s ? 'Edit show' : 'Build a show'; $('seName').value = s?.name || ''; $('seDate').value = s?.date || dayKey(Date.now()); $('seCash').value = s ? here(s.start ? s.start.cash : s.cash, s.cur).toFixed(2) : ''; $('seGo').textContent = s ? 'Save' : 'Next: fill the binder'; $('seErr').textContent = ''; $('seDel').hidden = !s; calmDel(); show('showEdit'); if (!s) $('seName').focus();
}
$('seForm').onsubmit = e => {
  e.preventDefault(); const name = $('seName').value.trim(), cash = $('seCash').value.trim() === '' ? 0 : amount($('seCash').value); if (!name) return $('seErr').textContent = 'Give the show a name.'; if (!$('seDate').value) return $('seErr').textContent = 'Pick a date.'; if (!(cash >= 0)) return $('seErr').textContent = 'Type the cash as a number, like 500.';
  const s = editing || { id: uid(), bring: {}, deals: [], start: null }; const was = s.cur; Object.assign(s, { name, date: $('seDate').value, cash, cur: code1() }); if (s.start) { if (was && was !== s.cur) s.start.value = here(s.start.value, was); s.start.cash = cash; } if (!editing) shows.push(s);
  if (!storeShows()) return $('seErr').textContent = 'This phone wouldn’t save it. Storage may be full or private browsing is on.'; if (editing) return openShow(s.id); at = s.id; openPicker('bring');
};
let delT; const calmDel = () => { clearTimeout(delT); $('seDel').className = ''; $('seDel').textContent = 'Delete this show'; };
$('seDel').onclick = () => { if (!$('seDel').className) { $('seDel').className = 'sure'; $('seDel').textContent = `Tap again to delete ${editing.deals.length ? `it and its ${editing.deals.length} ${editing.deals.length === 1 ? 'deal' : 'deals'}` : 'it'}. Your cards stay`; delT = setTimeout(calmDel, 5000); return; } calmDel(); shows = shows.filter(x => x !== editing); if (deal?.show === editing.id) dropDeal(); storeShows(); openShows(); };

/* ---------- one show ---------- */
function openShow(id) { at = id; if (!shows.some(s => s.id === id)) return openShows(); getRates(); drawShow(); show('showPage'); }
function drawShow(msg = '') {
  const s = shows.find(x => x.id === at); if (!s) return; const made = madeIn(s), now = binderValue(s), n = binderCount(s), blank = binderOf(s).filter(x => each(x.c) == null).length; $('spName').textContent = s.name; $('spDate').textContent = s.date === dayKey(Date.now()) ? 'Today' : niceDay(s.date);
  $('spMade').textContent = s.deals.length ? plusMoney(made) : plainMoney(now); if (s.deals.length) tone($('spMade'), made); else tone($('spMade'), 0); $('spMadeL').textContent = s.deals.length ? `Made on ${s.deals.length} ${s.deals.length === 1 ? 'deal' : 'deals'}, against market value` : `${code1()} market value of ${cards(n)} in the binder`;
  const cash0 = here(s.start ? s.start.cash : s.cash, s.cur), cash = cash0 + cashIn(s), v0 = s.start ? here(s.start.value, s.cur) : now, list = [];
  if (s.deals.length) { list.push(line('', 'Start', 'hd'), line('Binder', plainMoney(v0)), line('Cash', plainMoney(cash0)), line('Together', plainMoney(v0 + cash0))); const add = (i, v, d) => { const e = el('b', v); if (d != null) tone(e, d); list[i].append(e); }; add(0, 'Now'); add(1, plainMoney(now)); add(2, plainMoney(cash)); add(3, plainMoney(now + cash), now + cash - v0 - cash0); } else list.push(line('Starting cash', plainMoney(cash0)), line('Binder and cash', plainMoney(now + cash0)));
  $('spNums').className = 'panel nums' + (s.deals.length ? ' three' : ''); $('spNums').replaceChildren(...list); const drift = s.deals.length ? now + cash - v0 - cash0 - made : 0; $('spNote').textContent = [msg, Math.abs(drift) > .5 ? `${plusMoney(drift)} of the change is market prices moving, not deals.` : '', blank ? `${cards(blank)} in the binder ${blank === 1 ? 'has' : 'have'} no price and ${blank === 1 ? 'counts' : 'count'} as zero.` : ''].filter(Boolean).join(' ');
  const bare = !n && !s.deals.length && deal?.show !== s.id; $('spDeal').textContent = bare ? 'Fill the binder' : deal?.show === s.id ? 'Continue the deal' : 'New deal'; $('spBinder').textContent = bare ? 'Skip to a deal' : `Binder · ${n}`; $('spCsv').hidden = $('spShare').hidden = !s.deals.length;
  const days = new Map(); for (const d of [...s.deals].reverse()) { const k = dayKey(d.at); days.has(k) ? days.get(k).push(d) : days.set(k, [d]); }
  $('spDeals').replaceChildren(...[...days].flatMap(([k, l]) => [...(days.size > 1 || k !== s.date ? [(() => { const t = l.reduce((a, d) => a + here(d.up, d.cur), 0), h = el('li'), b = el('b', plusMoney(t)); h.className = 'day'; tone(b, t); h.append(el('span', niceDay(k)), b); return h; })()] : []), ...l.map(d => dealRow(s, d))]));
}
const names = l => l.map(c => (c.qty > 1 ? c.qty + ' × ' : '') + c.name).join(', ');
function dealRow(s, d) {
  const li = el('li'), t = el('details'), h = el('summary'), w = el('div'), v = el('b', plusMoney(here(d.up, d.cur))), m = n => plainMoney(here(n, d.cur)), kind = d.mine.length && d.theirs.length ? 'Trade' : d.theirs.length ? 'Bought' : d.mine.length ? 'Sold' : 'Cash only'; tone(v, d.up); w.append(el('strong', d.note || kind), el('small', `${new Date(d.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · ${d.theirs.length ? 'Got ' + names(d.theirs) : d.mine.length ? 'Gave ' + names(d.mine) : d.out ? 'Paid out' : 'Took in'}`)); h.append(w, v);
  const rows = (title, l) => l.length ? [el('h4', title), ...l.map(c => line(`${c.qty > 1 ? c.qty + ' × ' : ''}${c.name}${c.tag ? ', ' + c.tag : ''}`, c.v == null ? 'No price' : m(c.v * c.qty)))] : []; t.append(h, ...rows('You gave', d.mine), ...(d.out ? [line('Cash you added', m(d.out))] : []), ...rows('You got', d.theirs), ...(d.in ? [line('Cash you got', m(d.in))] : []), btn('Undo this deal', 'undo', () => undoDeal(s, d))); li.append(t); return li;
}
/* Puts the cards back the way they were before this deal. */
function undoDeal(s, d) {
  for (const { uid: u, n } of d.added) { const c = saved.find(x => x.uid === u); if (!c) continue; if ((c.qty || 1) > n) c.qty -= n; else saved = saved.filter(x => x !== c); s.bring[u] = Math.max(0, (s.bring[u] || 0) - n); if (!s.bring[u]) delete s.bring[u]; }
  for (const { card: c, n, brought } of d.taken) { const had = saved.find(x => x.uid === c.uid); if (had) had.qty = (had.qty || 1) + n; else saved.unshift({ ...c, qty: n }); if (brought) s.bring[c.uid] = (s.bring[c.uid] || 0) + brought; }
  s.deals = s.deals.filter(x => x !== d); mem.set('cards', saved); storeShows(); drawShow('Deal undone. The cards are back where they were.');
}
const isBare = () => $('spDeal').textContent === 'Fill the binder'; $('spDeal').onclick = () => isBare() ? openPicker('bring') : startDeal(); $('spBinder').onclick = () => isBare() ? startDeal() : openPicker('bring');
const startDeal = () => { const s = shows.find(x => x.id === at); if (deal && deal.show !== s.id && !(pools.mine.length || pools.theirs.length)) deal = null; if (deal && deal.show !== s.id) { const o = shows.find(x => x.id === deal.show); return drawShow(`There’s an unfinished deal at ${o?.name || 'another show'}. Finish or cancel it first.`); }
  s.start ??= { value: binderValue(s), cash: s.cash, at: Date.now() }; if (!deal) deal = { show: s.id, pct: 80, out: '', in: '', note: '' }; storeShows(); openDeal(); };
$('spEdit').onclick = () => editShow(shows.find(s => s.id === at)); $('spBack').onclick = openShows;

/* ---------- the binder ---------- */
/* Cards added or left out after the first deal move the starting line too, so they never look like profit. */
function bring(s, c, n) { const was = Math.min(s.bring[c.uid] || 0, c.qty || 1); if (n > 0) s.bring[c.uid] = n; else delete s.bring[c.uid]; if (s.start) s.start.value += toCur((each(c) || 0) * (n - was), s.cur); }
const toCur = (v, to) => { const c = code1(); return c === to || !rates ? v : to === 'CAD' ? v * rates.cad : v / rates.cad; }; // from the currency on screen to the show's
let picking = 'bring';
function openPicker(what) { picking = what; $('pkQ').value = ''; drawPicker(); show('picker'); }
function drawPicker() {
  const s = shows.find(x => x.id === (picking === 'mine' ? deal.show : at)), mine = picking === 'mine', q = Match.plain($('pkQ').value), pool2 = mine ? binderOf(s) : saved.map(c => ({ c, n: c.qty || 1 })), list = pool2.filter(x => !q || Match.plain(x.c.name + x.c.set + fullNo(x.c)).includes(q)), side = mine ? (pool === 'mine' ? tray : pools.mine) : null, has = c => mine ? side.filter(x => x.src === c.uid).reduce((t, x) => t + (x.qty || 1), 0) : Math.min(s.bring[c.uid] || 0, c.qty || 1);
  $('pkTitle').textContent = mine ? 'Cards you’re giving' : `Binder for ${s.name}`; const n = mine ? countOf(side) : binderCount(s), v = mine ? sumOf(side) : binderValue(s); $('pkSum').textContent = `${cards(n)}, ${plainMoney(v)}`; $('pkNone').hidden = !!pool2.length; $('pkNone').textContent = mine ? 'This show’s binder is empty. Scan the cards instead.' : 'My cards is empty. Scan the cards you’re bringing and they’ll be saved there too.'; $('pkQ').hidden = pool2.length < 9; $('pkAll').hidden = $('pkOff').hidden = mine || !saved.length; $('pkScan').textContent = mine ? 'Scan instead' : 'Scan cards in'; $('pkDone').textContent = 'Done';
  $('pkRows').replaceChildren(...list.map(({ c, n }) => {
    const li = el('li'), b = btn('', '', () => set(has(c) ? (has(c) < n ? has(c) + 1 : 0) : 1)), v = each(c), on = has(c), tag = [c.grade ? Grade.name(c.grade) : c.kinds?.length > 1 ? c.kinds[c.kind]?.label : '', condTag(c), n > 1 ? `${on} of ${n}` : ''].filter(Boolean).join(' · '), set = k => { if (mine) { const x = side.find(x => x.src === c.uid); if (!k) { const l = side.filter(y => y.src !== c.uid); if (pool === 'mine') tray = l; pools.mine = l; } else if (x) x.qty = k; else side.unshift({ ...c, uid: uid(), src: c.uid, qty: k }); saveTray(); } else { bring(s, c, k); storeShows(); } const y = $('picker').scrollTop; drawPicker(); $('picker').scrollTop = y; };
    b.setAttribute('aria-pressed', on > 0); b.append(pic(c), el('strong', v != null ? plainMoney(v) : 'No price'), c.name); if (tag) b.append(el('span', tag)); li.append(b); return li;
  }));
}
$('pkQ').oninput = drawPicker; const allOf = on => { const s = shows.find(x => x.id === at); for (const c of saved) bring(s, c, on ? c.qty || 1 : 0); storeShows(); drawPicker(); }; $('pkAll').onclick = () => allOf(true); $('pkOff').onclick = () => allOf(false);
$('pkDone').onclick = () => picking === 'mine' ? openDeal() : openShow(at); $('pkScan').onclick = () => { usePool(picking === 'mine' ? 'mine' : 'binder'); show(null); };
/* Scanned cards go into My cards, if they aren't there yet, and into the binder. A card already in My cards is the same card, not a second copy. */
function binderDone() {
  const s = shows.find(x => x.id === at), name = x => x.kinds?.[x.kind]?.label || ''; if (!s) { usePool('tray'); return openShows(); }
  for (const c of tray) { const n = c.qty || 1, had = saved.find(x => keyOf(x) === keyOf(c) && name(x) === name(c) && condOf(x) === condOf(c)); if (had) { had.qty = Math.max(had.qty || 1, n); bring(s, had, Math.max(n, s.bring[had.uid] || 0)); } else { const x = { ...c, at: Date.now() }; delete x.busy; saved.unshift(x); bring(s, x, n); } }
  mem.set('cards', saved); storeShows(); pools.binder = tray = []; usePool('tray'); openShow(s.id);
}

/* ---------- a deal ---------- */
const sides = () => { pools[pool] = tray; return [pools.mine, pools.theirs]; };
function openDeal() { if (!deal) return openShows(); if (pool === 'tray' || pool === 'binder') usePool('mine'); at = deal.show; drawDealPage(); show('dealPage'); }
function sums() { const [m, t] = sides(), mv = sumOf(m), tv = sumOf(t), out = amount(deal.out) || 0, inn = amount(deal.in) || 0, credit = tv * deal.pct / 100; return { m, t, mv, tv, credit, out, in: inn, up: tv + inn - mv - out, gap: cents(credit + inn - mv - out) }; }
function drawDealPage(typing) {
  const d = sums(), any = d.m.length || d.t.length || d.out || d.in, none = [...d.m, ...d.t].filter(c => each(c) == null).length; $('dlUp').textContent = plusMoney(d.up); tone($('dlUp'), d.up); $('dlHow').textContent = any ? `You get ${plainMoney(d.tv + d.in)} and give ${plainMoney(d.mv + d.out)}, at market value` : 'Add the cards on each side, and any cash.';
  $('dlMineV').textContent = plainMoney(d.mv); $('dlTheirsV').textContent = plainMoney(d.tv); $('dlCredit').textContent = d.t.length ? `At ${deal.pct}% their cards count as ${plainMoney(d.credit)}` : ''; if (typing !== $('dlPct')) $('dlPct').value = [70, 75, 80, 90].includes(deal.pct) ? '' : deal.pct;
  $('dlRates').replaceChildren(...[70, 75, 80, 90].map(p => { const b = btn(p + '%', '', () => { deal.pct = p; storeShows(); drawDealPage(); }); b.setAttribute('aria-pressed', deal.pct === p); return b; }));
  const gap = d.gap, ask = (d.m.length || d.t.length) && Math.abs(gap) >= .01; $('dlEven').hidden = !ask; if (ask) { $('dlEvenT').textContent = gap > 0 ? `To make it even at ${deal.pct}%, you’d add ${plainMoney(gap)} in cash.` : `To make it even at ${deal.pct}%, they’d add ${plainMoney(-gap)} in cash.`; $('dlEvenB').textContent = gap > 0 ? `I added ${plainMoney(gap)}` : `I got ${plainMoney(-gap)}`; $('dlEvenB').onclick = () => { const net = cents(d.out - d.in + gap); deal.out = net > 0 ? net.toFixed(2) : ''; deal.in = net < 0 ? (-net).toFixed(2) : ''; storeShows(); drawDealPage(); }; }
  for (const [i, k] of [['dlOut', 'out'], ['dlIn', 'in'], ['dlNote', 'note']]) if (typing !== $(i)) $(i).value = deal[k]; $('dlNone').hidden = !none; $('dlNone').textContent = `${none === 1 ? '1 card has' : none + ' cards have'} no price and count${none === 1 ? 's' : ''} as zero. Type a price for ${none === 1 ? 'it' : 'them'}.`; $('dlGo').disabled = !any; $('dlGo').textContent = any ? `Done · ${plusMoney(d.up)}` : 'Done';
  if (typing) return; $('dlMine').replaceChildren(...d.m.map(c => dealCard(c, 'mine'))); $('dlTheirs').replaceChildren(...d.t.map(c => dealCard(c, 'theirs')));
}
function dealCard(c, side) {
  const li = el('li'), who = el('div'), v = each(c), price = el('input'), box = el('label'), q = el('div'), put = l => { if (pool === side) tray = l; pools[side] = l; }, list = () => pool === side ? tray : pools[side], set = n => { if (n < 1) put(list().filter(x => x !== c)); else c.qty = n; saveTray(); drawDealPage(); };
  who.append(el('strong', c.name), el('small', [c.set, fullNo(c)].filter(Boolean).join(' '))); if (c.grade) who.append(el('small', Grade.name(c.grade) || c.grade.by + ', grade not set')); else if (c.kinds?.length > 1) { const s = el('select'); s.setAttribute('aria-label', 'Finish of ' + c.name); c.kinds.forEach((k, i) => s.append(new Option(k.label, i, false, i === c.kind))); s.onchange = () => { c.kind = +s.value; if (c.kinds[c.kind].stamp) c.mark = 1; else delete c.mark; c.own = null; saveTray(); drawDealPage(); }; who.append(s); } if (!c.grade) who.append(condPick(c, () => { saveTray(); drawDealPage(); }));
  if (side === 'mine' && !c.src && !findMine(c)) { const w = el('small', 'Not in My cards. It still counts in the deal'); w.className = 'warn'; who.append(w); }
  price.inputMode = 'decimal'; price.autocomplete = 'off'; price.placeholder = '0.00'; price.value = v == null ? '' : v.toFixed(2); price.setAttribute('aria-label', 'Price of ' + c.name); price.oninput = () => { const x = amount(price.value); c.own = valid(x) && x > 0 ? { value: x, unit: code1() } : null; saveTray(); drawDealPage(price); }; box.append(el('small', code1()), price);
  const mk = (t, l, f) => { const b = btn(t, '', f); b.setAttribute('aria-label', l); return b; }; q.className = 'step'; q.append(mk((c.qty || 1) > 1 ? '−' : '×', (c.qty || 1) > 1 ? 'One less ' + c.name : 'Take out ' + c.name, () => set((c.qty || 1) - 1)), el('span', c.qty || 1), mk('+', 'One more ' + c.name, () => set((c.qty || 1) + 1))); const th = pic(c); li.append(th, who, box, q); return li;
}
for (const [i, k] of [['dlOut', 'out'], ['dlIn', 'in'], ['dlNote', 'note']]) $(i).oninput = () => { deal[k] = $(i).value; storeShows(); drawDealPage($(i)); };
$('dlPct').oninput = () => { const v = amount($('dlPct').value); if (v > 0 && v <= 200) { deal.pct = v; storeShows(); } drawDealPage($('dlPct')); };
const scanSide = p => { usePool(p); show(null); }, searchSide = p => { usePool(p); find(); }; $('dlScanM').onclick = () => scanSide('mine'); $('dlScanT').onclick = () => scanSide('theirs'); $('dlFindT').onclick = () => searchSide('theirs'); $('dlPick').onclick = () => openPicker('mine');
function dropDeal() { pools.mine = []; pools.theirs = []; if (pool === 'mine' || pool === 'theirs') { tray = []; usePool('tray'); } deal = null; saveTray(); storeShows(); drawPool(); }
let canT; const calmCan = () => { clearTimeout(canT); $('dlCancel').className = ''; $('dlCancel').textContent = 'Cancel this deal'; };
$('dlCancel').onclick = () => { const [m, t] = sides(); if ((m.length || t.length) && !$('dlCancel').className) { $('dlCancel').className = 'sure'; $('dlCancel').textContent = 'Tap again to throw it away'; canT = setTimeout(calmCan, 5000); return; } calmCan(); const s = deal.show; dropDeal(); openShow(s); };
/* Logs the deal: prices are fixed as they are now, my cards leave, theirs arrive with what they really cost me. */
$('dlGo').onclick = () => {
  if (!deal) return;
  const d = sums(), s = shows.find(x => x.id === deal.show), cur1 = code1(), was = JSON.stringify([saved, shows, deal, pools]); if (!s || !(d.m.length || d.t.length || d.out || d.in)) return; calmCan();
  const slim = c => ({ id: c.id, name: c.name, set: c.set, num: fullNo(c), tag: c.grade ? Grade.name(c.grade) : [c.kinds?.length > 1 ? c.kinds[c.kind]?.label : '', condTag(c)].filter(Boolean).join(', '), qty: c.qty || 1, v: each(c) }), taken = [], added = [];
  for (const c of d.m) for (let n = c.qty || 1; n > 0;) { const x = findMine(c); if (!x) break; const k = Math.min(n, x.qty || 1), brought = Math.min(k, s.bring[x.uid] || 0); taken.push({ card: { ...x }, n: k, brought }); if ((x.qty || 1) > k) x.qty -= k; else saved = saved.filter(y => y !== x); if (brought) { s.bring[x.uid] -= brought; if (!s.bring[x.uid]) delete s.bring[x.uid]; } n -= k; }
  const cost = Math.max(0, d.mv + d.out - d.in); for (const c of d.t) { const x = { ...c, uid: uid(), qty: c.qty || 1, at: Date.now() }; delete x.busy; delete x.src; if (d.tv > 0 && each(c) != null) x.deal = { paid: cents(each(c) / d.tv * cost), cur: cur1 }; saved.unshift(x); s.bring[x.uid] = x.qty; added.push({ uid: x.uid, n: x.qty }); }
  s.deals.push({ id: uid(), at: Date.now(), cur: cur1, pct: deal.pct, mine: d.m.map(slim), theirs: d.t.map(slim), mv: cents(d.mv), tv: cents(d.tv), out: d.out, in: d.in, up: cents(d.up), note: deal.note.trim(), taken, added });
  const ok = mem.set('cards', saved) && storeShows(); if (!ok) { let p; [saved, shows, deal, p] = JSON.parse(was); Object.assign(pools, p); tray = pools[pool]; mem.set('cards', saved); storeShows(); $('dlNone').hidden = false; $('dlNone').textContent = 'This phone’s storage is full, so the deal wasn’t logged. Save a backup from Shows, then delete an old show.'; return; }
  navigator.vibrate?.(40); dropDeal(); openShow(s.id);
};

/* ---------- take it elsewhere ---------- */
async function handOver(f) { if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return true; } catch (e) { if (e.name === 'AbortError') return false; } } const a = el('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); return true; }
const fileName = s => s.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'show';
$('spCsv').onclick = () => { const s = shows.find(x => x.id === at), safe = v => typeof v === 'number' ? v.toFixed(2) : '"' + String(v ?? '').replace(/^[=+\-@]/, "'$&").replace(/"/g, '""') + '"', l = a => a.map(c => `${c.qty > 1 ? c.qty + ' x ' : ''}${c.name} ${c.num}${c.tag ? ' ' + c.tag : ''}`).join('; ');
  const t = [['Show', 'Date', 'Time', 'Note', 'You gave', 'Market value given', 'Cash out', 'You got', 'Market value received', 'Cash in', 'Made', 'Currency'], ...s.deals.map(d => [s.name, dayKey(d.at), new Date(d.at).toTimeString().slice(0, 5), d.note, l(d.mine), d.mv, d.out, l(d.theirs), d.tv, d.in, d.up, d.cur])].map(r => r.map(safe).join(',')).join('\r\n'); handOver(new File(['\ufeff' + t], fileName(s) + '-deals.csv', { type: 'text/csv' })); };
$('spShare').onclick = async () => { const s = shows.find(x => x.id === at), c0 = here(s.start.cash, s.cur), text = [`${s.name}, ${niceDay(s.date)}`, `Made ${plusMoney(madeIn(s))} ${code1()} on ${s.deals.length} ${s.deals.length === 1 ? 'deal' : 'deals'}, against market value`, `Binder: ${plainMoney(here(s.start.value, s.cur))} to ${plainMoney(binderValue(s))}`, `Cash: ${plainMoney(c0)} to ${plainMoney(c0 + cashIn(s))}`].join('\n'); if (navigator.share) try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; } try { await navigator.clipboard.writeText(text); drawShow('Summary copied.'); } catch { drawShow('Couldn’t share it from this browser.'); } };
$('shSave').onclick = async () => { pools[pool] = tray; const f = new File([JSON.stringify({ app: 'frostyy', v: 1, at: Date.now(), cards: saved, pools, pool, shows, deal, cur, pct, condPct })], `frostyy-backup-${dayKey(Date.now())}.json`, { type: 'application/json' }); if (await handOver(f)) { mem.set('backup', Date.now()); drawShows(); } };
$('shLoad').onclick = () => $('shFile').click(); let waiting2 = null;
$('shFile').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const d = JSON.parse(await f.text()); if (d.app !== 'frostyy' || !Array.isArray(d.cards) || !Array.isArray(d.shows) || !d.cards.every(c => c?.id && c.name) || !d.shows.every(s => s?.id && s.name && s.date && Array.isArray(s.deals) && s.bring)) throw 0; waiting2 = d; $('shAsk').hidden = false; $('shAskT').textContent = `This backup from ${when(d.at)} has ${cards(countOf(d.cards))} and ${d.shows.length} ${d.shows.length === 1 ? 'show' : 'shows'}. It replaces the ${cards(countOf(saved))} and ${shows.length} ${shows.length === 1 ? 'show' : 'shows'} on this phone.`; } catch { drawShows('That file isn’t a Frostyy backup.'); } };
$('shNo').onclick = () => { waiting2 = null; $('shAsk').hidden = true; };
$('shYes').onclick = () => { const d = waiting2; waiting2 = null; $('shAsk').hidden = true; if (!d) return; saved = d.cards; for (const c of saved) c.uid ??= uid(); shows = d.shows; deal = d.deal || null; if (d.condPct) { condPct = { ...condPct, ...d.condPct }; mem.set('condPct', condPct); } Object.assign(pools, { tray: [], binder: [], mine: [], theirs: [] }, d.pools); pool = deal && ['mine', 'theirs'].includes(d.pool) ? d.pool : 'tray'; tray = pools[pool]; mem.set('pool', pool); const ok = mem.set('cards', saved) && storeShows(); saveTray(); drawPool(); drawTray(); drawShows(ok ? 'Backup restored.' : 'This phone’s storage is full, so not everything was restored.'); };

document.querySelectorAll('.toShows').forEach(b => b.onclick = openShows); $('shNew').onclick = () => editShow(null); $('seBack').onclick = () => editing ? openShow(editing.id) : openShows();
if (pool !== 'tray' && pool !== 'binder' && !deal) { pools.tray.push(...tray); pool = 'tray'; tray = pools.tray; } drawPool();
