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
  if (performance.now() - probed < 2500) return false; const was = epoch, f = await snap(r, null, { max: 1400, name: 'table', wins: WINS }); letGo(f.id); probed = performance.now(); if (was !== epoch || wide || !live || open()) return false;
  const l = []; for (const d of f.found.sort((a, b) => b.at.score - a.at.score)) { Object.assign(d, shape(d.at)); if (d.w < .46 && d.at.score > 1.55 && !l.some(o => Math.abs(o.mid[0] - d.mid[0]) < Math.min(o.w, d.w) * .8 && Math.abs(o.mid[1] - d.mid[1]) < Math.min(o.h, d.h) * .8)) l.push(d); }
  const w = middle(l.map(d => d.w)); if (l.filter(d => Math.abs(d.w / w - 1) < .28).length < 2) return false; setMany(true, true); return true;
}
/* Live video is too coarse for the numbers on four or six cards at once. So the live picture only follows the cards, and a real photo, taken without
   leaving the app, is what gets read. */
let snapper = null, snapTrack = null, noStill = false, stillAt = 0, stills = 0, stillSize = '', shooting = false;
const late = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('slow')), ms))]);
async function takeStill() { // a photo as large as the camera gives, or null
  const t = stream?.getVideoTracks()[0]; if (typeof ImageCapture !== 'function') noStill = true; if (noStill || !t) return null;
  try {
    if (snapTrack !== t) { const c = new ImageCapture(t), can = await late(c.getPhotoCapabilities(), 3000).catch(() => null), o = {}; if (can?.imageWidth?.max) o.imageWidth = can.imageWidth.max; if (can?.imageHeight?.max) o.imageHeight = can.imageHeight.max; snapper = { c, o, bad: 0 }; snapTrack = t; } // left to itself, Safari takes the smallest size it has
    const b = await late(snapper.c.takePhoto(snapper.o).catch(() => snapper.c.takePhoto()), 6000), p = await createImageBitmap(b); stillSize = `${p.width} × ${p.height}`; snapper.bad = 0; return p;
  } catch (e) { console.warn('photo', e); if (snapper && ++snapper.bad > 1) noStill = true; else if (!snapper) noStill = true; return null; }
}
/* The part of a photo that the square on screen shows. Photo and video share their centre and their long side. */
async function squareOf(p, r) {
  const v = $('video'), L = Math.max(v.videoWidth, v.videoHeight), k = Math.max(p.width, p.height) / L, turned = (p.width > p.height) !== (v.videoWidth > v.videoHeight); if (turned) return null;
  const side = Math.min(r[2] * k * 1.04, p.width, p.height), x = Math.max(0, Math.min(p.width - side, p.width / 2 + (r[0] + r[2] / 2 - v.videoWidth / 2) * k - side / 2)), y = Math.max(0, Math.min(p.height - side, p.height / 2 + (r[1] + r[2] / 2 - v.videoHeight / 2) * k - side / 2));
  return cut(p, x, y, side);
}
async function cut(p, x, y, side) { const n = Math.min(2800, Math.round(side)), c = canvas(n, n), g = c.getContext('2d'); g.fillStyle = '#777'; g.fillRect(0, 0, n, n); g.imageSmoothingQuality = 'high'; g.drawImage(p, x, y, side, side, 0, 0, n, n); return c; }
/* Finds the cards in a sharp picture. Returns {id, list}: the frame it is kept in, and one clear outline per card. */
const CLOSE = Array.from({ length: 49 }, (_, i) => [.14 + (i % 7) * .12, .14 + (i / 7 | 0) * .12, .42]); // for cards that are small in a photo
async function findAll(c, extra = [], windows = WINS) { // extra: where cards are already known to be
  const id = ++frameNo, n = c.width, args = { id, n, wins: [...extra, ...windows] }; let move = []; if (!eye) args.pic = c; else { args.pixels = c.getContext('2d').getImageData(0, 0, n, n).data; move = [args.pixels.buffer]; c.width = 0; }
  const f = await call('table', args, move), list = oneEach(f.found); call('hold', { id }).catch(() => {}); return { id, list };
}
function oneEach(found) { // the same card shows up in several windows, and a neighbour's edge can make a false one
  const l = []; for (const d of found.sort((a, b) => b.at.score - a.at.score)) { if (!d.mid) Object.assign(d, shape(d.at)); if (!l.some(o => Math.abs(o.mid[0] - d.mid[0]) < Math.min(o.w, d.w) * .7 && Math.abs(o.mid[1] - d.mid[1]) < Math.min(o.h, d.h) * .7)) l.push(d); }
  const w = middle(l.slice(0, 6).map(d => d.w)); return l.filter(d => Math.abs(d.w / w - 1) < .3);
}
async function readStill(r) {
  shooting = true; stillAt = performance.now(); stills++; hint('Hold still…'); let id = 0;
  try {
    const p = await takeStill(); if (!p || !wide || open()) return p?.close?.(); const c = await squareOf(p, r); p.close?.(); if (!c) { noStill = true; return; } hint('Reading…');
    const s = await findAll(c, onTable.slice(0, 8).map(t => [...t.mid, Math.min(1, t.h * 1.9)])); id = s.id; const left = new Set(s.list), jobs = [];
    for (const t of onTable.filter(t => !t.card)) { const d = [...left].filter(d => apart(d.mid, t.mid) < t.w * .6).sort((a, b) => apart(a.mid, t.mid) - apart(b.mid, t.mid))[0]; if (!d) continue; left.delete(d); jobs.push([t, d]); }
    await Promise.all(jobs.map(([t, d]) => readSharp(t, id, d.at, d.face))); stillAt = performance.now(); shooting = false; drawTags(); // numbers first, for all of them
    if (stills > 1) for (const [t, d] of jobs) if (!t.card && !t.ask && wide) await readWords(t, id, d.at); // the slow way, for what is left after two photos
  } catch (e) { console.error('still', e); } finally { shooting = false; if (id) letGo(id); drawTags(); }
}
/* One card in a sharp picture. Every number that might be printed there is a hint, however faint; the pictures of the cards with those numbers decide.
   The right card's picture scores about .8 and others under .5. t: the card being followed. */
