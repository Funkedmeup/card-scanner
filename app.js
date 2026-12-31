const API = 'https://api.tcgdex.net/v2/en';
const $ = i => document.getElementById(i), el = (t, txt) => { const e = document.createElement(t); if (txt != null) e.textContent = txt; return e; };
const mem = { get(k, d) { try { return JSON.parse(localStorage.getItem('pcs-' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('pcs-' + k, JSON.stringify(v)); return true; } catch { return false; } } };
let stream = null, live = false, starting = false, failed = false, cur = mem.get('cur', 'CAD'), rates = mem.get('rates', null);
const shots = new Map(); // photos from this session, by card id
const amount = v => { const t = String(v).replace(/[$\s]/g, ''); return t === '' ? null : /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? +t.replace(/,/g, '') : +t.replace(/,(\d{1,2})$/, '.$1'); };
let card = null, saved = mem.get('cards', []), guesses = [];

/* ---------- card index ---------- */
const ready = (async () => {
  const [r, t] = await Promise.all([fetch('cards.json'), fetch('text.json')]); if (!r.ok || !t.ok) throw new Error('index'); Match.load(await r.json(), await t.json());
  Match.load(mem.get('extra', [])); newSets().catch(() => {});
})();
ready.catch(() => hint('The card list didn’t load. Check your connection and reopen the app.'));
async function newSets() { // once a week, add sets released after this app was built
  if (Date.now() - mem.get('extraAt', 0) < 6048e5) return;
  const have = Match.sets(), skip = new Set(mem.get('skip', [])), extra = mem.get('extra', []), all = await get(API + '/sets');
  for (const s of all.filter(s => !have.has(s.id) && !skip.has(s.id)).slice(-25)) {
    const d = await get(`${API}/sets/${encodeURIComponent(s.id)}`);
    if (d.serie?.id === 'tcgp') { skip.add(s.id); continue; } // app-only cards, never printed
    if (!d.cards?.length) continue;
    const row = [d.id, d.name, d.cardCount?.official || 0, +(d.releaseDate || '').slice(0, 4) || 0, d.abbreviation?.official || d.tcgOnline || '', d.cards.map(c => [String(c.localId), c.name]), d.serie?.id || ''];
    extra.push(row); Match.load([row]);
  }
  mem.set('skip', [...skip]); mem.set('extra', extra); mem.set('extraAt', Date.now());
}
async function get(u) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 15000);
  try { const r = await fetch(u, { cache: 'no-cache', signal: c.signal }); if (!r.ok) throw Object.assign(new Error('http'), { status: r.status }); return await r.json(); } finally { clearTimeout(t); }
}

