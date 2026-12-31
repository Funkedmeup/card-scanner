const API = 'https://api.tcgdex.net/v2/en';
const $ = i => document.getElementById(i), el = (t, txt) => { const e = document.createElement(t); if (txt != null) e.textContent = txt; return e; };
const mem = { get(k, d) { try { return JSON.parse(localStorage.getItem('pcs-' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('pcs-' + k, JSON.stringify(v)); return true; } catch { return false; } } };
let stream = null, live = false, starting = false, cur = mem.get('cur', 'CAD'), rates = mem.get('rates', null);
const shots = new Map(); // photos from this session, by card id
const amount = v => { const t = String(v).replace(/[$\s]/g, ''); return t === '' ? null : /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? +t.replace(/,/g, '') : +t.replace(/,(\d{1,2})$/, '.$1'); };
let card = null, saved = mem.get('cards', []), removed = null, guesses = [];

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
  const e = $(id), bar = el('div'), x = el('button', '×'); bar.className = 'grab'; x.className = 'x'; x.setAttribute('aria-label', 'Close'); x.onclick = () => show(null); bar.append(el('i'), x); e.prepend(bar);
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
    $('torch').hidden = !can.torch; $('torch').setAttribute('aria-pressed', 'false'); $('torch').textContent = 'Light'; live = true;
  } catch (e) {
    $('startMsg').textContent = e?.name === 'NotAllowedError' ? 'The camera is blocked. Allow it for this site in your phone’s browser settings, then tap Open camera. You can also use a photo.' : 'No camera is available right now. You can use a photo or search instead.';
  }
  starting = false; if (document.hidden && live) stopCam(); else base(); fresh();
}
function base() { $('cam').hidden = !live; $('start').hidden = live; }
function stopCam() { stream?.getTracks().forEach(t => t.stop()); stream = null; live = false; $('video').srcObject = null; base(); }
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (live) stopCam(); } else startCam(); });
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
  return Object.assign(track.add(list, b.data.text), { photo: () => { const w = 900, h = 1257, d = new Uint8ClampedArray(w * h * 4); Find.flatten(src, Find.part(q, -.02, -.02, 1.02, 1.02), w, h, d); return picture({ data: d, width: w, height: h }); } });
}

/* Hands-free: keep looking, add up what each look reads, and show the card once it is certain. */
const track = Match.tracker(); let shown = null, turn = 0, missing = 0, looks = 0, latest = null, epoch = 0;
function fresh() { track.clear(); epoch++; turn = looks = missing = 0; latest = null; $('match').hidden = true; hint(IDLE); }
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  try { await ready; await getCrew(); } catch { hint('Card reading didn’t start. Check your connection, then reopen the app.'); return; }
  for (;;) {
    if (!live || open() || document.hidden) { await wait(200); continue; }
    const r = square(); if (!r) { await wait(150); continue; }
    const side = Math.min(1700, r[2]), shot = canvas(side, side); shot.getContext('2d', { willReadFrequently: true }).drawImage($('video'), ...r, 0, 0, side, side);
    const at = outline(shot, 0, 0, side, side); trace(at);
    if (!at || at.score < 1.45) { if (++missing > 6) { if (looks || shown) { shown = null; fresh(); } hint(IDLE); } await wait(110); continue; }
    missing = 0; const mine = epoch; let m;
    try { m = await look(shot, at, track, turn++); } catch { await wait(400); continue; }
    if (mine !== epoch || open() || !live) continue; looks++; latest = m;
    if (m.sure) {
      const c = m.list[0]; if (shown === c.id) { hint(`${c.name} is done. Show another card`); track.clear(); looks = 0; continue; }
      shown = c.id; guesses = m.list; shots.set(c.id, m.photo()); navigator.vibrate?.(40); trace(null); pick(c); continue;
    }
    if (m.named && m.list[0].id === shown) { hint(`${m.list[0].name} is done. Show another card`); $('match').hidden = true; continue; }
    hint(m.named ? `${m.list[0].name}. Checking which printing…` : looks < 3 ? 'Reading…' : looks < 7 ? 'Tilt it a little to move the glare' : 'Move back a bit until the print is sharp');
    $('match').hidden = !(looks >= 5 && (m.named || looks >= 9)); $('match').textContent = m.named ? `Pick the ${m.list[0].name}` : 'Find it myself';
  }
})();
$('match').onclick = () => { const m = latest; if (m?.named) { for (const c of m.list.slice(0, 12)) shots.set(c.id, m.photo()); shown = null; choose(m.list.filter(c => c.key === m.list[0].key)); } else find(); };
// The outline follows the card while it is being read.
function trace(at) { const p = $('trace'); if (!at || at.score < 1.45) { p.setAttribute('points', ''); return; } p.setAttribute('points', at.at.map(q => q.map(v => (v * 100).toFixed(1)).join(',')).join(' ')); }
setInterval(() => { if (!live || open() || document.hidden) return; const r = square(); if (r) trace(outline($('video'), ...r)); }, 260);

