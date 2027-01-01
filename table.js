// Several cards at once: finds every card lying in the square, reads each one, and pins its price on it.
const pairs = new Map(); // how often a second copy was seen
let onTable = [], lost = [], sweep = 0, slowBusy = 0, tableNo = 0; // onTable: [{at, mid, w, h, face, seen, tried, card, entry, ...}] for each card in view
// Where to search for cards nobody is following yet: 4 x 4 overlapping windows, [centre x, centre y, size], in an order that covers the square quickly.
const WINS = [0, 10, 3, 13, 5, 15, 6, 8, 1, 11, 2, 12, 4, 14, 7, 9].map(i => [.21 + (i % 4) * .193, .21 + (i >> 2) * .193, .7]);
const middle = l => l.length ? l.slice().sort((a, b) => a - b)[l.length >> 1] : 0;
const shape = at => { const [a, b, c, d] = at.at; return { mid: [(a[0] + b[0] + c[0] + d[0]) / 4, (a[1] + b[1] + c[1] + d[1]) / 4], w: (b[0] - a[0] + c[0] - d[0]) / 2, h: (d[1] - a[1] + c[1] - b[1]) / 2 }; };
const apart = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);

/* Are there several cards in the square rather than one? Looked at when a single card won't read, or when the card just read fills little of it. */
let probed = 0, alone = 0, chosenWide = false;
async function several(r) {
  if (performance.now() - probed < 4000) return false; const was = epoch, f = await snap(r, null, { max: 1400, name: 'table', wins: WINS }); letGo(f.id); probed = performance.now(); if (was !== epoch || wide || !live || open()) return false;
  const l = []; for (const d of f.found.sort((a, b) => b.at.score - a.at.score)) { Object.assign(d, shape(d.at)); if (d.w < .46 && d.at.score > 1.55 && !l.some(o => Math.abs(o.mid[0] - d.mid[0]) < Math.min(o.w, d.w) * .8 && Math.abs(o.mid[1] - d.mid[1]) < Math.min(o.h, d.h) * .8)) l.push(d); }
  const w = middle(l.map(d => d.w)); if (l.filter(d => Math.abs(d.w / w - 1) < .28).length < 2) return false; setMany(true, true); return true;
}
async function tableTurn(r) {
  const size = middle(onTable.filter(c => c.card).map(c => c.w)), look4 = new Set(onTable.filter(c => !c.card || c.miss).slice(0, 4)); // cards still to be read come first; the known ones take turns, and move along with the rest
  for (const c of onTable.filter(c => c.card && !c.miss).sort((a, b) => a.checked - b.checked).slice(0, 3)) look4.add(c);
  const wins = [...look4].map(c => [...c.mid, Math.min(1, c.h * 1.9)]), covered = w => onTable.some(c => c.card && !c.miss && apart(c.mid, w) < c.w * .3) && sweep % 3; let k = look4.size ? 2 : 5;
  for (let i = 0; i < 16 && k; i++) { const w = WINS[sweep++ % WINS.length]; if (!covered(w)) { wins.push(w); k--; } }
  const f = await snap(r, null, { max: 2200, name: 'table', wins }), id = f.id; if (!wide || !live || open()) return letGo(id); dim = f.dark;
  // The same card turns up in several windows: keep the clearest outline of each. Once some cards are known, all others should be about that size.
  const found = []; for (const d of f.found.sort((a, b) => b.at.score - a.at.score)) { Object.assign(d, shape(d.at)); if (size && Math.abs(d.w / size - 1) > .22) continue; if (!found.some(o => apart(o.mid, d.mid) < Math.max(o.w, d.w) * .55)) found.push(d); }
  const free = new Set(found), shifts = [];
  for (const c of onTable) {
    const d = [...free].filter(d => apart(d.mid, c.mid) < c.w * .45).sort((a, b) => apart(a.mid, c.mid) - apart(b.mid, c.mid))[0]; if (!d) { if (look4.has(c)) c.miss++; continue; }
    // When the phone moves, the card that is now in this place may be its neighbour.
    if (c.card && apart(d.mid, c.mid) > c.w * .08 && (await call('alike', { refs: [c.face.ref], shot: d.face.shot }))[0] < .5) { c.miss++; continue; }
    free.delete(d); shifts.push([d.mid[0] - c.mid[0], d.mid[1] - c.mid[1]]); c.fresh = id; c.checked = id; Object.assign(c, { at: d.at, mid: d.mid, w: d.w, h: d.h, miss: 0, hits: c.hits + 1 }); if (!c.card) c.face = d.face;
  }
  const go = [middle(shifts.map(s => s[0])), middle(shifts.map(s => s[1]))]; for (const c of onTable) if (c.fresh !== id && !c.miss) { const f = p => [p[0] + go[0], p[1] + go[1]]; c.mid = f(c.mid); c.at = { ...c.at, at: c.at.at.map(f), other: c.at.other?.map(f) }; }
  for (const d of free) {
    let back = null; for (const c of [...onTable.filter(c => c.miss && c.card), ...lost].slice(0, 12)) if ((await call('alike', { refs: [c.face.ref], shot: d.face.shot }))[0] > .62) { back = c; break; } // one seen before, somewhere else
    if (back) { Object.assign(back, { fresh: id, checked: id, at: d.at, mid: d.mid, w: d.w, h: d.h, miss: 0 }); lost = lost.filter(c => c !== back); if (!onTable.includes(back)) onTable.push(back); } else onTable.push({ no: ++tableNo, fresh: id, checked: id, at: d.at, mid: d.mid, w: d.w, h: d.h, face: d.face, miss: 0, hits: 1, seen: new Map(), tried: new Map(), reads: 0, checks: 0, card: null });
  }
  if (!wide) return letGo(id);
  for (const c of onTable) if (c.miss > (c.card ? 5 : 2) && c.card) lost.push(c); onTable = onTable.filter(c => c.miss <= (c.card ? 5 : 2)); lost = lost.slice(-20); drawTags();
  // One card followed twice is one card. Two copies count as two only when both are seen, well apart, several times over.
  onTable = onTable.filter(c => !onTable.some(o => o !== c && apart(o.mid, c.mid) < Math.max(o.w, c.w) * .7 && (!!o.card > !!c.card || (!!o.card === !!c.card && (o.miss < c.miss || (o.miss === c.miss && o.no < c.no))))));
  for (const e of new Set(onTable.map(c => c.entry).filter(Boolean))) { const l = onTable.filter(c => c.entry === e && c.miss < 2 && c.hits > 1); if (l.length < 2 || l.length <= (e.qty || 1) || e.grade || !tray.includes(e)) { pairs.delete(e); continue; } const p = (pairs.get(e) || 0) + 1; pairs.set(e, p); if (p > 4) { e.qty = l.length; pairs.delete(e); keep(e); } }
  const here = onTable.filter(c => !c.miss && c.fresh === id), next = here.filter(c => !c.card).sort((a, b) => a.reads - b.reads);
  await Promise.all(next.slice(0, 3).map(c => readTableCard(c, id).catch(e => console.error('table', e)))); if (!wide || open()) return slowBusy === id ? null : letGo(id);
  const check = here.find(c => c.card && c.entry?.kinds && c.checks < 6 && !c.checking); if (check && next.length < 2) await tableExtras(check, id).catch(() => {});
  // It came here by itself, and the cards are gone or only one is left: back to one at a time.
  if (!chosenWide) { alone = onTable.length < 2 ? alone + 1 : 0; if (alone > (onTable.length ? 9 : 4)) { letGo(id); return setMany(false); } }
  const done = onTable.filter(c => c.card).length, all = Math.max(done, onTable.filter(c => c.hits > 1).length); hint(!all ? (dim ? 'It’s dark. Tap the bolt for light' : 'Lay the cards side by side') : done < all ? `${done} of ${all} priced` : `${cards(done)} priced`);
  drawTags(); if (slowBusy !== id) letGo(id); await wait(next.length ? 10 : 140);
}
async function readTableCard(c, id) {
  const k = c.reads++, order = c.order ??= [0, 1, 2, 3, 4], tries = (k % 2 ? [order[0], ...order.slice(3)] : order.slice(0, 3)).map(v => [v, k % 4 > 1 && c.at.other ? c.at.other : c.at.at, VIEWS[v]]);
  for (const [v, got] of await call('glimpse', { id, tries })) { for (const [s, p] of got) { const e = c.seen.get(s) || { sum: 0 }; e.sum += p; c.seen.set(s, e); } if (got.length && got[0][1] > (Num.bare(got[0][0]) ? .8 : .5)) c.order = [v, ...c.order.filter(x => x !== v)]; }
  const s = Num.lead([...c.seen].map(([s, e]) => [s, e.sum]), c.tried), sum = c.seen.get(s)?.sum;
  if (s && !(sum < c.tried.get(s) + .5)) { const was = unsettled, card = await byArt({ s, sum }, c.face, id, c.at); if (card) return onTable.includes(c) && priced(c, card, id); const split = unsettled > was; c.tried.set(s, sum - (split ? .5 : 0)); if (split && ++c.split > 3) c.ask = Match.family(Num.cards(s)[0]); c.split ??= 1; }
  // Can't make out the number: let the slow reader look at the whole card, one card at a time.
  if (c.reads > 4 && !slowBusy && c.reads % 3 === 2) { slowBusy = id; call('hold', { id }).catch(() => {}); look(id, c.at, 'table' + c.no, c.slow = (c.slow ?? -1) + 1, s && sum > .6 ? spell(s) : '').then(async m => { if (!m.sure || c.card || !onTable.includes(c)) return; const kin = Match.family(m.list[0]), card = kin.length > 1 ? await settle(id, c.at, kin) : m.list[0]; if (card && !c.card && wide) priced(c, card, id); }).catch(() => {}).finally(() => { slowBusy = 0; letGo(id); }); }
}
/* A card on the table is known: into the tray with it. */
function priced(c, card, id) {
  c.card = card; c.ask = null; const had = tray.find(x => keyOf(x) === keyOf({ id: card.id })); navigator.vibrate?.(25);
  if (had) { c.entry = had; if (!had.kinds && !had.busy) fill(had); }
  else { c.entry = { id: card.id, name: card.name, set: card.set, num: card.num, total: card.total, kind: 0, uid: uid(), qty: 1 }; adopt(c.entry); tray.unshift(c.entry); saveTray(); drawTray(true); fill(c.entry); }
  if (id) photo(id, c.at.at, 720, 1006).then(p => { if (p) keepShot(card.id, p); }).catch(() => {}); drawTags();
}
/* Is it in a graded slab, or a stamped copy? Looked at once the price is in. */
async function tableExtras(c, id) {
  const e = c.entry, m = c.card, marked = e.kinds.map((k, i) => ({ k, i })).filter(x => x.k.stamp); c.checks++;
  if (c.checks < 3 && !e.grade && !e.own) { const p = await call('strip', { id, at: c.at.at, first: false }); if (p?.pic) { c.checking = true; readText(1, p.pic).then(t => { const g = Grade.parse(t.lines); if (g?.sure && tray.includes(e) && !e.grade && (e.qty || 1) < 2) { e.grade = { by: g.by, score: g.score, cert: g.cert }; fill(e); } }).catch(() => {}).finally(() => { c.checking = false; }); } else c.checks = 3; }
  if (!marked.length || m.bare || m.year < 2020 || e.kind || e.grade || e.own || e.qty > 1) { if (c.checks >= 2) c.checks = 9; return; }
  const [ref, small] = await Promise.all([greyArt(m), cleanArt(m)]), r = small && await call('stamp', { id, at: c.at.at, ref, small }); if (r?.sure) { e.kind = (marked.find(x => x.k.stamp.length === 1 && x.k.stamp[0] === 'set-logo') || marked[0]).i; e.mark = 1; keep(e); c.checks = 9; } else if (r?.no) c.checks = 9;
}