/* ---------- views ---------- */
const sheets = ['result', 'sell', 'check', 'find', 'list'], open = () => sheets.some(s => !$(s).hidden);
function show(id) { for (const s of sheets) { $(s).hidden = s !== id; $(s).style.transform = ''; } $('veil').hidden = !id; if (id) $(id).scrollTop = 0; else { document.activeElement?.blur?.(); fresh(); } }
const hint = t => { if ($('hint').textContent !== t) $('hint').textContent = t; };
const IDLE = 'Lay a card in the square';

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
const little = canvas(Find.N, Find.N), lx = little.getContext('2d', { willReadFrequently: true });
const outline = (src, x, y, w, h) => { lx.drawImage(src, x, y, w, h, 0, 0, Find.N, Find.N); return Find.corners(lx.getImageData(0, 0, Find.N, Find.N).data); };
const picture = p => { const c = canvas(p.width, p.height); c.getContext('2d').putImageData(new ImageData(p.data, p.width, p.height), 0, 0); return c; };
/* One look at a card: shot is a square canvas, at its outline. Adds what it reads to the tracker. */
async function look(shot, at, track, turn) {
  const team = await getCrew(), n = shot.width, src = shot.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, n, n), px = a => a.map(p => [p[0] * n, p[1] * n]), q = px(turn % 2 && at.other ? at.other : at.at);
  const words = team[0].recognize(picture(Find.words(src, q, turn))), foot = team[1].recognize(picture(Find.foot(src, q, track.result().side, turn % 2 && !at.other)));
  const [a, b] = await Promise.all([words, foot]), list = a.data.words.filter(w => w.confidence > 20).map(w => [w.text, w.confidence]);
  const alone = Match.tracker().add(list, b.data.text), so = track.result(); if (alone.named && so.named && alone.list[0].key !== so.list[0].key) track.clear(); // a different card has been put down
  return Object.assign(track.add(list, b.data.text), { scan: () => { const s = canvas(400, 400), x = s.getContext('2d'), o = new Uint8ClampedArray(Find.SW * Find.SH * 4); x.imageSmoothingQuality = 'high'; x.drawImage(shot, 0, 0, 400, 400); return Find.flatten(x.getImageData(0, 0, 400, 400), Find.part(q.map(p => [p[0] / n * 400, p[1] / n * 400]), -.12, -.12, 1.12, 1.12), Find.SW, Find.SH, o); }, photo: () => { const w = 900, h = 1257, d = new Uint8ClampedArray(w * h * 4); Find.flatten(src, Find.part(q, -.02, -.02, 1.02, 1.02), w, h, d); return picture({ data: d, width: w, height: h }); } });
}

/* Same card, several printings: compare the scan with each printing's picture. Skipped if the picture site won't allow it. */
const clean = new Map(); let artOpen = true;
async function cleanArt(c) {
  if (clean.has(c.id)) return clean.get(c.id); const u = art(c); if (!u || !artOpen) return null; let r;
  try { r = await fetch(u, { mode: 'cors', cache: 'no-cache', signal: AbortSignal.timeout?.(6000) }); } catch (e) { if (e.name !== 'TimeoutError' && ![...clean.values()].some(Boolean)) artOpen = false; return null; }
  let out = null; if (r.ok) try { const b = await createImageBitmap(await r.blob()), m = canvas(Find.RW * 4, Find.RH * 4), s = canvas(Find.RW, Find.RH), x = s.getContext('2d'); m.getContext('2d').drawImage(b, 0, 0, m.width, m.height); x.imageSmoothingQuality = 'high'; x.drawImage(m, 0, 0, s.width, s.height); out = x.getImageData(0, 0, s.width, s.height).data; } catch {}
  clean.set(c.id, out); return out;
}
async function compareArt(m, seen) { // returns {id: likeness}; keeps each printing's best score so far
  const key = m.list[0].key, kin = m.list.filter(c => c.key === key).slice(0, 18); if (kin.length < 2 || !artOpen) return null;
  const refs = await Promise.all(kin.map(cleanArt)); if (!refs.some(Boolean)) return null; const scan = m.scan();
  kin.forEach((c, i) => { if (refs[i]) seen.set(c.id, Math.max(seen.get(c.id) ?? -1, Find.alike(refs[i], scan))); }); return seen;
}

