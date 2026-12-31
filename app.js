const API = 'https://api.tcgdex.net/v2/en';
const $ = i => document.getElementById(i), el = (t, txt) => { const e = document.createElement(t); if (txt != null) e.textContent = txt; return e; };
const mem = { get(k, d) { try { return JSON.parse(localStorage.getItem('pcs-' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('pcs-' + k, JSON.stringify(v)); return true; } catch { return false; } } };
let stream = null, live = false, starting = false, busy = false, auto = mem.get('auto', true), cur = mem.get('cur', 'CAD'), rates = mem.get('rates', null);
const shots = new Map(); // photos from this session, by card id
const amount = v => { const t = String(v).replace(/[$\s]/g, ''); return t === '' ? null : /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? +t.replace(/,/g, '') : +t.replace(/,(\d{1,2})$/, '.$1'); };
let mode = mem.get('mode', 'one'), pageOpen = false;
let card = null, saved = mem.get('cards', []), removed = null, guesses = [], job = 0;

/* ---------- card index ---------- */
const ready = (async () => {
  const r = await fetch('cards.json'); if (!r.ok) throw new Error('index'); Match.load(await r.json());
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
    const row = [d.id, d.name, d.cardCount?.official || 0, +(d.releaseDate || '').slice(0, 4) || 0, d.abbreviation?.official || d.tcgOnline || '', d.cards.map(c => [String(c.localId), c.name])];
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
function show(id) { for (const s of sheets) $(s).hidden = s !== id; if (id) $(id).scrollTop = 0; last = null; still = 0; tries = 0; hint(); }
function hint(t) { $('hint').textContent = t || (mode === 'page' ? 'Fit one card in each box, then tap the button' : auto ? 'Fill the frame with the card and hold still' : 'Fill the frame, then tap the button'); $('auto').textContent = auto ? 'Auto scan on' : 'Auto scan off'; $('auto').setAttribute('aria-pressed', auto); $('auto').hidden = mode === 'page'; }

/* ---------- camera ---------- */
async function startCam() {
  if (starting || live) return; starting = true;
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw { name: 'NotFoundError' };
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } });
    const t = stream.getVideoTracks()[0]; t.addEventListener('ended', stopCam);
    $('video').srcObject = stream; await $('video').play().catch(() => {});
    $('torch').hidden = !t.getCapabilities?.().torch; live = true;
  } catch (e) {
    $('startMsg').textContent = e?.name === 'NotAllowedError' ? 'The camera is blocked. Allow it for this site in your phone’s browser settings, then tap Open camera. You can also use a photo.' : 'No camera is available right now. You can use a photo or search instead.';
  }
  starting = false; if (document.hidden && live) stopCam(); else base(); hint();
}
function base() { $('cam').hidden = !live; $('start').hidden = live; }
function stopCam() { stream?.getTracks().forEach(t => t.stop()); stream = null; live = false; $('video').srcObject = null; base(); }
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (live) stopCam(); } else startCam(); });
function region(pad) { // the frame, in camera pixels
  const v = $('video'), g = $('guide').getBoundingClientRect(), b = v.getBoundingClientRect(), W = v.videoWidth, H = v.videoHeight; if (!W) return null;
  const s = Math.max(b.width / W, b.height / H), ox = (W * s - b.width) / 2, oy = (H * s - b.height) / 2, px = g.width * pad, py = g.height * pad;
  return [(g.left - b.left - px + ox) / s, (g.top - b.top - py + oy) / s, (g.width + 2 * px) / s, (g.height + 2 * py) / s];
}

