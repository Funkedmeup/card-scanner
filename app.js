const API = 'https://api.tcgdex.net/v2/en';
const $ = i => document.getElementById(i), el = (t, txt) => { const e = document.createElement(t); if (txt != null) e.textContent = txt; return e; };
const mem = { get(k, d) { try { return JSON.parse(localStorage.getItem('pcs-' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('pcs-' + k, JSON.stringify(v)); return true; } catch { return false; } } };
let stream = null, live = false, starting = false, failed = false, cur = mem.get('cur', 'CAD'), rates = mem.get('rates', null);
const shots = new Map(); // photos from this session, by card id. Only the latest few, because phones limit picture memory.
function keepShot(id, c) { shots.delete(id); shots.set(id, c); while (new Set(shots.values()).size > 8) { const [k, v] = shots.entries().next().value; shots.delete(k); if (![...shots.values()].includes(v)) v.width = 0; } }
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const amount = v => { const t = String(v).replace(/[$\s]/g, ''); return t === '' ? null : /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? +t.replace(/,/g, '') : +t.replace(/,(\d{1,2})$/, '.$1'); };
let card = null, saved = mem.get('cards', []), pools = { tray: [], binder: [], mine: [], theirs: [], ...mem.get('pools', {}), tray: mem.get('tray', []) }, pool = pools[mem.get('pool')] ? mem.get('pool') : 'tray', tray = pools[pool], guesses = []; // pools: the everyday tray, and those of a card show (shows.js). tray is the one being filled
for (const c of saved) c.uid ??= uid();

/* ---------- card index ---------- */
/* All work on camera pixels happens in eye.js, in the background, so the live picture never has to wait for it. */
let eye = null, calls = 0, quick = false; const answers = new Map(); // eye: the worker, or null when it has to run in the page itself
function call(name, args, move) { if (!eye) return (async () => Eye.api[name](args || {}))(); return new Promise((ok, no) => { const k = ++calls; answers.set(k, [ok, no]); eye.postMessage({ call: name, k, args }, move || []); }); }
async function wake() {
  const extra = mem.get('extra', []);
  if (typeof Worker === 'function' && typeof OffscreenCanvas === 'function') try {
    eye = new Worker('eye.js'); const broken = new Promise((_, no) => { eye.onerror = e => no(new Error(e.message || 'worker')); });
    eye.onmessage = e => { const { k, r, x, ask, i, pic } = e.data; if (ask) { readText(i, pic).then(answer => eye.postMessage({ told: ask, answer }), () => eye.postMessage({ told: ask, failed: true })); return; } const w = answers.get(k); answers.delete(k); if (x) w?.[1](new Error(x)); else w?.[0](r); };
    const list = fetch('cards.json').then(r => { if (!r.ok) throw new Error('index'); return r.json(); }); list.catch(() => {});
    const a = await Promise.race([call('start', { extra }), broken]); Match.load(await list, null, true); Match.load(extra, null, true); Match.all().forEach((c, i) => { c.g = a.groups[i]; }); Num.load(Match.all()); quick = a.quick; return;
  } catch (e) { console.warn('background reader', e); eye?.terminate(); eye = null; answers.clear(); }
  for (const src of ['read.js', 'eye.js']) await new Promise((ok, no) => { const t = document.createElement('script'); t.src = src; t.onload = ok; t.onerror = no; document.head.append(t); }); Eye.listen((i, pic) => readText(i, pic)); quick = (await call('start', { extra })).quick;
}
const ready = wake().then(() => { newSets().catch(() => {}); });
ready.catch(() => hint('The card list didn’t load. Check your connection and reopen the app.'));
async function newSets() { // once a week, add sets released after this app was built
  if (Date.now() - mem.get('extraAt', 0) < 6048e5) return;
  const have = Match.sets(), skip = new Set(mem.get('skip', [])), extra = mem.get('extra', []), all = await get(API + '/sets');
  for (const s of all.filter(s => !have.has(s.id) && !skip.has(s.id)).slice(-25)) {
    const d = await get(`${API}/sets/${encodeURIComponent(s.id)}`);
    if (d.serie?.id === 'tcgp') { skip.add(s.id); continue; } // app-only cards, never printed
    if (!d.cards?.length) continue;
    const row = [d.id, d.name, d.cardCount?.official || 0, +(d.releaseDate || '').slice(0, 4) || 0, d.abbreviation?.official || d.tcgOnline || '', d.cards.map(c => [String(c.localId), c.name]), d.serie?.id || ''];
    extra.push(row); if (eye) Match.load([row], null, true); await call('more', { row }); if (eye) Num.load(Match.all());
  }
  mem.set('skip', [...skip]); mem.set('extra', extra); mem.set('extraAt', Date.now());
}
async function get(u) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 15000);
  try { const r = await fetch(u, { cache: 'no-cache', signal: c.signal }); if (!r.ok) throw Object.assign(new Error('http'), { status: r.status }); return await r.json(); } finally { clearTimeout(t); }
}

/* ---------- views ---------- */
const sheets = ['result', 'sell', 'check', 'find', 'list', 'trade', 'shows', 'showEdit', 'showPage', 'picker', 'dealPage'], open = () => sheets.some(s => !$(s).hidden);
function show(id) { for (const s of sheets) { $(s).hidden = s !== id; $(s).style.transform = ''; } $('veil').hidden = !id; if (id) $(id).scrollTop = 0; else { document.activeElement?.blur?.(); swap = null; fresh(); drawTray(); } }
const hint = t => { if ($('hint').textContent !== t) $('hint').textContent = t; };
const IDLE = 'Scan a card', NEXT = 'Next card';

/* Every sheet closes by swiping down, tapping outside it, or the X. */
$('veil').onclick = () => show(null);
for (const id of sheets) {
  const e = $(id), bar = el('div'), x = el('button'); x.innerHTML = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19"/></svg>'; bar.className = 'grab'; x.className = 'x'; x.setAttribute('aria-label', 'Close'); x.onclick = () => show(null); bar.append(el('i'), x); e.prepend(bar);
  let y0 = null, t0 = 0, dy = 0;
  e.addEventListener('touchstart', ev => { y0 = ev.touches.length === 1 && e.scrollTop <= 0 && !ev.target.closest('input,textarea,select') ? ev.touches[0].clientY : null; dy = 0; t0 = Date.now(); }, { passive: true });
  e.addEventListener('touchmove', ev => { if (y0 == null) return; dy = ev.touches[0].clientY - y0; if (dy <= 0 || e.scrollTop > 0) { if (dy < -4) y0 = null; e.style.transform = ''; return; } if (ev.cancelable) ev.preventDefault(); e.style.transition = 'none'; e.style.transform = `translateY(${dy}px)`; }, { passive: false });
  const end = () => { if (y0 == null) return; y0 = null; e.style.transition = ''; if (dy > 110 || (dy > 40 && dy / (Date.now() - t0) > .5)) show(null); else e.style.transform = ''; };
  e.addEventListener('touchend', end); e.addEventListener('touchcancel', end);
}