/* Hands-free: keep looking, add up what each look reads, and show the card once it is certain. */
const track = Match.tracker(); let shown = null, turn = 0, missing = 0, looks = 0, latest = null, epoch = 0, likeness = new Map(), asked = '';
function fresh() { track.clear(); epoch++; turn = looks = missing = 0; latest = null; likeness = new Map(); $('match').hidden = true; hint(IDLE); }
function gloom() { const d = lx.getImageData(60, 60, 120, 120).data; let s = 0; for (let i = 0; i < d.length; i += 16) s += Math.max(d[i], d[i + 1], d[i + 2]); return s / (d.length / 16) < 88; } // is the middle of the last look dim?
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  try { await ready; await getCrew(); } catch { hint('Card reading didn’t start. Check your connection, then reopen the app.'); return; }
  for (;;) {
    if (!live || open() || document.hidden) { await wait(200); continue; }
    const r = square(); if (!r) { await wait(150); continue; } const dark = gloom();
    const side = Math.min(1700, r[2]), shot = canvas(side, side); shot.getContext('2d', { willReadFrequently: true }).drawImage($('video'), ...r, 0, 0, side, side);
    const at = outline(shot, 0, 0, side, side); trace(at);
    if (!at || at.score < 1.45) { if (++missing > 6) { if (looks || shown || asked) { shown = null; asked = ''; fresh(); } hint(IDLE); } await wait(110); continue; }
    missing = 0; const mine = epoch; let m;
    try { m = await look(shot, at, track, turn++); } catch { await wait(400); continue; }
    if (mine !== epoch || open() || !live) continue; looks++;
    if (m.named && !m.sure) { if (likeness.key !== m.list[0].key) { likeness = new Map(); likeness.key = m.list[0].key; } const s = await compareArt(m, likeness).catch(() => null); if (mine !== epoch || open() || !live) continue; if (s) Object.assign(m, track.see(s)); }
    latest = m;
    if (m.sure) {
      const c = m.list[0]; if (shown === c.id) { hint(`${c.name} is done. Show another card`); track.clear(); looks = 0; continue; }
      shown = c.id; guesses = m.list; shots.set(c.id, m.photo()); navigator.vibrate?.(40); trace(null); pick(c); continue;
    }
    if (m.named && m.list[0].id === shown) { hint(`${m.list[0].name} is done. Show another card`); $('match').hidden = true; continue; }
    hint(m.named ? `${m.list[0].name}. Checking which printing…` : dark && looks > 1 && !$('torch').hidden && $('torch').getAttribute('aria-pressed') !== 'true' ? 'It’s dark. Tap the bolt for light' : looks < 3 ? 'Reading…' : looks < 7 ? 'Tilt it a little to move the glare' : 'Move back a bit until the print is sharp');
    if (m.named && looks >= 8 && asked !== m.list[0].key) { asked = m.list[0].key; $('match').click(); continue; } // can't tell the printings apart: show them
    $('match').hidden = !(looks >= 5 && (m.named || looks >= 9)); $('match').textContent = m.named ? `Pick the ${m.list[0].name}` : 'Find it myself';
  }
})();
$('match').onclick = () => { const m = latest; if (m?.named) { for (const c of m.list.slice(0, 12)) shots.set(c.id, m.photo()); shown = null; choose(m.list.filter(c => c.key === m.list[0].key)); } else find(); };
// The outline follows the card while it is being read.
let goal = null, now = null;
function trace(at) { goal = at && at.score >= 1.45 ? at.at.flat().map(v => v * 100) : null; $('guide').classList.toggle('on', !!goal); if (!goal) now = null; else if (!now) { now = [...goal]; glide(); } }
function glide() { if (!now || !goal) return; let far = 0; now = now.map((v, i) => { const d = goal[i] - v; far = Math.max(far, Math.abs(d)); return v + d * .22; }); $('trace').setAttribute('points', now.map(v => v.toFixed(2)).join(' ')); requestAnimationFrame(glide); }
setInterval(() => { if (!live || open() || document.hidden) return; const r = square(); if (r) trace(outline($('video'), ...r)); }, 260);