/* ---------- reading the card, all on the phone ---------- */
let reader = null, lastShot = null, onPick = null; // onPick: the binder box waiting for a choice
const makeReader = () => Tesseract.createWorker('eng', 1, { workerPath: 'ocr/worker.min.js', corePath: 'ocr', langPath: 'ocr', workerBlobURL: false });
const getReader = () => reader ??= makeReader().catch(e => { reader = null; throw e; });
function strip(src, [x, y, w, h], tall) { // cut, enlarge, grey, stretch contrast
  const k = Math.min(tall / h, 6), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
  const q = c.getContext('2d', { willReadFrequently: true }); q.imageSmoothingQuality = 'high'; q.drawImage(src, x, y, w, h, 0, 0, c.width, c.height);
  const im = q.getImageData(0, 0, c.width, c.height), d = im.data, hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) { const g = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8; d[i] = g; hist[g]++; }
  const cut = d.length / 4 * .02; let lo = 0, hi = 255, s = 0; while ((s += hist[lo]) < cut) lo++; s = 0; while ((s += hist[hi]) < cut) hi--;
  const f = 255 / Math.max(30, hi - lo); for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = Math.max(0, Math.min(255, (d[i] - lo) * f));
  q.putImageData(im, 0, 0); return c;
}
async function read(src, [x, y, w, h], psm) {
  const r = await getReader(), t = async (box, tall, mode, only = '') => { await r.setParameters({ tessedit_pageseg_mode: mode, tessedit_char_whitelist: only }); return (await r.recognize(strip(src, box, tall))).data.text; };
  if (psm === 'photo') { const a = await t([x, y, w, h], Math.min(2200, h * 2), '11'); return Match.rank(a, a); }
  const at = (l, tp, r2, b) => [x + w * l, y + h * tp, w * (r2 - l), h * (b - tp)];
  const top = await t(at(.03, .015, .86, .125), 170, '6');
  let foot = await t(at(.02, .9, .5, 1), 200, '6') + '\n' + await t(at(.5, .9, .98, 1), 200, '6'), m = Match.rank(top, foot);
  if (!m.sure) { foot += '\n' + await t(at(.02, .87, .98, 1), 300, '11'); m = Match.rank(top, foot); }
  if (!m.sure) { for (const l of [.02, .5]) foot += '\n' + await t(at(l, .9, l + .48, 1), 200, '7', '0123456789/'); m = Match.rank(top, foot); }
  return m;
}
async function scan(src, box, mode) { // mode: 'auto' keeps trying quietly, 'tap' and 'photo' always answer
  if (busy) return; busy = true; const my = ++job;
  if (mode !== 'photo') hint('Reading the card…'); else { show('find'); findView('Reading your photo…', ''); }
  try {
    await ready; const m = await read(src, box, mode); if (my !== job) return;
    if (m.sure || (mode !== 'auto' && m.list.length === 1)) { guesses = m.list; navigator.vibrate?.(40); done = gray(); shots.set(m.list[0].id, src); pick(m.list[0]); }
    else if (mode === 'auto') { if (++tries >= 4 && m.list.length) hint('Not sure yet. Tap the button to choose from close matches'); else hint(tries > 1 ? 'Move closer and tilt away from glare' : ''); }
    else { lastShot = src; choose(m.list); }
  } catch { if (my === job) { if (mode === 'photo') findView('Couldn’t read that photo', 'Search for the card instead.'); else hint('Card reading didn’t start. Check your connection once, then try again.'); } }
  finally { if (my === job) busy = false; }
}
function frame() { const v = $('video'), c = document.createElement('canvas'), r = region(0)?.map(Math.round); if (!r) return null; c.width = r[2]; c.height = r[3]; c.getContext('2d').drawImage(v, ...r, 0, 0, c.width, c.height); return c; }
function shoot(mode = 'tap') { if (busy && mode === 'tap') { job++; busy = false; } const c = frame(); if (!c) return hint('The camera is still starting'); return scan(c, [0, 0, c.width, c.height], mode); }

/* auto scan: read whenever the picture is steady and isn't the card just priced */
const S = document.createElement('canvas'); S.width = 36; S.height = 50; const sx = S.getContext('2d', { willReadFrequently: true });
let last = null, done = null, still = 0, tries = 0;
function gray() { const r = live && region(0); if (!r) return null; sx.drawImage($('video'), ...r, 0, 0, 36, 50); const d = sx.getImageData(0, 0, 36, 50).data, g = new Float32Array(1800); for (let i = 0; i < 1800; i++) g[i] = d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11; return g; }
const apart = (a, b) => { if (!a || !b) return 99; let t = 0; for (let i = 0; i < a.length; i++) t += Math.abs(a[i] - b[i]); return t / a.length; };
setInterval(() => {
  if (!live || !auto || busy || open() || mode === 'page' || pageOpen) return; const g = gray(); if (!g) return;
  const mean = g.reduce((a, b) => a + b) / 1800, detail = g.reduce((a, b) => a + Math.abs(b - mean), 0) / 1800, moved = apart(g, last); last = g;
  if (moved > 14) tries = 0;
  if (done && apart(g, done) > 14) done = null;
  still = moved < 6 && detail > 12 ? still + 1 : 0;
  $('guide').classList.toggle('lock', still > 0 && !done);
  if (!done && still >= 2) { still = 0; shoot('auto'); }
}, 200);