/* ---------- camera ---------- */
let wide = false; // scanning a whole table of cards at once: table.js
async function startCam() {
  if (starting || live) return; starting = true;
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw { name: 'NotFoundError' };
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } });
    const t = stream.getVideoTracks()[0], can = t.getCapabilities?.() || {}; t.addEventListener('ended', stopCam);
    // Recent iPhones can't focus closer than about 20 cm. Zooming in lets the card fill the square from further back, where it is sharp.
    if (can.zoom?.max > 1) await t.applyConstraints({ advanced: [{ zoom: Math.min(1.7, can.zoom.max) }] }).catch(() => {});
    $('video').srcObject = stream; await $('video').play().catch(() => {});
    $('torch').hidden = !can.torch; $('torch').setAttribute('aria-pressed', 'false'); live = true;
  failed = false; } catch (e) {
    failed = true; $('startMsg').textContent = e?.name === 'NotAllowedError' ? 'The camera is blocked. Allow it for this site in your phone’s browser settings, then tap Open camera. You can also use a photo.' : 'No camera is available right now. You can use a photo or search instead.';
  }
  starting = false; if (document.hidden && live) stopCam(); else base(); fresh();
}
function base() { $('cam').hidden = failed; $('start').hidden = !failed; }
function stopCam() { const c = $('view'); c.width = c.width; stream?.getTracks().forEach(t => t.stop()); stream = null; live = false; $('video').srcObject = null; base(); }
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (live) stopCam(); } else startCam(); });
/* iPhones can lay out a camera video at the wrong size, so the app draws the picture itself, filling the screen.
   square() below uses the same sums, so the frame and the outline always match what is shown. */
function mirror() {
  const v = $('video'), c = $('view'), W = v.videoWidth, H = v.videoHeight, w = c.clientWidth, h = c.clientHeight;
  if (live && W && w && !open()) {
    const d = Math.min(2, devicePixelRatio || 1), cw = Math.round(w * d), ch = Math.round(h * d); if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
    const s = Math.max(w / W, h / H), sw = w / s, sh = h / s; c.getContext('2d', { alpha: false }).drawImage(v, (W - sw) / 2, (H - sh) / 2, sw, sh, 0, 0, cw, ch);
  }
  if (v.requestVideoFrameCallback && live && !open()) v.requestVideoFrameCallback(mirror); else setTimeout(mirror, 120);
}
mirror();
function square() { // the square on screen, in camera pixels
  const v = $('video'), g = $('guide').getBoundingClientRect(), b = v.getBoundingClientRect(), W = v.videoWidth, H = v.videoHeight; if (!W || !b.width) return null;
  const s = Math.max(b.width / W, b.height / H), side = Math.min(g.width / s, W, H), x = (g.left + g.width / 2 - b.left + (W * s - b.width) / 2) / s - side / 2, y = (g.top + g.height / 2 - b.top + (H * s - b.height) / 2) / s - side / 2;
  return [Math.max(0, Math.min(W - side, x)), Math.max(0, Math.min(H - side, y)), side, side].map(Math.round);
}

/* ---------- reading cards, all on the phone ---------- */
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
let crew = null; // two text readers: one for the wording, one for the number
const getCrew = () => crew ??= Promise.all([0, 1].map(() => Tesseract.createWorker('eng', 1, { workerPath: 'ocr/worker.min.js', corePath: 'ocr', langPath: 'ocr', workerBlobURL: false }).then(async w => { await w.setParameters({ tessedit_pageseg_mode: '11' }); return w; }))).catch(e => { crew = null; throw e; });
async function readText(i, pic) { const w = (await getCrew())[i], { data } = await w.recognize(pic); return { list: data.words.filter(x => x.confidence > 20).map(x => [x.text, x.confidence]), lines: data.text }; }
/* Hands a frame to the background reader: the square r of the camera. Returns where the card is, and how much it looks like ref. */
let frameNo = 0, way = 0, blank = 0, spare = null; // way: how frames are passed on, in case a browser can't do the quickest one
async function snap(r, ref, o = {}) { // o: for a whole table, { max, name, wins }
  const id = ++frameNo, n = Math.min(o.max || 1700, r[2]), v = $('video'); let args = { id, n, ref, wins: o.wins }, move = [];
  if (way === 0 && eye) try { args.pic = await createImageBitmap(v, ...r); move = [args.pic]; } catch { way = 1; }
  if (!args.pic) { spare ??= canvas(n, n); if (spare.width !== n) spare.width = spare.height = n; const x = spare.getContext('2d', { willReadFrequently: way === 2 }); x.drawImage(v, ...r, 0, 0, n, n); if (!eye) args.pic = spare; else if (way === 1) { args.pic = await createImageBitmap(spare); move = [args.pic]; } else { args.pixels = x.getImageData(0, 0, n, n).data; move = [args.pixels.buffer]; } }
  const out = await call(o.name || 'see', args, move); out.id = id; if (out.lit) blank = 0; else if (eye && way < 2 && ++blank > 3) { way++; blank = 0; spare = null; } return out;
}
const letGo = id => { call('drop', { id }).catch(() => {}); };
/* A flat picture of the card in a kept frame. */
async function photo(id, at, w, h) { const d = await call('photo', { id, at, w, h }); if (!d) return null; const c = canvas(w, h); c.getContext('2d').putImageData(new ImageData(d, w, h), 0, 0); return c; }
/* One thorough look at a card in a kept frame, added to what is known under `key`. */
async function look(id, at, key, turn, lead) {
  await getCrew(); const quad = turn % 2 && at.other ? at.other : at.at, m = await call('look', { id, key, at: quad, turn, low: turn % 2 > 0 && !at.other, deep: !last?.again, lead });
  m.list = m.list.map(Match.get).filter(Boolean); m.photo = () => photo(id, quad, 900, 1257).catch(() => null); m.free = () => letGo(id); return m;
}

/* Same card, several printings: compare the scan with each printing's picture. Skipped if the picture site won't allow it. */
const clean = new Map(); let artOpen = true;
async function cleanArt(c) {
  if (clean.has(c.id)) return clean.get(c.id); const u = art(c); if (!u || !artOpen) return null; let r;
  try { r = await fetch(u, { mode: 'cors', cache: 'no-cache', signal: AbortSignal.timeout?.(6000) }); } catch (e) { if (e.name !== 'TimeoutError' && ![...clean.values()].some(Boolean)) artOpen = false; return null; }
  let out = null; if (r.ok) try { const b = await createImageBitmap(await r.blob()), m = canvas(Find.RW * 4, Find.RH * 4), s = canvas(Find.RW, Find.RH), x = s.getContext('2d', { willReadFrequently: true }); m.getContext('2d', { willReadFrequently: true }).drawImage(b, 0, 0, m.width, m.height); x.imageSmoothingQuality = 'high'; x.drawImage(m, 0, 0, s.width, s.height); out = x.getImageData(0, 0, s.width, s.height).data; } catch {}
  clean.set(c.id, out); return out;
}
async function compareArt(m, seen, key, patient) { // weighs in how much each printing's picture looks like the scan. Pictures still on their way are compared on a later look.
  const name = m.list[0].key, kin = m.list.filter(c => c.key === name).slice(0, 18); if (kin.length < 2 || !artOpen) return;
  const all = Promise.all(kin.map(cleanArt)); await (patient ? all : Promise.race([all, wait(250)])); const got = kin.filter(c => clean.get(c.id)); if (!got.length) return;
  for (const c of kin) if (clean.has(c.id) && !clean.get(c.id)) seen.set(c.id, Match.NONE); // no picture of this one exists
  const look = got.filter(c => !(seen.get(c.id) < .3)), v = await call('alike', { refs: look.map(c => clean.get(c.id)), shot: m.shot }); look.forEach((c, i) => seen.set(c.id, Math.max(seen.get(c.id) ?? -1, v[i])));
  const r = await call('weigh', { key, seen: [...seen].filter(x => typeof x[0] === 'string') }); if (r) { r.list = r.list.map(Match.get).filter(Boolean); Object.assign(m, r); }
}

/* Hands-free. Every frame, the quick reader looks for the small number in the bottom corner. Once a number that really exists shows up,
   the card's own picture (or its name) has to agree, and the card drops into the tray. If that gets nowhere, the slower text reader
   works alongside, going through the whole card. The camera never stops. */