/* A photo from the library goes through the same steps. */
async function readPhoto(img) {
  show('find'); findView('Reading your photo…', ''); const t = Match.tracker(); let m = null, W = img.naturalWidth, H = img.naturalHeight, tries = 0;
  try {
    await ready;
    for (const part of [1, .62]) {
      const side = Math.max(W, H) * part, n = Math.min(2400, Math.round(side)), c = canvas(n, n), x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#777'; x.fillRect(0, 0, n, n); const k = n / side; x.drawImage(img, (n - W * k) / 2, (n - H * k) / 2, W * k, H * k);
      const at = outline(c, 0, 0, n, n); if (!at) continue;
      const same = new Map(); for (let i = 0; i < 5; i++) { const now = await look(c, at, t, i); tries++; if (now.named && !now.sure) { const s = await compareArt(now, same).catch(() => null); if (s) Object.assign(now, t.see(s)); } if (now.named || !m?.named) m = now; if (now.sure) break; }
      if (m?.named) break; t.clear();
    }
  } catch { return findView('Couldn’t read that photo', 'Search for the card instead.'); }
  if ($('find').hidden) return; if (m?.sure) { guesses = m.list; shots.set(m.list[0].id, m.photo()); return pick(m.list[0]); }
  if (m?.named) { for (const c of m.list) shots.set(c.id, m.photo()); return choose(m.list.filter(c => c.key === m.list[0].key)); }
  findView('Couldn’t read that card', 'Try a photo with the whole card showing and less glare, or search for it.');
}

/* ---------- prices ---------- */
const TITLES = { normal: 'Normal', holofoil: 'Holo', 'reverse-holofoil': 'Reverse holo', '1st-edition-holofoil': '1st Edition holo', '1st-edition-normal': '1st Edition', '1st-edition': '1st Edition', 'unlimited-holofoil': 'Unlimited holo', unlimited: 'Unlimited' };
const FOILS = { pokeball: 'Poké Ball foil', masterball: 'Master Ball foil', cosmos: 'Cosmos holo', 'cracked-ice': 'Cracked ice holo' };
const good = n => typeof n === 'number' && n > 0 ? n : null, cap = s => s.charAt(0).toUpperCase() + s.slice(1).replace(/-/g, ' ');
function kindsOf(d) {
  const out = [], seen = new Set();
  const add = (p, extra) => {
    const tp = p?.tcgplayer; if (tp) for (const [k, v] of Object.entries(tp)) {
      if (!v || typeof v !== 'object') continue; const market = good(v.marketPrice) || good(v.midPrice), key = (v.productId || '') + k; if (!market || seen.has(key)) continue; seen.add(key);
      const base = TITLES[k] || cap(k); let label = extra ? (extra.foil ? extra.foil + (extra.more ? ', ' + extra.more : '') : base + ', ' + extra.more) : base; if (out.some(o => o.label === label)) label += extra?.foil ? `, ${base.toLowerCase()}` : ' (other version)';
      out.push({ label, value: market, low: good(v.lowPrice), mid: good(v.marketPrice) ? good(v.midPrice) : null, unit: 'USD', at: tp.updated, from: 'TCGplayer', exact: !!good(v.marketPrice) });
    }
  };
  add(d.pricing); for (const v of d.variants_detailed || []) { const more = [v.stamp].flat().filter(x => typeof x === 'string').map(cap).join(' '), foil = typeof v.foil === 'string' ? FOILS[v.foil] || cap(v.foil) + ' foil' : ''; add(v.pricing, more || foil ? { more, foil } : null); }
  const cm = d.pricing?.cardmarket; if (!out.length && cm) for (const [s, l] of [['', 'Normal'], ['-holo', 'Holo']]) { const v = good(cm['trend' + s]) || good(cm['avg' + s]); if (v) out.push({ label: l, value: v, low: good(cm['low' + s]), mid: null, unit: 'EUR', at: cm.updated, from: 'Cardmarket (Europe)', exact: true }); }
  return out;
}
async function priceOf(id) { const d = await get(`${API}/cards/${encodeURIComponent(id)}`); return { kinds: kindsOf(d), image: d.image, rarity: d.rarity, type: d.types?.[0] || null, cm: d.pricing?.cardmarket || null }; }
async function getRates() { if (rates && Date.now() - rates.got < 432e5) return; try { const r = await get('https://api.frankfurter.dev/v1/latest?base=USD&symbols=CAD,EUR'); if (r.rates?.CAD > 0 && r.rates?.EUR > 0) { rates = { cad: r.rates.CAD, eur: r.rates.EUR, day: r.date, got: Date.now() }; mem.set('rates', rates); if (!$('result').hidden) draw(); if (!$('list').hidden) rows(); if (!$('check').hidden) drawCheck(); } } catch {} }
function conv(v, unit) { // [amount, currency shown]
  if (!rates) return [v, unit]; const usd = unit === 'EUR' ? v / rates.eur : unit === 'CAD' ? v / rates.cad : v; return cur === 'CAD' ? [usd * rates.cad, 'CAD'] : [usd, 'USD'];
}
const money = (v, unit) => { const [a, c] = conv(v, unit); return a.toLocaleString('en-CA', { style: 'currency', currency: c, currencyDisplay: 'narrowSymbol' }); };