/* ---------- prices ---------- */
const TITLES = { normal: 'Normal', holofoil: 'Holo', 'reverse-holofoil': 'Reverse holo', '1st-edition-holofoil': '1st Edition holo', '1st-edition-normal': '1st Edition', '1st-edition': '1st Edition', 'unlimited-holofoil': 'Unlimited holo', unlimited: 'Unlimited' };
const good = n => typeof n === 'number' && n > 0 ? n : null, cap = s => s.charAt(0).toUpperCase() + s.slice(1).replace(/-/g, ' ');
function kindsOf(d) {
  const out = [], seen = new Set();
  const add = (p, extra) => {
    const tp = p?.tcgplayer; if (tp) for (const [k, v] of Object.entries(tp)) {
      if (!v || typeof v !== 'object') continue; const market = good(v.marketPrice) || good(v.midPrice), key = (v.productId || '') + k; if (!market || seen.has(key)) continue; seen.add(key);
      let label = TITLES[k] || cap(k); if (extra) label += ', ' + extra; if (out.some(o => o.label === label)) label += ' (other version)';
      out.push({ label, value: market, low: good(v.lowPrice), mid: good(v.marketPrice) ? good(v.midPrice) : null, unit: 'USD', at: tp.updated, from: 'TCGplayer', exact: !!good(v.marketPrice) });
    }
  };
  add(d.pricing); for (const v of d.variants_detailed || []) add(v.pricing, [v.stamp, v.foil].flat().filter(x => typeof x === 'string').map(cap).join(' '));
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
async function pick(c) { card = { id: c.id, name: c.name, set: c.set, num: c.num, total: c.total, kind: 0 }; const s = saved.find(x => x.id === c.id); if (s) card = { ...s }; lastShot = null; show('result'); await price(); }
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
  $('kinds').replaceChildren(...((c.kinds?.length || 0) > 1 ? c.kinds.map((x, i) => { const b = el('button', x.label); b.setAttribute('aria-pressed', i === c.kind); b.onclick = () => { c.kind = i; keep(c); draw(); }; return b; }) : []));
  $('price').hidden = !k; $('price').textContent = k ? money(k.value, k.unit) : '';
  $('basis').textContent = k ? [conv(1, k.unit)[1], c.kinds.length === 1 ? k.label : '', k.from + (k.exact ? ' market price' : ' middle listing'), k.low && 'lowest listing ' + money(k.low, k.unit)].filter(Boolean).join(' · ') : '';
  $('note').textContent = [k?.at && 'Price updated ' + when(k.at) + '.', k && !rates && cur === 'CAD' ? 'No exchange rate yet, so this isn’t in CAD.' : '', msg].filter(Boolean).join(' ');
  $('wait').hidden = !wait; $('compare').disabled = $('list1').disabled = wait; $('deal').hidden = !k; drawDeal(); $('refresh').disabled = wait; $('save').disabled = !k; $('save').textContent = saved.some(x => x.id === c.id) ? 'Saved. Remove?' : 'Save to My cards';
  $('cur').textContent = cur === 'CAD' ? 'Show in USD' : 'Show in CAD'; $('next').textContent = pageOpen ? 'Back to page' : live ? 'Scan next card' : 'Done';
  const a = (t, u) => { const e = el('a', t); e.href = u; e.target = '_blank'; e.rel = 'noopener'; return e; };
  $('links').replaceChildren(a('eBay sold', 'https://www.ebay.ca/sch/i.html?LH_Sold=1&LH_Complete=1&_nkw=' + encodeURIComponent(`${c.name} ${c.num}${c.total && /^\d/.test(c.num) ? '/' + c.total : ''} ${c.set}`)), a('TCGplayer', 'https://www.tcgplayer.com/search/pokemon/product?q=' + encodeURIComponent(c.name + ' ' + c.set)));
}
const keep = c => { const i = saved.findIndex(x => x.id === c.id); if (i >= 0) { saved[i] = { ...c }; mem.set('cards', saved); } };
$('next').onclick = () => show(null); $('refresh').onclick = price;
$('fix').onclick = () => { lastShot = shots.get(card.id) || null; onPick = pageOpen ? fixBox(card.id) : null; choose(guesses.filter(g => g.id !== card.id)); };
$('cur').onclick = () => { cur = cur === 'CAD' ? 'USD' : 'CAD'; mem.set('cur', cur); getRates(); draw(); };
$('save').onclick = () => { const i = saved.findIndex(x => x.id === card.id); if (i >= 0) saved.splice(i, 1); else saved.unshift({ ...card, at: Date.now() }); const ok = mem.set('cards', saved); draw(ok ? '' : 'This phone wouldn’t save it. Storage may be full or private browsing is on.'); };