async function readSharp(t, id, at, face) {
  const seen = t.sharp ??= new Map(), likes = new Map(), faces = [face]; // what earlier photos showed still counts
  // In a top loader the outline is often the loader's, so look at where the card would be inside it as well.
  for (const q of [at.at, Find.part(at.at, .085, .065, .915, .935), at.other]) {
    if (!q || t.card) continue; if (q !== at.at) { const f = await call('face', { id, at: q }).catch(() => null); if (f) faces.push(f); }
    for (const [, got] of await call('glimpse', { id, all: true, tries: [0, 1, 2, 3, 4].map(i => [i, q, VIEWS[i]]) })) for (const [s, p] of got) seen.set(s, (seen.get(s) || 0) + p);
    const best = await byHints(seen, faces.splice(0), likes); if (!best) continue; const kin = Match.family(best), c = kin.length > 1 ? await settle(id, { at: q, other: at.other }, kin) : best; if (c) return priced(t, c, id, { at: q }); t.ask = kin; return;
  }
}
/* seen: number -> how likely. Returns the card whose picture clearly fits better than those of all other cards with such numbers, or null. */
async function byHints(seen, faces, likes = new Map(), max = 28) {
  const nums = [...seen].filter(x => x[1] > .02).sort((a, b) => b[1] - a[1]).slice(0, 9), list = [...new Set(nums.flatMap(([s]) => Num.cards(s)))].slice(0, max); if (!list.length) return null;
  const refs = await Promise.all(list.map(c => cleanArt(c).catch(() => null))), sum = c => Math.max(0, ...nums.filter(([s]) => Num.cards(s).includes(c)).map(x => x[1]));
  for (const f of faces) (await call('alike', { refs, shot: f.shot })).forEach((v, i) => { if (v != null) likes.set(list[i], Math.max(likes.get(list[i]) ?? -1, v)); });
  const [a, ...rest] = [...likes].sort((x, y) => y[1] - x[1]); if (!a) return null; const kin = Match.family(a[0]), b = rest.find(x => !kin.includes(x[0])); return a[1] < (sum(a[0]) > .5 ? .5 : .64) || (b && a[1] < b[1] + .1) ? null : a[0];
}
/* A card already in the tray is known by its picture, without reading anything: when the phone moved, or the cards were picked up and put back.
   Only when none of its other printings has nearly the same picture. */