let turn = 0, missing = 0, looks = 0, latest = null, epoch = 0, likeness = new Map(), asked = '', slab = null, slabLooks = 0, still = null;
let last = null, sight = null; // the card just added, and the one being read now: what each looks like, so a swap is noticed
let seen = new Map(), glimpses = 0, busyRead = false, proof = null, tried = new Map(); // numbers seen on this card so far; whether the slow reader is at work; the check on the best number; numbers checked that didn't fit
const unread = () => { call('forget', { key: epoch }).catch(() => {}); latest?.free?.(); latest = null; turn = looks = slabLooks = glimpses = 0; slab = null; likeness = new Map(); seen = new Map(); proof = null; tried = new Map(); unsettled = 0; epoch++; $('match').hidden = true; };
function fresh() { unread(); missing = 0; hint(IDLE); }
let dim = false; // was the last frame dark?
const wait = ms => new Promise(r => setTimeout(r, ms));
/* Where to look: [left edge, top edge, size the card is brought to]. Newer cards have the number at the left, older ones at the right.
   "Low" is for when the bar above the number was taken for the bottom of the card. */
const VIEWS = [[.07, .9, 1100], [0, .97, 800], [.7, .84, 1100], [0, .89, 800], [.7, .86, 820]];
/* One quick look. Adds up how sure each number is over the frames, and returns the leader once it is worth checking. */
let order = [0, 1, 2, 3, 4]; // the places to look, the one that worked last first
async function glimpse(id, at) {
  const k = glimpses++, mine = epoch, tries = (k % 2 ? [order[0], ...order.slice(3)] : order.slice(0, 3)).map(v => [v, k % 4 > 1 && at.other ? at.other : at.at, VIEWS[v]]); // two frames cover every place
  const res = await call('glimpse', { id, tries }); if (mine !== epoch) return null;
  for (const [v, got] of res) { for (const [s, p] of got) { const e = seen.get(s) || { sum: 0, n: 0, top: 0 }; e.sum += p; e.n++; e.top = Math.max(e.top, p); seen.set(s, e); } if (got.length && got[0][1] > (Num.bare(got[0][0]) ? .8 : .5)) order = [v, ...order.filter(x => x !== v)]; }
  const a = Num.lead([...seen].map(([s, e]) => [s, e.sum]), tried); return a ? { s: a, ...seen.get(a) } : null;
}
/* The original, or one of its anniversary reprints? The number is the same, so the scan is held against each one's picture, only where those differ:
   the Pikachu logo with 25 or 30. Returns the card, or null when this frame can't tell or a picture is missing; after a few of those the person is asked,
   because the prices can be worlds apart. */
let unsettled = 0;
async function settle(id, at, kin) {
  const refs = await Promise.all(kin.map(c => Promise.all([bigArt(c), cleanArt(c)]).then(([a, small]) => small ? { px: a.px, small } : null, () => null))); let out = null;
  if (refs.every(Boolean)) { let r = await call('tell', { id, at: at.at, refs }); if (r && r.lead < .15 && at.other) r = await call('tell', { id, at: at.other, refs }); if (r && r.lead >= .15) out = kin[r.best]; }
  if (out) unsettled = 0; else unsettled++; return out;
}
const askWhich = kin => { unsettled = 0; asked = kin[0].key; choose(kin, c => { asked = c.key; show(null); add(c, null, null); }); $('findMsg').textContent = 'Same number on each. Look for the Pikachu logo with 25 or 30 on the picture.'; };
/* Which card with this number is it? Its picture has to look like the one in view, or its name has to be readable. Returns the card, or null when nothing fits. */
async function byArt(best, face, id, at, stale = () => false) { // going by the picture
  const cards = Num.cards(best.s);
  const refs = await Promise.all(cards.map(cleanArt)); if (stale()) return null;
  const likes = await call('alike', { refs, shot: face.shot });
  // A promo without a picture of its own is often a reprint: the same card from a regular set will do to recognise it.
  if (Num.bare(best.s) && !likes.some(v => v > .5)) for (const [i, c] of cards.entries()) { if (refs[i]) continue; const kin = (await Promise.all(Match.twins(c).filter(x => x.year >= c.year - 2).slice(0, 8).map(cleanArt))).filter(Boolean); if (stale()) return null; if (kin.length) { const v = Math.max(...await call('alike', { refs: kin, shot: face.shot })); if (v > (best.sum > 1.6 ? .4 : .5)) return c; } }
  const fits = cards.map((c, i) => ({ c, v: likes[i] })).filter(x => x.v != null).sort((a, b) => b.v - a.v), f = fits[0], need = best.sum > 1.6 ? .33 : best.sum > .8 ? .4 : .5; if (!f) return null; // the same card scores about .7, a different one about .15
  const kin = Match.family(f.c), other = fits.find(x => !kin.includes(x.c)), ok = f.v > (cards.some((c, i) => likes[i] == null && !kin.includes(c)) ? .6 : need) && (!other || f.v > other.v + .06); if (!ok) return null;
  return kin.length > 1 ? settle(id, at, kin) : f.c;
}
async function prove(best, view, mine, bar, id, at) {
  const cards = Num.cards(best.s); if (cards.length === 1) priceSoon(cards[0].id).catch(() => {});
  const byPicture = byArt(best, view, id, at, () => mine !== epoch).catch(() => null);
  const byName = (async () => {
    const pic = await bar; if (!pic) return null; const words = (await readText(0, pic)).lines.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[a-z]{3,}/g) || []; if (mine !== epoch) return null;
    const fits = cards.map(c => ({ c, v: Match.nameIn(c, words) })).filter(x => x.v).sort((a, b) => b.v - a.v); return fits[0] && (!fits[1] || (fits[0].v > fits[1].v && Match.plain(fits[0].c.name) !== Match.plain(fits[1].c.name))) && Match.family(fits[0].c).length < 2 ? fits[0].c : null;
  })().catch(() => null);
  const one = await Promise.race([byPicture.then(c => c || byName), byName.then(c => c || byPicture)]); return { card: one };
}
function land(c, g, face, id, at) { // into the tray, and look for a grading label while the card is still there
  call('hold', { id }).catch(() => {}); guesses = Match.near(c); add(c, g, face); trace(null); const l = last, label = last && !g ? (last.label = 3, checkLabel(id, at, true)) : null; unread();
  photo(id, at.at, 720, 1006).then(p => { if (p) keepShot(c.id, p); }).catch(() => {}); Promise.allSettled([label, g ? null : priceSoon(c.id).then(() => wait(0)).then(() => l === last && !l.marking && checkStamp(id, at))]).finally(() => letGo(id));
}
const refused = new Map(); // cards taken back moments ago
async function recheck(entry, c, view) {
  const r = await cleanArt(c).catch(() => null); if (!r || (await call('alike', { refs: [r], shot: view.shot }))[0] > .25 || !tray.includes(entry) || entry.qty > 1 || entry.own) return;
  refused.set(c.id, performance.now()); tray = tray.filter(x => x !== entry); saveTray(); drawTray(); $('toast').hidden = true; if (last?.entry === entry) { last = null; unread(); }
}
/* A graded card is priced by its grade, so the space above a card just added is checked for a label. */
async function checkLabel(id, at) {
  const l = last; if (!(l?.entry || l?.twin) || !(l.label > 0) || l.reading) return; l.reading = true; l.label--;
  try {
    const p = await call('strip', { id, at: at.at, first: l.label === 2 }); if (!p?.pic) { if (p) l.label = 0; return; }
    const t = (await readText(1, p.pic)).lines, g = Grade.parse(t), c = l.entry; if (last !== l) return;
    if (!c) { if (g?.sure || (g && !l.label)) { const was = l.twin; l.label = 0; add(Match.get(was.id), { by: g.by, score: g.sure ? g.score : '', cert: g.cert }, l.face); } else if (!g && !Grade.hints(t) && l.label < 2) l.label = 0; return; } // the same card is in the tray ungraded: this one is a slab of its own
    if (!tray.includes(c) || c.grade || c.own) return;
    if (Grade.hints(t) && Grade.japanese(t)) { tray = tray.filter(x => x !== c); saveTray(); drawTray(); hint('Japanese card. This app only has English cards so far'); l.label = 0; }
    else if (g?.sure || (g && !l.label)) { c.grade = { by: g.by, score: g.sure ? g.score : '', cert: g.cert }; l.key = keyOf(c); l.label = 0; toast(c, '', 'Undo', () => drop(c)); fill(c); } else if (!g && !Grade.hints(t) && l.label < 2) l.label = 0;
  } catch {} finally { l.reading = false; }
}
/* A prerelease or promo copy can have the same number as the plain card, with only a stamp on the picture to tell them apart. When stamped copies
   of the card just added exist, the scan is compared with the clean picture, until two frames agree on where the stamp is. */