/* A photo from the library goes through the same steps. */
async function readPhoto(img) {
  show('find'); findView('Reading your photo…', ''); const t = Match.tracker(); let m = null, W = img.naturalWidth, H = img.naturalHeight, tries = 0;
  try {
    await ready;
    for (const part of [1, .62]) {
      const side = Math.max(W, H) * part, n = Math.min(2400, Math.round(side)), c = canvas(n, n), x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#777'; x.fillRect(0, 0, n, n); const k = n / side; x.drawImage(img, (n - W * k) / 2, (n - H * k) / 2, W * k, H * k);
      const at = outline(c, 0, 0, n, n); if (!at) continue;
      for (let i = 0; i < 4; i++) { const now = await look(c, at, t, i); tries++; if (now.named || !m?.named) m = now; if (now.sure) break; }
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
async function priceOf(id) { const d = await get(`${API}/cards/${encodeURIComponent(id)}`); return { kinds: kindsOf(d), image: d.image, rarity: d.rarity, cm: d.pricing?.cardmarket || null }; }
async function getRates() { if (rates && Date.now() - rates.got < 432e5) return; try { const r = await get('https://api.frankfurter.dev/v1/latest?base=USD&symbols=CAD,EUR'); if (r.rates?.CAD > 0 && r.rates?.EUR > 0) { rates = { cad: r.rates.CAD, eur: r.rates.EUR, day: r.date, got: Date.now() }; mem.set('rates', rates); if (!$('result').hidden) draw(); if (!$('list').hidden) rows(); if (!$('check').hidden) drawCheck(); } } catch {} }
function conv(v, unit) { // [amount, currency shown]
  if (!rates) return [v, unit]; const usd = unit === 'EUR' ? v / rates.eur : unit === 'CAD' ? v / rates.cad : v; return cur === 'CAD' ? [usd * rates.cad, 'CAD'] : [usd, 'USD'];
}
const money = (v, unit) => { const [a, c] = conv(v, unit); return a.toLocaleString('en-CA', { style: 'currency', currency: c, currencyDisplay: 'narrowSymbol' }); };

/* ---------- result ---------- */
async function pick(c) { card = { id: c.id, name: c.name, set: c.set, num: c.num, total: c.total, kind: 0 }; const s = saved.find(x => x.id === c.id); if (s) card = { ...s }; show('result'); await price(); }
async function price() {
  const c = card; getRates(); draw('', true);
  try { const p = await priceOf(c.id), was = c.kinds?.[c.kind]?.label; Object.assign(c, p); c.kind = Math.max(0, p.kinds.findIndex(k => k.label === was)); c.got = Date.now(); keep(c); if (card === c) draw(p.kinds.length ? '' : 'Neither marketplace lists a price for this card yet. Check eBay sold listings below.'); }
  catch (e) { if (card === c) draw(e?.status === 404 ? 'The price feed doesn’t have this card yet.' : c.kinds?.length ? 'Couldn’t refresh. This is the last price you saw.' : 'Couldn’t reach the price feed. Check your connection and tap Refresh price.'); }
}
const when = d => new Date(d).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
function draw(msg = '', wait = false) {
  const c = card, k = c.kinds?.[c.kind];
  $('name').textContent = c.name; $('meta').textContent = [c.set, c.num + (c.total && /^\d/.test(c.num) ? '/' + c.total : ''), c.rarity].filter(Boolean).join(' · ');
  $('art').hidden = !c.image; if (c.image && $('art').dataset.u !== c.image) { $('art').dataset.u = c.image; $('art').src = c.image + '/low.webp'; }
  $('kinds').replaceChildren(...((c.kinds?.length || 0) > 1 ? c.kinds.map((x, i) => { const b = el('button', x.label); b.append(el('span', money(x.value, x.unit))); b.setAttribute('aria-pressed', i === c.kind); b.onclick = () => { c.kind = i; keep(c); draw(); }; return b; }) : []));
  $('which').hidden = !((c.kinds?.length || 0) > 1);
  $('price').hidden = !k; $('price').textContent = k ? money(k.value, k.unit) : '';
  $('basis').textContent = k ? [conv(1, k.unit)[1], c.kinds.length === 1 ? k.label : '', k.from + (k.exact ? ' market price' : ' middle listing'), k.low && 'lowest listing ' + money(k.low, k.unit)].filter(Boolean).join(' · ') : '';
  $('note').textContent = [k?.at && 'Price updated ' + when(k.at) + '.', k && !rates && cur === 'CAD' ? 'No exchange rate yet, so this isn’t in CAD.' : '', msg].filter(Boolean).join(' ');
  $('wait').hidden = !wait; $('compare').disabled = $('list1').disabled = wait; $('deal').hidden = !k; drawDeal(); $('refresh').disabled = wait; $('save').disabled = !k; $('save').textContent = saved.some(x => x.id === c.id) ? 'Saved. Remove?' : 'Save to My cards';
  $('cur').textContent = cur === 'CAD' ? 'Show in USD' : 'Show in CAD'; $('next').textContent = live ? 'Scan next card' : 'Done';
  const a = (t, u) => { const e = el('a', t); e.href = u; e.target = '_blank'; e.rel = 'noopener'; return e; };
  $('links').replaceChildren(a('eBay sold', 'https://www.ebay.ca/sch/i.html?LH_Sold=1&LH_Complete=1&_nkw=' + encodeURIComponent(`${c.name} ${c.num}${c.total && /^\d/.test(c.num) ? '/' + c.total : ''} ${c.set}`)), a('TCGplayer', 'https://www.tcgplayer.com/search/pokemon/product?q=' + encodeURIComponent(c.name + ' ' + c.set)));
}
const keep = c => { const i = saved.findIndex(x => x.id === c.id); if (i >= 0) { saved[i] = { ...c }; mem.set('cards', saved); } };
$('next').onclick = () => show(null); $('refresh').onclick = price;
$('fix').onclick = () => { const c = Match.get(card.id), near = guesses.filter(g => g.id !== card.id), more = c ? Match.twins(c).filter(x => !near.includes(x)) : []; const p = shots.get(card.id), l = [...near.filter(g => c && g.key === c.key), ...more, ...near.filter(g => !c || g.key !== c.key)].slice(0, 30); if (p) for (const x of l) if (!shots.has(x.id)) shots.set(x.id, p); choose(l); };
$('cur').onclick = () => { cur = cur === 'CAD' ? 'USD' : 'CAD'; mem.set('cur', cur); getRates(); draw(); };
$('save').onclick = () => { const i = saved.findIndex(x => x.id === card.id); if (i >= 0) saved.splice(i, 1); else saved.unshift({ ...card, at: Date.now() }); const ok = mem.set('cards', saved); draw(ok ? '' : 'This phone wouldn’t save it. Storage may be full or private browsing is on.'); };

/* ---------- find ---------- */
function findView(t, m) { $('findTitle').textContent = t; $('findMsg').textContent = m; $('q').value = ''; $('hits').replaceChildren(); }
function choose(l) { guesses = l; show('find'); findView(l.length ? 'Which one is it?' : 'Couldn’t read that card', l.length ? 'Match the picture and the number at the bottom.' : 'Search for it by name.'); hits(l); }
const art = c => c.series ? `https://assets.tcgdex.net/en/${c.series}/${c.sid}/${c.num}/low.webp` : '';
function hits(l) { $('hits').replaceChildren(...l.slice(0, 30).map(c => { const b = el('button'), i = el('img'); i.alt = ''; i.loading = 'lazy'; i.onerror = () => { i.onerror = null; get(`${API}/cards/${encodeURIComponent(c.id)}`).then(d => { if (d.image) i.src = d.image + '/low.webp'; }).catch(() => {}); }; if (art(c)) i.src = art(c); else i.onerror(); b.append(i, c.name, el('span', `${c.set} ${c.num}`)); b.onclick = () => { shown = c.id; pick(c); }; return b; })); }
let typing; $('q').oninput = () => { clearTimeout(typing); typing = setTimeout(async () => { try { await ready; } catch { return; } const v = $('q').value; if (!v.trim()) return hits(guesses); const l = Match.search(v); hits(l); $('findMsg').textContent = l.length ? '' : 'No card matches that. Check the spelling, or use only the name.'; }, 250); };

/* ---------- my cards ---------- */
function rows(msg) {
  const own = saved.map(c => dealOf(c)).filter(d => d.paid != null && d.net != null), paidAll = own.reduce((s, d) => s + d.paid, 0), up = own.reduce((s, d) => s + d.net, 0);
  const val = c => c.kinds?.[c.kind], sum = saved.reduce((s, c) => { const k = val(c); return k ? s + conv(k.value, k.unit)[0] : s; }, 0), code = conv(1, 'USD')[1];
  $('total').hidden = !saved.length; $('total').textContent = sum.toLocaleString('en-CA', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' });
  $('count').textContent = msg || (saved.length ? `${code} total for ${saved.length} ${saved.length === 1 ? 'card' : 'cards'}, at the last price checked.${own.length ? ` You paid ${plainMoney(paidAll)} for ${own.length} of them, ${up < 0 ? 'down' : 'up'} ${plainMoney(Math.abs(up))}.` : ''} Kept on this phone only.` : 'Cards you save show up here with their price.');
  $('rows').replaceChildren(...saved.map(c => { const li = el('li'), b = el('button', c.name), k = val(c), d = el('button', 'Remove'), s = el('span', [c.set, c.num, k?.label].filter(Boolean).join(' · ')); s.className = 'soft'; b.append(s); d.className = 'del'; d.setAttribute('aria-label', 'Remove ' + c.name);
    b.onclick = () => { guesses = []; card = { ...c }; show('result'); price(); }; d.onclick = () => { removed = c; saved = saved.filter(x => x !== c); mem.set('cards', saved); rows(); }; li.append(b, el('strong', k ? money(k.value, k.unit) : 'No price'), d); return li; }));
  $('undo').hidden = !removed; if (removed) $('undo').textContent = 'Undo remove ' + removed.name; $('all').hidden = $('csv').hidden = !saved.length;
}
$('undo').onclick = () => { saved.unshift(removed); removed = null; mem.set('cards', saved); rows(); };
$('all').onclick = async () => { $('all').disabled = true; getRates(); let n = 0, bad = 0; for (const c of [...saved]) { rows(`Checking ${++n} of ${saved.length}…`); try { const p = await priceOf(c.id), was = c.kinds?.[c.kind]?.label; if (p.kinds.length) { const x = { ...c, ...p, kind: Math.max(0, p.kinds.findIndex(k => k.label === was)), got: Date.now() }; keep(x); } } catch { bad++; } } $('all').disabled = false; rows(bad ? `${bad} couldn’t be refreshed. Those show the last price.` : ''); };
$('csv').onclick = async () => {
  const safe = s => '"' + String(s ?? '').replace(/^[=+\-@]/, "'$&").replace(/"/g, '""') + '"', t = [['Name', 'Set', 'Number', 'Finish', 'Price', 'Currency', 'Price updated'].map(safe)].concat(saved.map(c => { const k = c.kinds?.[c.kind], v = k && conv(k.value, k.unit); return [c.name, c.set, c.num, k?.label, v?.[0].toFixed(2), v?.[1], k?.at].map(safe); })).map(r => r.join(',')).join('\r\n');
  const f = new File(['\ufeff' + t], 'my-cards.csv', { type: 'text/csv' });
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch {} return; }
  const a = el('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};

/* ---------- buttons and start ---------- */
const plainMoney = n => n.toLocaleString('en-CA', { style: 'currency', currency: conv(1, 'USD')[1], currencyDisplay: 'narrowSymbol' });
function find() { guesses = []; show('find'); findView('Find a card', 'Type the name, and the number if you have it.'); $('q').focus(); }
$('open').onclick = startCam;
$('torch').onclick = async () => { const on = $('torch').getAttribute('aria-pressed') !== 'true'; try { await stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: on }] }); $('torch').setAttribute('aria-pressed', on); $('torch').textContent = on ? 'Light on' : 'Light'; } catch { $('torch').hidden = true; } };
document.querySelectorAll('.pick').forEach(b => b.onclick = () => $('file').click());
document.querySelectorAll('.toFind').forEach(b => b.onclick = find);
document.querySelectorAll('.toList').forEach(b => b.onclick = () => { removed = null; getRates(); rows(); show('list'); });
document.querySelectorAll('.back').forEach(b => b.onclick = () => show(null));
$('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; const u = URL.createObjectURL(f), i = new Image(); i.onload = () => readPhoto(i).finally(() => URL.revokeObjectURL(u)); i.onerror = () => { URL.revokeObjectURL(u); show('find'); findView('Couldn’t open that photo', 'Try another photo, or search for the card.'); }; i.src = u; };
base(); hint(IDLE); startCam(); getRates();
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