const printings = new Map(); // id -> pictures of its other printings
async function recall(c) {
  const list = [...new Set(tray.filter(e => !e.grade && !e.mark).map(e => e.id))].slice(0, 24).map(Match.get).filter(x => x && Match.family(x).length < 2); if (!list.length) return null;
  const refs = await Promise.all(list.map(x => cleanArt(x).catch(() => null))), l = (await call('alike', { refs, shot: c.face.shot })).map((v, i) => [list[i], v ?? -1]).sort((a, b) => b[1] - a[1]), [a, b] = l; if (a[1] < .58 || (b && a[1] < b[1] + .1)) return null;
  const id = a[0].id; if (!printings.has(id)) printings.set(id, Promise.all(Match.twins(a[0]).filter(x => Math.abs(x.year - a[0].year) < 4).slice(0, 16).map(x => cleanArt(x).catch(() => null)))); const others = (await printings.get(id)).filter(Boolean);
  return others.length && a[1] < Math.max(...await call('alike', { refs: others, shot: c.face.shot })) + .1 ? null : a[0];
}
/* The words on the card, and then the pictures of every card with that name. */
async function readWords(t, id, at) {
  const key = 'sharp' + (t.no ?? id) + Math.random(), same = new Map(), lead = Num.lead([...(t.sharp || [])]); let named = null;
  for (let i = 0; i < 2 && !t.card; i++) { const m = await look(id, at, key, i, lead ? spell(lead) : '').catch(() => null); if (!m) break; if (m.named) named = m; if (m.named && !m.sure) await compareArt(m, same, key, true).catch(() => {}); if (m.sure) { const kin = Match.family(m.list[0]), c = kin.length > 1 ? await settle(id, at, kin) : m.list[0]; if (c) return priced(t, c, id, at); t.ask = kin; break; } }
  call('forget', { key }).catch(() => {}); if (!t.card && !t.ask && named) t.ask = named.list.filter(c => c.key === named.list[0].key).slice(0, 30);
}
/* A photo from the phone with several cards in it. Returns how many were priced, or 0 when it shows just one card. */
async function readGroup(img, close) { // close: look for smaller cards, once it is clear there isn't one big one
  const W = img.naturalWidth, H = img.naturalHeight, side = Math.max(W, H), whole = () => cut(img, (W - side) / 2, (H - side) / 2, side), copies = new Map(); const s = await findAll(await whole(), [], close ? CLOSE : WINS); let done = 0;
  try { if (s.list.filter(d => d.at.score > 1.55 && d.w < .46).length < 2) return 0; findView(`Reading ${s.list.length} cards…`, ''); await Promise.all(s.list.slice(0, 12).map(async d => { const t = { seen: new Map() }; await readSharp(t, s.id, d.at, d.face); if (!t.card) await readWords(t, s.id, d.at); if (t.card) { done++; copies.set(t.entry, (copies.get(t.entry) || 0) + 1); } })); for (const [e, n] of copies) if (n > (e.qty || 1)) { e.qty = n; keep(e); } return done > 1 ? done : 0; } finally { letGo(s.id); }
}
async function tableTurn(r) {
  const sized = onTable.filter(c => c.card && !c.miss), sure = middle(sized.map(c => c.w)), gone = onTable.filter(c => c.miss).length >= Math.max(1, onTable.length / 2), look4 = new Set(onTable.filter(c => !c.card || c.miss).slice(0, 4)); // cards still to be read come first; the known ones take turns, and move along with the rest
  for (const c of onTable.filter(c => c.card && !c.miss).sort((a, b) => a.checked - b.checked).slice(0, 3)) look4.add(c);
  const wins = [...look4].map(c => [...c.mid, Math.min(1, c.h * 1.9)]), covered = w => onTable.some(c => c.card && !c.miss && apart(c.mid, w) < c.w * .3) && sweep % 3; let k = !onTable.length || gone ? 8 : shooting ? 1 : 2;
  for (let i = 0; i < 16 && k; i++) { const w = WINS[sweep++ % WINS.length]; if (!covered(w)) { wins.push(w); k--; } }
  const f = await snap(r, null, { max: 2200, name: 'table', wins }), id = f.id; if (!wide || !live || open()) return letGo(id); dim = f.dark;
  // The same card turns up in several windows: keep the clearest outline of each. All cards lie on the same table, so they should be about the same size; when the phone moves closer or away they all change together.
  for (const d of f.found) Object.assign(d, shape(d.at)); const good = f.found.filter(d => d.at.score > 1.55), fits = w => good.filter(d => Math.abs(d.w / w - 1) < .22).length, size = sure && fits(sure) > (sized.length > 1 ? 0 : 1) ? sure : 0;
  const found = []; for (const d of f.found.sort((a, b) => b.at.score - a.at.score)) { if (size && Math.abs(d.w / size - 1) > .22) continue; if (!found.some(o => apart(o.mid, d.mid) < Math.max(o.w, d.w) * .55)) found.push(d); }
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
    if (back) { Object.assign(back, { fresh: id, checked: id, at: d.at, mid: d.mid, w: d.w, h: d.h, miss: 0 }); lost = lost.filter(c => c !== back); if (!onTable.includes(back)) onTable.push(back); } else { stills = Math.min(stills, 1); onTable.push({ no: ++tableNo, fresh: id, checked: id, at: d.at, mid: d.mid, w: d.w, h: d.h, face: d.face, miss: 0, hits: 1, seen: new Map(), tried: new Map(), reads: 0, checks: 0, card: null }); }
  }
  if (!wide) return letGo(id);
  for (const c of onTable) if (c.miss > (c.card ? 5 : 2) && c.card) lost.push(c); onTable = onTable.filter(c => c.miss <= (c.card ? 5 : 2)); lost = lost.slice(-20); drawTags();
  // One card followed twice is one card. Two copies count as two only when both are seen, well apart, several times over.
  onTable = onTable.filter(c => !onTable.some(o => o !== c && apart(o.mid, c.mid) < Math.max(o.w, c.w) * .7 && (!!o.card > !!c.card || (!!o.card === !!c.card && (o.miss < c.miss || (o.miss === c.miss && o.no < c.no))))));
  for (const e of new Set(onTable.map(c => c.entry).filter(Boolean))) { const l = onTable.filter(c => c.entry === e && c.miss < 2 && c.hits > 1); if (l.length < 2 || l.length <= (e.qty || 1) || e.grade || !tray.includes(e)) { pairs.delete(e); continue; } const p = (pairs.get(e) || 0) + 1; pairs.set(e, p); if (p > 4) { e.qty = l.length; pairs.delete(e); keep(e); } }
  const here = onTable.filter(c => !c.miss && c.fresh === id), fine = c => c.w * r[2] > 310, todo = onTable.filter(c => !c.card && !c.ask && c.hits > 1), steady = apart(go, [0, 0]) < .03;
  if (todo.length && steady && !shooting && !noStill && !document.hidden && performance.now() - stillAt > Math.min(12000, 700 * 2 ** stills) && (todo.some(c => !fine(c)) || todo.every(c => c.reads > 2))) readStill(r);
  const next = here.filter(c => !c.card && !c.busy).sort((a, b) => a.reads - b.reads);
  // Reading goes on by itself while the next frame is already being looked at.
  const jobs = next.slice(0, shooting ? 1 : 4).map(c => { c.busy = true; return readTableCard(c, id).catch(e => console.error('table', e)).finally(() => { c.busy = false; }); }); if (jobs.length) call('hold', { id }).catch(() => {});
  const check = here.find(c => c.card && c.entry?.kinds && c.checks < 6 && !c.checking); if (check && !todo.length) await tableExtras(check, id).catch(() => {});
  // It came here by itself, and the cards are gone or only one is left: back to one at a time.
  if (!chosenWide) { alone = onTable.length < 2 ? alone + 1 : 0; if (alone > (onTable.length ? 12 : 7)) { Promise.allSettled(jobs).then(() => letGo(id)); return setMany(false); } }
  const done = onTable.filter(c => c.card).length, all = Math.max(done, onTable.filter(c => c.hits > 1).length); if (!shooting) hint(!all ? (dim ? 'It’s dark. Tap the bolt for light' : 'Lay the cards side by side') : done < all ? `${done} of ${all} priced` : `${cards(done)} priced`);
  const stuck = noStill && todo.filter(c => c.reads > 5 || !fine(c)).length > 0 && onTable.length > 1; if (stuck !== !$('match').hidden) { $('match').hidden = !stuck; if (stuck) $('match').textContent = 'Take one sharp photo of them'; }
  drawTags(); Promise.allSettled(jobs).then(() => { if (slowBusy !== id) letGo(id); }); await wait(todo.length ? 10 : 140);
}
// Where the number may be, from likely to less likely. Cards are small here, so these look at a wider strip than VIEWS.
const SMALL = [[0, .87, 800], [.05, .905, 850], [.7, .86, 820], [0, .97, 800], [.7, .84, 1100], [.07, .9, 1100]];
async function readTableCard(c, id) {
  if (!(c.reads % 4)) { const card = await recall(c).catch(() => null); if (card) return onTable.includes(c) && wide && priced(c, card, id); }
  const k = c.reads++, order = c.order ??= [0, 1, 2, 3, 4, 5], tries = (k % 2 ? [order[0], ...order.slice(3)] : order.slice(0, 3)).map(v => [v, k % 4 > 1 && c.at.other ? c.at.other : c.at.at, SMALL[v]]);
  for (const [v, got] of await call('glimpse', { id, tries })) { for (const [s, p] of got) { const e = c.seen.get(s) || { sum: 0 }; e.sum += p; c.seen.set(s, e); } if (got.length && got[0][1] > (Num.bare(got[0][0]) ? .8 : .5)) c.order = [v, ...c.order.filter(x => x !== v)]; }
  const s = Num.lead([...c.seen].map(([s, e]) => [s, e.sum]), c.tried), sum = c.seen.get(s)?.sum;
  if (s && !(sum < c.tried.get(s) + .5)) { const was = unsettled, card = await byArt({ s, sum: Math.min(sum, .7) }, c.face, id, c.at); if (card) return onTable.includes(c) && wide && priced(c, card, id); const split = unsettled > was; c.tried.set(s, sum - (split ? .5 : 0)); if (split && ++c.split > 3) c.ask = Match.family(Num.cards(s)[0]); c.split ??= 1; }
  else if (c.reads > 1) { const best = await byHints(new Map([...c.seen].map(([s, e]) => [s, e.sum])), [c.face], new Map(), 16).catch(() => null); if (best && !c.card && onTable.includes(c)) { const kin = Match.family(best), card = kin.length > 1 ? await settle(id, c.at, kin) : best; if (card) return wide && priced(c, card, id); } }
  // Can't make out the number: let the slow reader look at the whole card, one card at a time.
  if (c.reads > 7 && !slowBusy && c.reads % 4 === 3) { slowBusy = id; call('hold', { id }).catch(() => {}); look(id, c.at, 'table' + c.no, c.slow = (c.slow ?? -1) + 1, s && sum > .6 ? spell(s) : '').then(async m => { if (!m.sure || c.card || !onTable.includes(c)) return; const kin = Match.family(m.list[0]), card = kin.length > 1 ? await settle(id, c.at, kin) : m.list[0]; if (card && !c.card && wide) priced(c, card, id); }).catch(() => {}).finally(() => { slowBusy = 0; letGo(id); }); }
}
/* A card on the table is known: into the tray with it. */
function priced(c, card, id, where) {
  if (c.card) return; c.card = card; c.ask = null; const had = tray.find(x => keyOf(x) === keyOf({ id: card.id })); navigator.vibrate?.(25);
  if (had) { c.entry = had; if (!had.kinds && !had.busy) fill(had); }
  else { c.entry = { id: card.id, name: card.name, set: card.set, num: card.num, total: card.total, kind: 0, uid: uid(), qty: 1 }; adopt(c.entry); tray.unshift(c.entry); saveTray(); drawTray(true); fill(c.entry); }
  if (id) photo(id, (where || c.at).at, 720, 1006).then(p => { if (p) keepShot(card.id, p); }).catch(() => {}); drawTags();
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
  stills = 0; stillAt = 0; $('match').hidden = true; wide = on; chosenWide = on && !auto; alone = 0; probed = performance.now(); onTable = []; lost = []; sweep = 0; last = null; unread(); trace(null); $('many').setAttribute('aria-pressed', on); $('cam').classList.toggle('many', on); drawTags(); hint(on ? auto ? 'Several cards. Reading…' : 'Lay the cards side by side' : IDLE);
}
$('many').onclick = () => setMany(!wide);