/* ---------- the card's own colour ---------- */
const TYPE = { Fire: '#b8391f', Water: '#1f66ad', Grass: '#2c7a3c', Lightning: '#936500', Psychic: '#7c4099', Fighting: '#9a4a25', Darkness: '#2f3843', Metal: '#55616e', Fairy: '#b03c76', Dragon: '#75611f', Colorless: '#68635d' };
function tintOf(photo) { // the main colour below the artwork in the scan, dark enough for white lettering
  const c = canvas(24, 14), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(photo, photo.width * .08, photo.height * .55, photo.width * .84, photo.height * .3, 0, 0, 24, 14);
  const d = x.getImageData(0, 0, 24, 14).data; let X = 0, Y = 0, S = 0; for (let i = 0; i < d.length; i += 4) { const a = d[i] / 255, b = d[i + 1] / 255, e = d[i + 2] / 255, hi = Math.max(a, b, e), lo = Math.min(a, b, e), n = hi - lo; if (n < .04) continue; const h = (hi === a ? ((b - e) / n + 6) % 6 : hi === b ? (e - a) / n + 2 : (a - b) / n + 4) * Math.PI / 3; X += Math.cos(h) * n; Y += Math.sin(h) * n; S += n; }
  if (S / (d.length / 4) < .1 || Math.hypot(X, Y) / S < .55) return null;
  let h = (Math.atan2(Y, X) * 180 / Math.PI + 360) % 360, sat = Math.min(68, 38 + S / (d.length / 4) * 90); if (h > 36 && h < 70) { h = 38; sat = 88; } // dark yellow turns to mud; gold doesn't
  let l = 42; for (; l > 18; l--) if (1.05 / (shade(h, sat, l) + .05) >= 5.2) break; return `hsl(${h.toFixed(0)} ${sat.toFixed(0)}% ${l}%)`;
}
function shade(h, s, l) { s /= 100; l /= 100; const f = n => { const k = (n + h / 30) % 12, v = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(0) + .7152 * f(8) + .0722 * f(4); }
// The number as printed: 017/086 on newer cards, 4/102 on older ones.
const fullNo = c => c.num + (c.total && /^\d/.test(c.num) ? '/' + String(c.total).padStart(/^0/.test(c.num) || c.num.length === 3 ? 3 : 0, '0') : '');
const paint = c => document.documentElement.style.setProperty('--tint', c?.tint || TYPE[c?.type] || '#3f4752');

/* ---------- result ---------- */
let from = null; // 'list' when the card was opened from My cards
async function pick(c) { from = null; card = { id: c.id, name: c.name, set: c.set, num: c.num, total: c.total, kind: 0 }; const s = saved.find(x => x.id === c.id); if (s) card = { ...s }; const p = shots.get(c.id); if (p) try { card.tint = tintOf(p) || card.tint; } catch {} $('art').removeAttribute('src'); delete $('art').dataset.u; if (art(c)) face(card, art(c).replace('/low.webp', '')); show('result'); await price(); }
async function price() {
  const c = card; getRates(); draw('', true);
  try { const p = await priceOf(c.id), was = c.kinds?.[c.kind]?.label; Object.assign(c, p); c.kind = Math.max(0, p.kinds.findIndex(k => k.label === was)); c.got = Date.now(); keep(c); if (card === c) draw(p.kinds.length ? '' : 'Neither marketplace lists a price for this card yet. Check eBay sold listings below.'); }
  catch (e) { if (card === c) draw(e?.status === 404 ? 'The price feed doesn’t have this card yet.' : c.kinds?.length ? 'Couldn’t refresh. This is the last price you saw.' : 'Couldn’t reach the price feed. Check your connection and tap Refresh price.'); }
}
// Card picture: the clean one, or your own scan when there is none.
function face(c, u) { const i = $('art'); if (i.dataset.u === u) return; i.dataset.u = u; i.hidden = false; i.onerror = () => { i.onerror = null; const p = shots.get(c.id); if (p) i.src = p.toDataURL('image/jpeg', .85); else i.hidden = true; }; i.src = u + '/high.webp'; }
const when = d => new Date(d).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
function draw(msg = '', wait = false) {
  const c = card, k = c.kinds?.[c.kind];
  $('name').textContent = c.name; $('meta').textContent = [c.set, fullNo(c), c.rarity].filter(Boolean).join(' · ');
  if (c.image) face(c, c.image); paint(c);
  $('kinds').replaceChildren(...((c.kinds?.length || 0) > 1 ? c.kinds.map((x, i) => { const b = el('button', x.label); b.append(el('span', money(x.value, x.unit))); b.setAttribute('aria-pressed', i === c.kind); b.onclick = () => { c.kind = i; keep(c); draw(); }; return b; }) : []));
  $('which').hidden = !((c.kinds?.length || 0) > 1);
  $('price').hidden = !k; $('price').textContent = k ? money(k.value, k.unit) : ''; $('price').className = $('price').textContent.length > 7 ? 'long' : ''; $('cur').hidden = !k;
  $('basis').textContent = k ? [c.kinds.length === 1 ? k.label : '', k.from + (k.exact ? ' market price' : ' middle listing'), k.low && 'lowest listing ' + money(k.low, k.unit)].filter(Boolean).join(' · ') : '';
  $('note').textContent = [k?.at && 'Price updated ' + when(k.at) + '.', k && !rates && cur === 'CAD' ? 'No exchange rate yet, so this isn’t in CAD.' : '', msg].filter(Boolean).join(' ');
  $('wait').hidden = !wait; $('compare').disabled = $('list1').disabled = wait; $('deal').hidden = !k; drawDeal(); $('refresh').disabled = wait; $('save').disabled = !k; { const on = saved.some(x => x.id === c.id); $('save').setAttribute('aria-pressed', on); $('save').lastElementChild.textContent = on ? 'Saved' : 'Save'; }
  $('cur').firstElementChild.textContent = 'Market price in ' + (k ? conv(1, k.unit)[1] : cur); $('cur').setAttribute('aria-label', `Market price in ${cur}. Switch to ${cur === 'CAD' ? 'USD' : 'CAD'}`); $('next').textContent = from === 'list' ? 'Back to My cards' : live ? 'Scan next card' : 'Done';
  const a = (t, u) => { const e = el('a', t); e.href = u; e.target = '_blank'; e.rel = 'noopener'; return e; };
  $('links').replaceChildren(a('eBay sold', 'https://www.ebay.ca/sch/i.html?LH_Sold=1&LH_Complete=1&_nkw=' + encodeURIComponent(`${c.name} ${c.num}${c.total && /^\d/.test(c.num) ? '/' + c.total : ''} ${c.set}`)), a('TCGplayer', 'https://www.tcgplayer.com/search/pokemon/product?q=' + encodeURIComponent(c.name + ' ' + c.set)));
}
const keep = c => { const i = saved.findIndex(x => x.id === c.id); if (i >= 0) { saved[i] = { ...c }; mem.set('cards', saved); } };
$('next').onclick = () => { if (from === 'list') { rows(); show('list'); } else show(null); }; $('refresh').onclick = price;
$('fix').onclick = () => { const c = Match.get(card.id), near = guesses.filter(g => g.id !== card.id), more = c ? Match.twins(c).filter(x => !near.includes(x)) : []; const p = shots.get(card.id), l = [...near.filter(g => c && g.key === c.key), ...more, ...near.filter(g => !c || g.key !== c.key)].slice(0, 30); if (p) for (const x of l) if (!shots.has(x.id)) shots.set(x.id, p); choose(l); };
$('cur').onclick = () => { cur = cur === 'CAD' ? 'USD' : 'CAD'; mem.set('cur', cur); getRates(); draw(); };
$('save').onclick = () => { const i = saved.findIndex(x => x.id === card.id); if (i >= 0) saved.splice(i, 1); else saved.unshift({ ...card, at: Date.now() }); const ok = mem.set('cards', saved); draw(ok ? '' : 'This phone wouldn’t save it. Storage may be full or private browsing is on.'); };

/* ---------- find ---------- */
function findView(t, m) { $('findTitle').textContent = t; $('findMsg').textContent = m; $('q').value = ''; $('hits').replaceChildren(); }
const plainTint = () => document.documentElement.style.setProperty('--tint', '#c42f2b');
function choose(l) { guesses = l; show('find'); findView(l.length ? `Which ${l.every(c => c.key === l[0].key) ? l[0].name : 'one'} is it?` : 'Couldn’t read that card', l.length ? 'Match the picture and the number at the bottom.' : 'Search for it by name.'); hits(l); }
const art = c => c.series ? `https://assets.tcgdex.net/en/${c.series}/${c.sid}/${c.num}/low.webp` : '';
function hits(l) { $('hits').replaceChildren(...l.slice(0, 30).map(c => { const b = el('button'), i = el('img'); i.className = 'cardpic'; i.alt = ''; i.loading = 'lazy'; i.onerror = () => { i.onerror = null; get(`${API}/cards/${encodeURIComponent(c.id)}`).then(d => { if (d.image) i.src = d.image + '/low.webp'; }).catch(() => {}); }; if (art(c)) i.src = art(c); else i.onerror(); b.append(i, c.name, el('span', `${c.set} ${c.num}`)); b.onclick = () => { shown = c.id; pick(c); }; return b; })); }
let typing; $('q').oninput = () => { clearTimeout(typing); typing = setTimeout(async () => { try { await ready; } catch { return; } const v = $('q').value; if (!v.trim()) return hits(guesses); const l = Match.search(v); hits(l); $('findMsg').textContent = l.length ? '' : 'No card matches that. Check the spelling, or use only the name.'; }, 250); };

/* ---------- my cards ---------- */
function rows(msg) {
  const own = saved.map(c => dealOf(c)).filter(d => d.paid != null && d.net != null), paidAll = own.reduce((s, d) => s + d.paid, 0), up = own.reduce((s, d) => s + d.net, 0);
  const val = c => c.kinds?.[c.kind], sum = saved.reduce((s, c) => { const k = val(c); return k ? s + conv(k.value, k.unit)[0] : s; }, 0), code = conv(1, 'USD')[1];
  $('total').hidden = !saved.length; $('total').textContent = sum.toLocaleString('en-CA', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' });
  $('count').textContent = msg || (saved.length ? `${code} total for ${saved.length} ${saved.length === 1 ? 'card' : 'cards'}, at the last price checked.${own.length ? ` You paid ${plainMoney(paidAll)} for ${own.length} of them, ${up < 0 ? 'down' : 'up'} ${plainMoney(Math.abs(up))}.` : ''} Kept on this phone only.` : '');
  const pic = c => { const i = el('img'); i.className = 'cardpic'; i.alt = ''; i.loading = 'lazy'; const m = Match.get(c.id), u = c.image ? c.image + '/low.webp' : m ? art(m) : ''; if (u) i.src = u; i.onerror = () => { i.onerror = null; const p = shots.get(c.id); if (p) i.src = p.toDataURL('image/jpeg', .8); }; return i; };
  $('rows').replaceChildren(...saved.map(c => { const li = el('li'), b = el('button'), k = val(c); b.append(pic(c), el('strong', k ? money(k.value, k.unit) : 'No price'), c.name, el('span', [c.set, c.num].filter(Boolean).join(' '))); if (k && k.label !== 'Normal') b.append(el('span', k.label));
    b.onclick = () => { guesses = []; from = 'list'; card = { ...c }; $('art').removeAttribute('src'); delete $('art').dataset.u; show('result'); price(); }; li.append(b); return li; }));
  const top = saved.filter(val).sort((a, b) => conv(val(b).value, val(b).unit)[0] - conv(val(a).value, val(a).unit)[0]).slice(0, 3); $('fan').replaceChildren(...top.reverse().map(pic));
  $('none').hidden = !!saved.length; $('rows').hidden = $('all').hidden = $('csv').hidden = !saved.length; document.documentElement.style.setProperty('--tint', '#c42f2b');
}
$('all').onclick = async () => { $('all').disabled = true; getRates(); let n = 0, bad = 0; for (const c of [...saved]) { rows(`Checking ${++n} of ${saved.length}…`); try { const p = await priceOf(c.id), was = c.kinds?.[c.kind]?.label; if (p.kinds.length) { const x = { ...c, ...p, kind: Math.max(0, p.kinds.findIndex(k => k.label === was)), got: Date.now() }; keep(x); } } catch { bad++; } } $('all').disabled = false; rows(bad ? `${bad} couldn’t be refreshed. Those show the last price.` : ''); };
$('csv').onclick = async () => {
  const safe = s => '"' + String(s ?? '').replace(/^[=+\-@]/, "'$&").replace(/"/g, '""') + '"', t = [['Name', 'Set', 'Number', 'Finish', 'Price', 'Currency', 'Price updated'].map(safe)].concat(saved.map(c => { const k = c.kinds?.[c.kind], v = k && conv(k.value, k.unit); return [c.name, c.set, c.num, k?.label, v?.[0].toFixed(2), v?.[1], k?.at].map(safe); })).map(r => r.join(',')).join('\r\n');
  const f = new File(['\ufeff' + t], 'my-cards.csv', { type: 'text/csv' });
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch {} return; }
  const a = el('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};

/* ---------- buttons and start ---------- */
const plainMoney = n => n.toLocaleString('en-CA', { style: 'currency', currency: conv(1, 'USD')[1], currencyDisplay: 'narrowSymbol' });
function find() { plainTint(); guesses = []; show('find'); findView('Find a card', 'Type the name, and the number if you have it.'); $('q').focus(); }
$('open').onclick = startCam;
$('torch').onclick = async () => { const on = $('torch').getAttribute('aria-pressed') !== 'true'; try { await stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: on }] }); $('torch').setAttribute('aria-pressed', on); } catch { $('torch').hidden = true; } };
document.querySelectorAll('.pick').forEach(b => b.onclick = () => $('file').click());
document.querySelectorAll('.toFind').forEach(b => b.onclick = find);
document.querySelectorAll('.toList').forEach(b => b.onclick = () => { getRates(); rows(); show('list'); });
document.querySelectorAll('.back').forEach(b => b.onclick = () => show(null));
$('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; const u = URL.createObjectURL(f), i = new Image(); i.onload = () => readPhoto(i).finally(() => URL.revokeObjectURL(u)); i.onerror = () => { URL.revokeObjectURL(u); show('find'); findView('Couldn’t open that photo', 'Try another photo, or search for the card.'); }; i.src = u; };
base(); hint(IDLE); startCam(); getRates();
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