const plainArt = new Map(); // id: {px: the clean picture, grey}
async function bigArt(c) {
  if (!plainArt.has(c.id)) { const r = await fetch(art(c), { mode: 'cors', signal: AbortSignal.timeout?.(6000) }); if (!r.ok) throw new Error('art'); const b = await createImageBitmap(await r.blob()), s = canvas(Find.TW, Find.TH), x = s.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(b, 0, 0, s.width, s.height); const px = x.getImageData(0, 0, s.width, s.height).data; if (plainArt.size > 30) plainArt.clear(); plainArt.set(c.id, { px, grey: Float32Array.from({ length: px.length / 4 }, (_, i) => px[i * 4] * .3 + px[i * 4 + 1] * .59 + px[i * 4 + 2] * .11) }); }
  return plainArt.get(c.id);
}
const greyArt = async c => (await bigArt(c)).grey;
async function checkStamp(id, at) {
  const l = last, m = Match.get((l.entry || l.twin)?.id), plain = l.entry || tray.find(x => x.id === m?.id && !x.grade && !x.mark) || tray.find(x => x.id === m?.id && !x.grade); if (!plain?.kinds) return; // the versions arrive with the price
  const marked = plain.kinds.map((k, i) => ({ k, i })).filter(x => x.k.stamp); if (!marked.length || !m || m.bare || m.year < 2020 || (l.entry && (plain.grade || plain.own || plain.kind))) { l.stamp = 0; return; }
  l.marking = true; l.stamp--;
  try {
    const [ref, small] = await Promise.all([greyArt(m), cleanArt(m)]); if (!small) { l.stamp = 0; return; } let r = await call('stamp', { id, at: at.at, ref, small }); if (r && !r.yes && !r.no && at.other) r = await call('stamp', { id, at: at.other, ref, small }); if (last !== l || !r) return; if (r.no && (l.bare = (l.bare || 0) + 1) > 1) l.stamp = 0; if (!r.yes) return;
    const [x, y] = r.place; if (!r.sure && !(l.spots ??= []).some(p => Math.abs(p[0] - x) < 2 && Math.abs(p[1] - y) < 2)) { l.spots.push(r.place); return; }
    l.stamp = 0; const pick = (marked.find(x => x.k.stamp.length === 1 && x.k.stamp[0] === 'set-logo') || marked[0]), had = tray.find(x => x !== l.entry && x.id === m.id && !x.grade && x.mark); let e = l.entry;
    if (had) { if (e) { tray = tray.filter(x => x !== e); saveTray(); } l.entry = null; l.twin = m; l.key = keyOf(had); drawTray(); return toast(had, `${had.name}, stamped, is already in the tray`, 'Add another', () => { had.qty = (had.qty || 1) + 1; keep(had); }); }
    if (e) { if (!tray.includes(e) || e.kind || e.grade || e.own) return; e.kind = pick.i; e.mark = 1; } else { e = { ...plain, kind: pick.i, mark: 1, qty: 1, own: null }; delete e.deal; add(m, null, l.face, e); last.stamp = last.label = 0; }
    keep(e); drawTray(); toast(e, `${e.name}, ${pick.k.label.split(', ').pop()}  ${plainMoney(each(e))}`, 'Not stamped', () => { e.kind = 0; delete e.mark; keep(e); drawTray(); });
  } catch { l.stamp -= 3; } finally { l.marking = false; }
}
const spell = s => Num.bare(s) ? Num.cards(s).map(c => c.bare ? `${c.code} EN ${s}` : c.sid === 'cel25' ? fullNo(c) : c.num).join('\n') : s; // a number as the slow reader expects it
/* The slow reader's verdict on the whole card. */
async function study(id, at, face) {
  busyRead = true; const mine = epoch; let m, kept = false; call('hold', { id }).catch(() => {});
  try {
    const lead = Num.lead([...seen].map(([s, e]) => [s, e.sum]), tried); m = await look(id, at, mine, turn++, lead && seen.get(lead).sum > .6 ? spell(lead) : ''); if (mine !== epoch || open() || !live) return; looks++;
    if (m.named && !m.sure) { if (likeness.key !== m.list[0].key) { likeness = new Map(); likeness.key = m.list[0].key; } priceSoon(m.list[0].id).catch(() => {}); await compareArt(m, likeness, mine).catch(() => {}); if (mine !== epoch || open() || !live) return; }
    latest?.free(); latest = m; kept = true; if (m.slab && !(slab?.sure && !m.slab.sure)) slab = m.slab;
    const kin = m.named ? Match.family(m.list[0]) : [], only = kin.length > 1 && (m.sure || (lead && Num.cards(lead).includes(m.list[0])) || Match.twins(m.list[0]).every(c => kin.includes(c)));
    if (only) { const c = await settle(id, at, kin); if (mine !== epoch || open() || !live) return; if (c) { m.list = [c, ...m.list.filter(x => x !== c)]; m.sure = true; } else { m.sure = false; if (unsettled > 3 && asked !== kin[0].key) return askWhich(kin); } }
    if (m.japan) return hint('Japanese card. This app only has English cards so far');
    if (m.sure) {
      const c = m.list[0]; if ((m.maybe || slab) && !slab?.sure && ++slabLooks < 4) return hint(`${c.name}. Reading the grade…`); // a slab whose label isn't clear yet
      const g = slab ? { by: slab.by, score: slab.sure ? slab.score : '', cert: slab.cert } : null; if (same2(c, g)) { last.face = face; last.off = 0; return unread(); }
      m.photo().then(p => { if (p) keepShot(c.id, p); }); guesses = m.list; add(c, g, face); trace(null); return unread();
    }
    // Still the name of the card just added: most likely it is lying in the pile behind this one. Start again rather than get stuck on it.
    if (m.named && last?.any === m.list[0].key && (last.again = (last.again || 0) + 1) < 4) { hint('Reading…'); return unread(); }
    hint(m.named ? `${m.list[0].name}, which version?` : dim && looks > 1 && !$('torch').hidden && $('torch').getAttribute('aria-pressed') !== 'true' ? 'It’s dark. Tap the bolt for light' : looks < 3 ? 'Reading…' : 'Keep the bottom left corner clear and sharp');
    if (m.named && looks >= 5 && asked !== m.list[0].key && last?.any !== m.list[0].key) { asked = m.list[0].key; return $('match').click(); } // can't tell the printings apart: show them
    $('match').hidden = !(looks >= 3 && (m.likely || looks >= 9)); $('match').textContent = m.likely ? `Pick the ${m.list[0].name}` : 'Find it myself';
  } catch (e) { console.error('look', e); await wait(300); } finally { if (!kept) letGo(id); busyRead = false; }
}
const same2 = (c, g) => last && !last.away && (last.key === keyOf({ id: c.id, grade: g }) || (last.any === c.key && (!last.face || last.entry?.id === c.id))); // the card just added, still in view
(async () => {
  try { await ready; } catch { hint('The card list didn’t load. Check your connection, then reopen the app.'); return; }
  const text = getCrew(); if (!quick) try { await text; } catch { hint('Card reading didn’t start. Check your connection, then reopen the app.'); return; } text.catch(() => {});
  let hops = 0; for (;;) try { // whatever goes wrong with one frame, the next one starts clean
    if (!live || open() || document.hidden) { await wait(200); continue; }
    const r = square(); if (!r) { await wait(150); continue; }
    if (wide) { await tableTurn(r); continue; }
    const old = last && !last.away ? last : looks || glimpses ? sight : null, was = epoch, f = await snap(r, old?.face?.ref), { id, at, face, v } = f; if (was !== epoch || !live || open()) { letGo(id); continue; } dim = f.dark; trace(at);
    if (!face) { still = null; if (++missing > 1 && last) last.away = true; if (missing > 4) hops = 0; if (missing > 4) { asked = ''; if (looks || glimpses) unread(); hint(last && tray.length ? NEXT : IDLE); } await wait(60); continue; }
    missing = 0; const spot = at.at.flat(), moved = !still || spot.some((v, i) => Math.abs(v - still[i]) > .06); still = spot;
    // The card just added is still lying there: rest until it moves away or another one covers it. A card swapped halfway through starts afresh.
    if (old?.face) { if (v > .58) { old.off = 0; if (v > .7) old.face = face; if (old === last) { hint(NEXT); if (!last.probed && at.at[1][0] - at.at[0][0] < .5) { last.probed = true; if (await several(r)) continue; } if (last.label > 0 && !moved && !last.reading) { call('hold', { id }).catch(() => {}); checkLabel(id, at).finally(() => letGo(id)); } if (last.stamp > 0 && !moved && !last.marking) { call('hold', { id }).catch(() => {}); checkStamp(id, at).finally(() => letGo(id)); } await wait(110); continue; } } else if (++old.off < 2) { await wait(20); continue; } else if (old !== last) unread(); }
    if (!looks && !glimpses) { sight = { face, off: 0 }; hint('Reading…'); }
    if (quick) {
      const best = await glimpse(id, at), mine = epoch; if (!live || open()) continue;
      // Several cards? Counted apart from the glimpses: with more cards in view the outline hops from one to the next, and each hop starts those over.
      if (++hops > (at.at[1][0] - at.at[0][0] < .46 ? 1 : 4) && !proof?.card && mine === epoch) { hops = 0; if (await several(r)) continue; }
      if (best && (!proof || proof.done || proof.s !== best.s) && !(best.sum < tried.get(best.s) + .5) && !(proof?.card && proof.s === best.s)) {
        const p = proof = { s: best.s, sum: best.sum, done: false }; (call('hold', { id }).catch(() => {}), prove(best, face, mine, busyRead ? null : call('bar', { id, at: at.at }).catch(() => null), id, at).finally(() => { call('loose', { id }).catch(() => {}); })).then(x => { p.done = true; if (mine === epoch) { if (!x?.card) tried.set(p.s, p.sum - (unsettled ? .3 : 0)); if (proof === p) p.card = x?.card || null; } }).catch(() => { p.done = true; if (mine === epoch) tried.set(p.s, p.sum); });
        await Promise.race([wait(120), (async () => { while (!p.done && mine === epoch) await wait(15); })()]);
      }
      // Read clearly in two frames, and only one card has that number: no need to wait for the picture. It is checked right after, and the card taken back if it doesn't match.
      const only = mine === epoch && !proof?.card && best && best.n > 1 && best.sum > 1.5 && !Num.bare(best.s) && Num.cards(best.s).length === 1 ? Num.cards(best.s)[0] : null;
      if (only && last?.any !== only.key && !(refused.get(only.id) > performance.now() - 6000)) { land(only, null, face, id, at); recheck(last.entry, only, face).catch(() => {}); continue; }
      if (mine === epoch && proof?.card) { const c = proof.card; if (same2(c, null)) { last.face = face; last.off = 0; unread(); } else land(c, null, face, id, at); continue; }
      if (mine !== epoch) continue;
      if (best && unsettled > 5 && Match.family(Num.cards(best.s)[0]).length > 1) { const kin = Match.family(Num.cards(best.s)[0]); if (asked !== kin[0].key) { askWhich(kin); continue; } }
    }
    if (!busyRead && !moved && (!quick || glimpses > 4)) study(id, at, face);
    await wait(quick ? 16 : 60);
  } catch (e) { console.error('scan', e); unread(); await wait(300); }
})();
$('match').onclick = () => { if (wide) return $('shot').click(); const m = latest, g = slab && { by: slab.by, score: slab.sure ? slab.score : '', cert: slab.cert }; if (m?.likely) { m.photo().then(p => { if (p) for (const c of m.list.slice(0, 12)) keepShot(c.id, p); }); choose(m.list.filter(c => c.key === m.list[0].key), c => { asked = c.key; show(null); add(c, g, null); }); } else find(); };
// The outline follows the card while it is being read.
let goal = null, now = null;
let maybe = null; // a jump has to show up twice before the outline follows it
function trace(at) { const to = at && at.score >= 1.45 ? at.at.flat().map(v => v * 100) : null, far = (a, b) => a.some((v, i) => Math.abs(v - b[i]) > 5); if (to && goal && far(to, goal) && !(maybe && !far(to, maybe))) { maybe = to; return; } maybe = null; goal = to; $('guide').classList.toggle('on', !!goal); if (!goal) now = null; else if (!now) { now = [...goal]; glide(); } }
function glide() { if (!now || !goal) return; let far = 0; now = now.map((v, i) => { const d = goal[i] - v; far = Math.max(far, Math.abs(d)); return v + d * .22; }); $('trace').setAttribute('points', now.map(v => v.toFixed(2)).join(' ')); requestAnimationFrame(glide); }