/* ---------- find ---------- */
function findView(t, m) { $('findTitle').textContent = t; $('findMsg').textContent = m; $('q').value = ''; $('hits').replaceChildren(); }
function choose(l) { guesses = l; show('find'); findView(l.length ? 'Which one is it?' : 'Couldn’t read that card', l.length ? 'Tap your card, or search below.' : 'Try again with less glare, or search below.'); hits(l); }
let seenBy = new IntersectionObserver(es => es.forEach(async e => { if (!e.isIntersecting) return; seenBy.unobserve(e.target); try { const d = await get(`${API}/cards/${encodeURIComponent(e.target.dataset.id)}`); if (d.image) e.target.src = d.image + '/low.webp'; } catch {} }));
function hits(l) { seenBy.disconnect(); $('hits').replaceChildren(...l.slice(0, 30).map(c => { const b = el('button'), i = el('img'); i.alt = ''; i.dataset.id = c.id; seenBy.observe(i); b.append(i, c.name, el('span', `${c.set} ${c.num}`)); b.onclick = () => { done = gray(); if (onPick) { const f = onPick; onPick = null; return f(c); } if (lastShot) shots.set(c.id, lastShot); pick(c); }; return b; })); }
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
$('open').onclick = startCam; $('shoot').onclick = () => mode === 'page' ? snapPage() : shoot('tap');
function setMode(m) { mode = m; mem.set('mode', m); document.querySelectorAll('.modes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m)); $('guide').hidden = m === 'page'; $('grid').hidden = m !== 'page'; job++; busy = false; hint(); }
document.querySelectorAll('.modes button').forEach(b => b.onclick = () => setMode(b.dataset.m));
$('auto').onclick = () => { auto = !auto; mem.set('auto', auto); $('guide').classList.remove('lock'); hint(); };
$('torch').onclick = async () => { const on = $('torch').getAttribute('aria-pressed') !== 'true'; try { await stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: on }] }); $('torch').setAttribute('aria-pressed', on); $('torch').textContent = on ? 'Light on' : 'Light'; } catch { $('torch').hidden = true; } };
document.querySelectorAll('.pick').forEach(b => b.onclick = () => $('file').click());
document.querySelectorAll('.toFind').forEach(b => b.onclick = () => { job++; busy = false; guesses = []; lastShot = null; onPick = null; show('find'); findView('Find a card', 'Type the name, and the number if you have it.'); $('q').focus(); });
document.querySelectorAll('.toList').forEach(b => b.onclick = () => { job++; busy = false; removed = null; getRates(); rows(); show('list'); });
document.querySelectorAll('.back').forEach(b => b.onclick = () => { job++; busy = false; onPick = null; show(null); });
$('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; const u = URL.createObjectURL(f), i = new Image(); i.onload = () => { const big = mode === 'page', k = Math.min(1, (big ? 4000 : 2400) / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas'); c.width = i.naturalWidth * k; c.height = i.naturalHeight * k; c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(u); job++; busy = false; if (big) return fitPhoto(c); scan(c, [0, 0, c.width, c.height], 'photo'); }; i.onerror = () => { URL.revokeObjectURL(u); choose([]); }; i.src = u; };
setMode(mode); base(); startCam(); getRates(); getReader().catch(() => {});
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