/* ---------- the tags ---------- */
const tags = new Map();
function drawTags() {
  const box = $('tags'), live = new Set(); if (!wide) { tags.clear(); return box.replaceChildren(); }
  for (const c of onTable) {
    if (!c.card && c.hits < 2) continue; live.add(c.no); let t = tags.get(c.no); if (!t) { t = el('button'); t.append(el('b'), el('span')); tags.set(c.no, t); box.append(t); }
    const e = c.entry, v = e && each(e), text = c.card ? (v != null ? plainMoney(v) : e.busy ? '…' : e.grade ? 'Set price' : 'No price') : c.ask ? 'Which one?' : ''; t.className = c.card ? 'on' : c.ask ? 'ask' : ''; t.style.left = (c.mid[0] * 100).toFixed(2) + '%'; t.style.top = (c.mid[1] * 100).toFixed(2) + '%'; t.style.maxWidth = Math.max(18, c.w * 96).toFixed(1) + '%';
    if (t.firstChild.textContent !== text) t.firstChild.textContent = text; const sub = c.card ? e.grade ? Grade.name(e.grade) : e.mark ? 'Stamped' : c.card.name : ''; if (t.lastChild.textContent !== sub) t.lastChild.textContent = sub; t.setAttribute('aria-label', c.card ? `${c.card.name}, ${text}` : c.ask ? 'Choose the version' : 'Reading a card');
    t.onclick = () => { if (open()) return; if (c.card) { guesses = Match.near(c.card); openCard(e, tray.includes(e) ? 'tray' : null); } else if (c.ask) choose(c.ask, x => { show(null); priced(c, x); }); };
  }
  for (const [no, t] of tags) if (!live.has(no)) { t.remove(); tags.delete(no); }
}
function setMany(on, auto) {
  wide = on; chosenWide = on && !auto; alone = 0; probed = performance.now(); onTable = []; lost = []; sweep = 0; last = null; unread(); trace(null); $('many').setAttribute('aria-pressed', on); $('cam').classList.toggle('many', on); drawTags(); hint(on ? auto ? 'Several cards. Reading…' : 'Lay the cards side by side' : IDLE);
}
$('many').onclick = () => setMany(!wide);