/* A photo from the library goes through the same steps. */
async function readPhoto(img) {
  const group = async close => { const n = await readGroup(img, close).catch(() => 0); if ($('find').hidden) return true; if (n) { show(null); toast(null, `${cards(n)} priced`, 'OK', () => {}); } return n; };
  chosen = null; show('find'); findView('Reading your photo…', ''); const key = 'photo' + ++frameNo; let m = null, W = img.naturalWidth, H = img.naturalHeight, tries = 0;
  try {
    await ready; if (await group()) return;
    for (const part of [1, .62]) {
      const side = Math.max(W, H) * part, n = Math.min(2400, Math.round(side)), c = canvas(n, n), x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#777'; x.fillRect(0, 0, n, n); const k = n / side; x.drawImage(img, (n - W * k) / 2, (n - H * k) / 2, W * k, H * k);
      const id = ++frameNo, f = await call('see', eye ? { id, n, any: true, pixels: x.getImageData(0, 0, n, n).data } : { id, n, any: true, pic: c }), at = f.at; if (!f.face) continue; await call('hold', { id });
      const near = quick ? (await call('glimpse', { id, tries: VIEWS.map((v, j) => [j, at.at, v]) }).catch(() => [])).flatMap(x => x[1]) : [], lead = spell(Num.lead(near) || '');
      const same = new Map(); for (let i = 0; i < 5; i++) { const now = Object.assign(await look(id, at, key, i, lead), { id, at }); tries++; if (now.named && !now.sure) await compareArt(now, same, key, true).catch(() => {}); if (now.named || !m?.named) m = now; if (now.sure) break; }
      if (m?.named) break; call('forget', { key }); letGo(id);
    }
  } catch { return findView('Couldn’t read that photo', 'Search for the card instead.'); }
  if ($('find').hidden) return; const g = m?.slab ? { by: m.slab.by, score: m.slab.sure ? m.slab.score : '', cert: m.slab.cert } : null;
  const kin = m?.named ? Match.family(m.list[0]) : []; if (kin.length > 1) { const c = await settle(m.id, m.at, kin); if (c) { m.list = [c, ...m.list.filter(x => x !== c)]; m.sure = true; } else { m.sure = false; m.list = [...kin, ...m.list.filter(x => !kin.includes(x))]; } }
  if (m?.sure) { guesses = m.list; m.photo().then(p => { if (p) keepShot(m.list[0].id, p); m.free(); }); return pick(m.list[0], g); }
  if (m?.named) { m.photo().then(p => { if (p) for (const c of m.list) keepShot(c.id, p); m.free(); }); return choose(m.list.filter(c => c.key === m.list[0].key), c => pick(c, g)); }
  if (await group(true)) return;
  findView('Couldn’t read that card', 'Try a photo with the whole card showing and less glare, or search for it.');
}

/* ---------- prices ---------- */
const TITLES = { normal: 'Normal', holofoil: 'Holo', 'reverse-holofoil': 'Reverse holo', '1st-edition-holofoil': '1st Edition holo', '1st-edition-normal': '1st Edition', '1st-edition': '1st Edition', 'unlimited-holofoil': 'Unlimited holo', unlimited: 'Unlimited' };
const FOILS = { pokeball: 'Poké Ball foil', masterball: 'Master Ball foil', cosmos: 'Cosmos holo', 'cracked-ice': 'Cracked ice holo' };
const good = n => typeof n === 'number' && n > 0 ? n : null, cap = s => s.charAt(0).toUpperCase() + s.slice(1).replace(/-/g, ' ');
function kindsOf(d) {
  const out = [], seen = new Set();
  const stampName = s => s === 'set-logo' ? `${d.set?.name || 'Set logo'} stamp` : s === 'player-rewards-program' ? 'Play! Pokémon stamp' : cap(s), add = (p, extra) => {
    const tp = p?.tcgplayer; if (tp) for (const [k, v] of Object.entries(tp)) {
      if (!v || typeof v !== 'object') continue; const market = good(v.marketPrice) || good(v.midPrice), key = (v.productId || '') + k; if (!market || seen.has(key)) continue; seen.add(key);
      const base = TITLES[k] || cap(k); let label = extra ? (extra.foil ? extra.foil + (extra.more ? ', ' + extra.more : '') : base + ', ' + extra.more) : base; if (out.some(o => o.label === label)) label += extra?.foil ? `, ${base.toLowerCase()}` : ' (other version)';
      out.push({ label, pid: v.productId || null, value: market, low: good(v.lowPrice), mid: good(v.marketPrice) ? good(v.midPrice) : null, unit: 'USD', at: tp.updated, from: 'TCGplayer', exact: !!good(v.marketPrice), ...(extra?.stamp?.length && { stamp: extra.stamp }) });
    }
  };
  add(d.pricing); for (const v of d.variants_detailed || []) { const stamp = [v.stamp].flat().filter(x => typeof x === 'string'), more = stamp.map(stampName).join(', '), foil = typeof v.foil === 'string' ? FOILS[v.foil] || cap(v.foil) + ' foil' : ''; add(v.pricing, more || foil ? { more, foil, stamp: stamp.filter(x => x !== '1st-edition') } : null); }
  const cm = d.pricing?.cardmarket; if (!out.length && cm) for (const [s, l] of [['', 'Normal'], ['-holo', 'Holo']]) { const v = good(cm['trend' + s]) || good(cm['avg' + s]); if (v) out.push({ label: l, value: v, low: good(cm['low' + s]), mid: null, unit: 'EUR', at: cm.updated, from: 'Cardmarket (Europe)', exact: true }); }
  return out;
}
async function priceOf(id) { const d = await get(`${API}/cards/${encodeURIComponent(id)}`); return { kinds: kindsOf(d), image: d.image, rarity: d.rarity, type: d.types?.[0] || null, cm: d.pricing?.cardmarket || null }; }
const heard = new Map(); // prices asked for in the last ten minutes, so the same card is never fetched twice
function priceSoon(id, again) { const h = heard.get(id); if (h && !again && Date.now() - h.at < 6e5) return h.p; const p = priceOf(id); heard.set(id, { at: Date.now(), p }); p.catch(() => heard.delete(id)); return p; }
/* The price in use: one typed in by hand, the graded price, or the market price of the chosen finish. */
function kindNow(c) { const k = c.kinds?.[c.kind]; if (c.own) return { label: c.grade ? Grade.name(c.grade) : k?.label || 'Normal', value: c.own.value, unit: c.own.unit, from: 'Your price', exact: true, own: true }; return c.grade ? (c.gp?.for === Grade.name(c.grade) && c.gp.pid === (k?.pid ?? null) ? c.gp : null) : worn(c, k); }
const keyOf = c => c.id + '|' + Grade.name(c.grade) + (c.mark ? '|stamp' : ''); // mark: a stamped copy, kept apart from a plain one
async function getRates() { if (rates && Date.now() - rates.got < 432e5) return; try { const r = await get('https://api.frankfurter.dev/v1/latest?base=USD&symbols=CAD,EUR'); if (r.rates?.CAD > 0 && r.rates?.EUR > 0) { rates = { cad: r.rates.CAD, eur: r.rates.EUR, day: r.date, got: Date.now() }; mem.set('rates', rates); if (!$('result').hidden) draw(); if (!$('list').hidden) rows(); if (!$('check').hidden) drawCheck(); if (!$('trade').hidden) drawTrade(); drawTray(); } } catch {} }
function conv(v, unit) { // [amount, currency shown]
  if (!rates) return [v, unit]; const usd = unit === 'EUR' ? v / rates.eur : unit === 'CAD' ? v / rates.cad : v; return cur === 'CAD' ? [usd * rates.cad, 'CAD'] : [usd, 'USD'];
}
const money = (v, unit) => { const [a, c] = conv(v, unit); return a.toLocaleString('en-CA', { style: 'currency', currency: c, currencyDisplay: 'narrowSymbol' }); };

/* ---------- the card's own colour ---------- */
// The number as printed: 017/086 on newer cards, 4/102 on older ones.
const fullNo = c => Match.get(c.id)?.as || c.num + (c.total && /^\d/.test(c.num) ? '/' + String(c.total).padStart(/^0/.test(c.num) || c.num.length === 3 ? 3 : 0, '0') : '');

/* ---------- result ---------- */
let from = null; // where the card was opened from: 'tray', 'trade', 'list', or null for a search or photo
function openCard(c, where) { from = where; card = c; $('art').removeAttribute('src'); delete $('art').dataset.u; const m = Match.get(c.id); if (c.image) face(c, c.image); else if (m && art(m)) face(c, art(m).replace('/low.webp', '')); show('result'); price(); }
function pick(c, grade) { const s = !grade && saved.find(x => x.id === c.id && !x.grade), n = s ? { ...s } : { uid: uid(), id: c.id, name: c.name, set: c.set, num: c.num, total: c.total, kind: 0, qty: 1, ...(grade ? { grade } : {}) }; openCard(n, null); }
/* Fetches prices into a card and shows them wherever that card is on screen. */
async function priceInto(c, again) {
  const p = await priceSoon(c.id, again), was = c.kinds?.[c.kind]?.label; if (!p.kinds.length && c.kinds?.length) { c.got = Date.now(); return ''; } Object.assign(c, p); c.kind = Math.max(0, p.kinds.findIndex(k => k.label === was || (/Set-logo/.test(was) && k.label.endsWith(' stamp') && k.stamp?.length === 1 && k.stamp[0] === 'set-logo'))); c.got = Date.now(); let msg = '';
  if (c.grade?.score) msg = await gradedInto(c, again); keep(c); return msg;
}
async function price(again) {
  const c = card; getRates(); draw('', true);
  try { const m = await priceInto(c, again === true || again instanceof Event); if (card === c) draw(m || (c.grade || c.kinds.length || c.own ? '' : 'Neither marketplace lists a price for this card yet. Check eBay sold listings below.')); }
  catch (e) { if (card === c) draw(e?.status === 404 ? 'The price feed doesn’t have this card yet.' : kindNow(c) ? 'Couldn’t refresh. This is the last price you saw.' : 'Couldn’t reach the price feed. Check your connection and tap Refresh.'); }
}
// Card picture: the clean one, or your own scan when there is none.
function face(c, u) { const i = $('art'); if (i.dataset.u === u) return; i.dataset.u = u; i.hidden = false; i.onerror = () => { i.onerror = null; const p = shots.get(c.id); if (p) i.src = p.toDataURL('image/jpeg', .85); else i.hidden = true; }; i.src = u + '/high.webp'; }
const when = d => new Date(d).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const ebaySold = c => 'https://www.ebay.ca/sch/i.html?LH_Sold=1&LH_Complete=1&_nkw=' + encodeURIComponent(`${c.name} ${fullNo(c)} ${c.grade ? Grade.name(c.grade) : c.set}`);
function draw(msg = '', wait = false) {
  const c = card, k = kindNow(c), inTray = tray.includes(c), mineToo = saved.includes(c) || saved.some(x => x.uid === c.uid);
  $('name').textContent = c.name; $('meta').textContent = [c.set, fullNo(c), c.rarity].filter(Boolean).join(' · '); $('slab').hidden = !c.grade; $('slab').textContent = c.grade ? c.grade.score ? Grade.name(c.grade) : c.grade.by + ' grade?' : '';
  if (c.image) face(c, c.image);
  $('kinds').replaceChildren(...((c.kinds?.length || 0) > 1 ? c.kinds.map((x, i) => { const b = el('button', x.label); if (!c.grade) b.append(el('span', money(x.value, x.unit))); b.setAttribute('aria-pressed', i === c.kind); b.onclick = () => { c.kind = i; if (x.stamp) c.mark = 1; else delete c.mark; if (!c.grade) c.own = null; keep(c); draw(); if (c.grade?.score) price(); }; return b; }) : []));
  $('which').hidden = !((c.kinds?.length || 0) > 1);
  $('price').hidden = !k && wait; $('price').textContent = k ? money(k.value, k.unit) : 'No price yet'; $('price').className = !k ? 'nil' : $('price').textContent.length > 7 ? 'long' : ''; $('cur').hidden = !k;
  const u = c.grade && !c.own ? c.kinds?.[c.kind] : null, stuck = !!c.grade && !k && !wait; $('raw').hidden = !u; $('raw').textContent = u ? `Ungraded ${money(u.value, u.unit)} ${conv(1, u.unit)[1]}` : '';
  $('why').hidden = !stuck; if (stuck) { $('whyText').textContent = !c.grade.score ? 'Pick the grade below to look up its price.' : !canAsk() ? `${Grade.name(c.grade)} prices are off until you add a free key. It takes about a minute, once.` : msg; $('whyDo').hidden = !c.grade.score || (canAsk() && !/key/.test(msg)); $('whyDo').textContent = canAsk() ? 'Check my key' : 'Turn on graded prices'; $('whyEbay').href = ebaySold(c); msg = ''; }
  $('basis').textContent = k?.own ? 'The price you typed in.' : k?.detail ? k.detail : k ? [c.kinds.length === 1 ? k.label : '', k.cond ? `${condPct[k.cond]}% of the ${money(k.nm, k.unit)} near mint price from ${k.from}` : k.from + (k.exact ? ' market price' : ' middle listing'), k.low && 'lowest listing ' + money(k.low, k.unit)].filter(Boolean).join(' · ') : '';
  $('note').textContent = [k?.at && 'Price updated ' + when(k.at) + '.', k && !rates && cur === 'CAD' ? 'No exchange rate yet, so this isn’t in CAD.' : '', msg].filter(Boolean).join(' ');
  $('wait').hidden = !wait; $('compare').disabled = $('list1').disabled = wait; $('credit').hidden = k?.from !== 'PokeInvest'; drawGrade(); drawCond(); drawHist(); drawDeal(); $('refresh').disabled = wait; $('save').hidden = inTray; $('drop').hidden = !inTray; $('save').setAttribute('aria-pressed', mineToo); $('save').lastElementChild.textContent = mineToo ? 'Saved' : 'Save'; $('qtyRow').hidden = !(inTray || mineToo); $('qty').textContent = c.qty || 1;
  $('cur').firstElementChild.textContent = (k?.own ? 'Price in ' : (k?.cond ? k.cond + ' price in ' : 'Market price in ')) + (k ? conv(1, k.unit)[1] : cur); $('cur').setAttribute('aria-label', `Market price in ${cur}. Switch to ${cur === 'CAD' ? 'USD' : 'CAD'}`); $('next').textContent = from === 'list' ? 'Back to My cards' : from === 'trade' ? 'Back to trade value' : 'Back to scanning'; $('toTray').hidden = inTray || from === 'list'; $('next').className = $('toTray').hidden ? 'main wide' : 'alt wide';
  const a = (t, u) => { const e = el('a', t); e.href = u; e.target = '_blank'; e.rel = 'noopener'; return e; };
  $('links').replaceChildren(a('eBay sold', ebaySold(c)), a('TCGplayer', 'https://www.tcgplayer.com/search/pokemon/product?q=' + encodeURIComponent(c.name + ' ' + c.set)));
}
/* Saves any change to a card, whether it is in the tray, in My cards, or neither. */
const keep = c => { if (tray.includes(c) || Object.values(pools).some(p => p.includes(c))) { saveTray(); drawTray(); if (!$('trade').hidden) drawTrade(); } const i = saved.findIndex(x => x.uid === c.uid); if (i >= 0) { saved[i] = c; mem.set('cards', saved); } };
$('next').onclick = () => { if (from === 'list') { rows(); show('list'); } else if (from === 'trade') { drawTrade(); show('trade'); } else show(null); }; $('refresh').onclick = price;
$('toTray').onclick = () => { const c = card; show(null); add(c, c.grade, null, saved.some(x => x.uid === c.uid) ? { ...c, qty: 1, deal: undefined } : c); };
$('drop').onclick = () => { const c = card; next(); drop(c); }; const next = () => $('next').onclick();
let swap = null; // the card being corrected with "Wrong card?"
$('fix').onclick = () => { const was = card, back = from, c = Match.get(card.id), near = guesses.filter(g => g.id !== card.id), more = c ? Match.twins(c).filter(x => !near.includes(x)) : []; const p = shots.get(card.id), l = [...near.filter(g => c && g.key === c.key), ...more, ...near.filter(g => !c || g.key !== c.key)].slice(0, 30); choose(l, x => { if (p) keepShot(x.id, p); Object.assign(was, { id: x.id, name: x.name, set: x.set, num: x.num, total: x.total, kind: 0, kinds: null, image: null, rarity: '', own: null, gp: null, got: 0 }); keep(was); openCard(was, back); }); };
$('cur').onclick = () => { cur = cur === 'CAD' ? 'USD' : 'CAD'; mem.set('cur', cur); getRates(); draw(); };
$('save').onclick = () => { const i = saved.findIndex(x => x.uid === card.uid); if (i >= 0) saved.splice(i, 1); else { card.qty ??= 1; card.at = Date.now(); saved.unshift(card); } const ok = mem.set('cards', saved); draw(ok ? '' : 'This phone wouldn’t save it. Storage may be full or private browsing is on.'); };
const step = (c, d) => { c.qty = Math.max(1, Math.min(999, (c.qty || 1) + d)); keep(c); };
$('less').onclick = () => { step(card, -1); draw(); }; $('more').onclick = () => { step(card, 1); draw(); };

/* ---------- find ---------- */
function findView(t, m) { $('findTitle').textContent = t; $('findMsg').textContent = m; $('q').value = ''; $('hits').replaceChildren(); }
let chosen = null; // what tapping a card in the list does; opens it unless told otherwise
function choose(l, then) { guesses = l; show('find'); chosen = then || null; findView(l.length ? `Which ${l.every(c => c.key === l[0].key) ? l[0].name : 'one'} is it?` : 'Couldn’t read that card', l.length ? 'Match the picture and the number at the bottom.' : 'Search for it by name.'); hits(l); }
const art = c => c.series ? `https://assets.tcgdex.net/en/${c.series}/${c.sid}/${c.num}/low.webp` : '';
function hits(l) { $('hits').replaceChildren(...l.slice(0, 30).map(c => { const b = el('button'), i = el('img'); i.className = 'cardpic'; i.alt = ''; i.loading = 'lazy'; i.onerror = () => { i.onerror = null; get(`${API}/cards/${encodeURIComponent(c.id)}`).then(d => { if (d.image) i.src = d.image + '/low.webp'; else blank(); }).catch(blank); }, blank = () => { const t = el('i', c.num); t.className = 'cardpic nopic'; i.replaceWith(t); }; i.onload = () => { i.onerror = null; }; if (art(c)) i.src = art(c); else i.onerror(); b.append(i, c.name, el('span', `${c.set} ${c.num}`)); b.onclick = () => (chosen || pick)(c); return b; })); }
let typing; $('q').oninput = () => { clearTimeout(typing); typing = setTimeout(async () => { try { await ready; } catch { return; } const v = $('q').value; if (!v.trim()) return hits(guesses); const l = Match.search(v); hits(l); $('findMsg').textContent = l.length ? '' : 'No card matches that. Check the spelling, or use only the name.'; }, 250); };

/* ---------- my cards ---------- */
const pic = c => { const i = el('img'); i.className = 'cardpic'; i.alt = ''; i.loading = 'lazy'; const m = Match.get(c.id), u = c.image ? c.image + '/low.webp' : m ? art(m) : '', mine = () => { i.onerror = null; const p = shots.get(c.id); if (p?.width) i.src = p.toDataURL('image/jpeg', .8); }; i.onerror = mine; if (u) i.src = u; else mine(); return i; };
function rows(msg) {
  const own = saved.map(c => dealOf(c)).filter(d => d.paid != null && d.net != null), paidAll = own.reduce((s, d) => s + d.paid * d.qty, 0), up = own.reduce((s, d) => s + d.net * d.qty, 0), all = saved.reduce((s, c) => s + (c.qty || 1), 0);
  const val = kindNow, sum = saved.reduce((s, c) => { const k = val(c); return k ? s + conv(k.value, k.unit)[0] * (c.qty || 1) : s; }, 0), code = conv(1, 'USD')[1];
  $('total').hidden = !saved.length; $('total').textContent = sum.toLocaleString('en-CA', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' });
  $('count').textContent = msg || (saved.length ? `${code} total for ${all} ${all === 1 ? 'card' : 'cards'}, at the last price checked.${own.length ? ` You paid ${plainMoney(paidAll)} for ${own.reduce((s, d) => s + d.qty, 0)} of them, ${up < 0 ? 'down' : 'up'} ${plainMoney(Math.abs(up))}.` : ''} Kept on this phone only.` : '');
  $('rows').replaceChildren(...saved.map(c => { const li = el('li'), b = el('button'), k = val(c); b.append(pic(c), el('strong', k ? money(k.value, k.unit) : 'No price'), c.name, el('span', [c.set, c.num].filter(Boolean).join(' '))); const tag = [c.grade ? Grade.name(c.grade) : k?.label === 'Normal' ? '' : c.kinds?.[c.kind]?.label, condTag(c), c.qty > 1 && '× ' + c.qty].filter(Boolean).join(' '); if (tag) b.append(el('span', tag));
    b.onclick = () => { guesses = []; openCard(c, 'list'); }; li.append(b); return li; }));
  const top = saved.filter(val).sort((a, b) => conv(val(b).value, val(b).unit)[0] - conv(val(a).value, val(a).unit)[0]).slice(0, 3); $('fan').replaceChildren(...top.reverse().map(pic));
  $('none').hidden = !!saved.length; $('rows').hidden = $('wipe').hidden = $('all').hidden = $('csv').hidden = !saved.length;
}
$('all').onclick = async () => { $('all').disabled = true; getRates(); let n = 0, bad = 0; for (const c of [...saved]) { rows(`Checking ${++n} of ${saved.length}…`); try { await priceInto(c, true); } catch { bad++; } } $('all').disabled = false; rows(bad ? `${bad} couldn’t be refreshed. Those show the last price.` : ''); };
$('csv').onclick = async () => {
  const safe = s => '"' + String(s ?? '').replace(/^[=+\-@]/, "'$&").replace(/"/g, '""') + '"', t = [['Name', 'Set', 'Number', 'Finish', 'Grade', 'Condition', 'Quantity', 'Price each', 'Paid each', 'Currency', 'Price updated'].map(safe)].concat(saved.map(c => { const k = kindNow(c), v = k && conv(k.value, k.unit), d = dealOf(c); return [c.name, c.set, c.num, c.kinds?.[c.kind]?.label, Grade.name(c.grade), c.grade ? '' : condName(condOf(c)), c.qty || 1, v?.[0].toFixed(2), d.paid?.toFixed(2), v?.[1], k?.at].map(safe); })).map(r => r.join(',')).join('\r\n');
  const f = new File(['\ufeff' + t], 'my-cards.csv', { type: 'text/csv' });
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch {} return; }
  const a = el('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};

/* ---------- buttons and start ---------- */
const plainMoney = n => n.toLocaleString('en-CA', { style: 'currency', currency: conv(1, 'USD')[1], currencyDisplay: 'narrowSymbol' });
function find() { guesses = []; chosen = null; show('find'); findView('Find a card', 'Type the name, and the number if you have it.'); $('q').focus(); }
$('open').onclick = startCam;
$('torch').onclick = async () => { const on = $('torch').getAttribute('aria-pressed') !== 'true'; try { await stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: on }] }); $('torch').setAttribute('aria-pressed', on); } catch { $('torch').hidden = true; } };
document.querySelectorAll('.pick').forEach(b => b.onclick = () => $('file').click());
document.querySelectorAll('.toFind').forEach(b => b.onclick = find);
document.querySelectorAll('.toList').forEach(b => b.onclick = () => { getRates(); calm(); rows(); show('list'); });
document.querySelectorAll('.back').forEach(b => b.onclick = () => show(null));
$('shot').onchange = $('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; const u = URL.createObjectURL(f), i = new Image(); i.onload = () => readPhoto(i).finally(() => URL.revokeObjectURL(u)); i.onerror = () => { URL.revokeObjectURL(u); show('find'); findView('Couldn’t open that photo', 'Try another photo, or search for the card.'); }; i.src = u; };
base(); hint(IDLE); startCam(); getRates(); addEventListener('load', () => { drawTray(); catchUp(); }); addEventListener('online', () => catchUp());
navigator.storage?.persist?.().catch(() => {});
/* Picks up a new version by itself: looked for whenever the app comes back to the front. Cards, trays and deals are saved, so nothing is lost. */
const VERSION = 'scanner-26';
document.addEventListener('visibilitychange', async () => { if (document.hidden || open()) return; try { const v = (await (await fetch('sw.js', { cache: 'no-store' })).text()).match(/const V = '([^']+)'/)?.[1]; if (v && v !== VERSION && !open() && sessionStorage.getItem('updated') !== v) { sessionStorage.setItem('updated', v); saveTray(); location.reload(); } } catch {} });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
