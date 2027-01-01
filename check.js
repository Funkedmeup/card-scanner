// Price check: puts prices from several sites side by side and makes a picture to share.
// TCGplayer and Cardmarket fill in by themselves. eBay, Collectr and PriceCharting have no free
// feed an app like this may read, so the person opens the site and types in what they see.
const SITES = {
  ebay: { name: 'eBay sold', many: true, open: c => 'https://www.ebay.ca/sch/i.html?LH_Sold=1&LH_Complete=1&_nkw=' + encodeURIComponent(query(c)), tip: 'Add three or more recent sales of the same card, finish and condition. Skip graded cards and lots.', date: 'Date sold' },
  collectr: { name: 'Collectr', cross: 'draws on TCGplayer, eBay and Cardmarket', open: () => /iPhone|iPad/.test(navigator.userAgent) ? 'https://apps.apple.com/app/id1603892248' : 'https://getcollectr.com/', tip: 'Search for the card in Collectr and enter the price it shows.', date: 'Date checked' },
  pricecharting: { name: 'PriceCharting', cross: 'built from past sales, mostly eBay', open: c => 'https://www.pricecharting.com/search-products?type=prices&q=' + encodeURIComponent(query(c)), tip: 'Use the ungraded price.', date: 'Date checked' }
};
const query = c => { const k = c.kinds?.[c.kind]?.label || ''; return [c.name, c.num + (c.total && /^\d/.test(c.num) ? '/' + c.total : ''), c.set, Grade.name(c.grade), /reverse|1st/i.test(k) ? k.replace(/,.*/, '') : ''].filter(Boolean).join(' '); };
const ckKey = c => c.id + '|' + (c.kinds?.[c.kind]?.label || '') + (c.grade ? '|' + Grade.name(c.grade) : '');
let checks = mem.get('checks', {}), adding = null, ckSaved = true;
const mine = c => checks[ckKey(c)]?.items || [];
function putMine(c, items) {
  checks[ckKey(c)] = { at: Date.now(), items }; if (!items.length) delete checks[ckKey(c)];
  const old = Object.keys(checks).sort((a, b) => checks[b].at - checks[a].at).slice(300); for (const k of old) delete checks[k];
  ckSaved = mem.set('checks', checks);
}
const mid = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
const dayOf = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const short = d => d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/* One entry per site: amount is in the currency on screen. */
function gather(c) {
  const out = [], k = c.grade ? null : c.kinds?.[c.kind], gp = c.grade && kindNow({ ...c, own: null }), show = (v, u) => conv(v, u)[0];
  if (k && k.from === 'TCGplayer') out.push({ id: 'tcg', name: 'TCGplayer', amount: show(k.value, k.unit), text: money(k.value, k.unit), detail: [(k.exact ? 'Market price' : 'Middle listing') + (condTag(c) ? ' for near mint' : ''), k.low && 'lowest listing ' + money(k.low, k.unit), k.at && 'updated ' + short(new Date(k.at))].filter(Boolean).join(', '), auto: true });
  if (gp) out.push({ id: 'pi', name: 'PokeInvest', amount: show(gp.value, gp.unit), text: money(gp.value, gp.unit), detail: gp.detail, auto: true });
  // Cardmarket has two price columns: the plain card, and its foil or reverse version.
  const label = k?.label || '', plainToo = c.kinds?.some(x => x.label === 'Normal'), special = /,|other|1st|unlimited/i.test(label);
  const col = /^Reverse/.test(label) || (plainToo && label === 'Holo') ? '-holo' : '', m = c.cm;
  if (m && !special && !c.grade) {
    const v = good(m['trend' + col]) || good(m['avg' + col]);
    if (v) out.push({ id: 'cm', name: 'Cardmarket (Europe)', amount: show(v, 'EUR'), text: money(v, 'EUR'), detail: [good(m['trend' + col]) ? 'Price trend' : 'Average price', good(m['avg30' + col]) && '30-day average ' + money(m['avg30' + col], 'EUR'), m.updated && 'updated ' + short(new Date(m.updated))].filter(Boolean).join(', '), auto: true });
  }
  for (const [id, s] of Object.entries(SITES)) {
    const it = mine(c).map((x, i) => ({ ...x, i })).filter(x => x.src === id); if (!it.length) continue;
    const a = it.map(x => show(x.price, x.cur)), v = mid(a), cc = conv(1, 'CAD')[1], f = n => rates ? n.toLocaleString('en-CA', { style: 'currency', currency: cc, currencyDisplay: 'narrowSymbol' }) : money(it[0].price, it[0].cur);
    const ds = it.map(x => dayOf(x.on)).sort((p, q) => p - q);
    out.push({ id, name: s.name, amount: v, text: f(v), items: it, detail: s.many ? (it.length === 1 ? `1 sale, ${short(ds[0])}` : `Middle of ${it.length} sales, ${f(Math.min(...a))} to ${f(Math.max(...a))}, ${short(ds[0])}${+ds[0] === +ds.at(-1) ? '' : ' to ' + short(ds.at(-1))}`) : `Cross-check, ${s.cross}. Checked ${short(ds.at(-1))}`, auto: false, cross: !!s.cross });
  }
  return out;
}
function summary(c) {
  const g = gather(c), code = conv(1, 'USD')[1], f = n => n.toLocaleString('en-CA', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' });
  if (!g.length || !rates) return { g, code, head: '', line: g.length ? 'The exchange rate hasn’t loaded, so these prices can’t be combined yet.' : 'No prices yet. Open a site below and add what you see.' };
  // Collectr and PriceCharting reuse the marketplaces' own sales, so counting them again would skew the middle.
  const own = g.filter(x => !x.cross), use = own.length ? own : g, a = use.map(x => x.amount), n = g.length - use.length, lo = Math.min(...a), hi = Math.max(...a);
  const more = n ? ` ${n} cross-check${n > 1 ? 's' : ''} shown, not counted.` : '';
  return { g, code, head: f(mid(a)), line: use.length === 1 ? `${code}. Based on ${use[0].name} only.${more}` : `${code}. Middle of ${use.length} marketplaces, ${f(lo)} to ${f(hi)}.${more}` };
}
const finish = c => c.grade ? Grade.name(c.grade) : c.kinds?.[c.kind]?.label || '';
const cardLine = c => [c.set, fullNo(c), finish(c)].filter(Boolean).join(' · ');

function drawCheck() {
  const c = card, s = summary(c); $('ckCard').textContent = c.name + ' · ' + cardLine(c);
  $('ckMid').hidden = !s.head; $('ckMid').textContent = s.head;
  $('ckSum').textContent = s.line + (ckSaved ? '' : ' This phone wouldn’t save your added prices.');
  const row = (name, x, id) => {
    const d = el('div'), top = el('div'); d.className = 'src'; const amt = el('strong', x ? x.text : id ? 'Not added' : 'No price'); if (!x) amt.className = 'none'; top.append(el('b', name), amt); d.append(top);
    const p = el('p', x ? x.detail : id ? SITES[id].many ? 'Open it, then add recent sales.' : 'Open it, then add the price.' : c.grade ? 'No automatic price for this grade.' : 'No price for this finish.'); p.className = 'soft'; d.append(p);
    if (id) { const n = el('nav'), a = el('a', 'Open ' + SITES[id].name); a.href = SITES[id].open(c); a.target = '_blank'; a.rel = 'noopener';
      const b = el('button', x && SITES[id].many ? 'Add another sale' : x ? 'Change price' : 'Add price'); b.onclick = () => startAdd(id); n.append(a, b);
      if (x) { const u = el('button', x.items.length > 1 ? 'Remove last' : 'Remove'); u.onclick = () => { const items = mine(c).slice(); items.splice(x.items.at(-1).i, 1); putMine(c, items); drawCheck(); }; n.append(u); } d.append(n); }
    return d; };
  const by = Object.fromEntries(s.g.map(x => [x.id, x]));
  $('ckRows').replaceChildren(...(c.grade ? [row('PokeInvest', by.pi)] : [row('TCGplayer', by.tcg), row('Cardmarket (Europe)', by.cm)]), ...Object.entries(SITES).map(([id, v]) => row(v.name, by[id], id)));
  $('ckShare').disabled = !s.g.length; $('ckImg').hidden = true;
}
function startAdd(id) {
  adding = id; const s = SITES[id]; $('ckFormT').textContent = 'Add from ' + s.name; $('ckTip').textContent = card.grade ? `Use only ${Grade.name(card.grade)} prices for this exact card.` : s.tip; $('ckDateL').textContent = s.date; $('ckErr').textContent = '';
  $('ckPrice').value = ''; $('ckDate').value = $('ckDate').max = iso(new Date()); $('ckCur').value = mem.get('ckCur', 'CAD'); $('ckForm').hidden = false; $('ckForm').scrollIntoView({ block: 'center' }); $('ckPrice').focus();
}
$('ckForm').noValidate = true;
$('ckForm').onsubmit = e => {
  e.preventDefault(); const v = amount($('ckPrice').value), on = $('ckDate').value;
  if (!(v > 0 && v < 1e7)) { $('ckErr').textContent = 'Enter the price as a number, such as 12.50.'; return $('ckPrice').focus(); }
  if (!on || on > iso(new Date())) { $('ckErr').textContent = 'Choose today or an earlier date.'; return $('ckDate').focus(); }
  mem.set('ckCur', $('ckCur').value); const keepers = SITES[adding].many ? mine(card) : mine(card).filter(x => x.src !== adding);
  putMine(card, [...keepers, { src: adding, price: Math.round(v * 100) / 100, cur: $('ckCur').value, on }]); $('ckForm').hidden = true; drawCheck();
};
$('ckCancel').onclick = () => { $('ckForm').hidden = true; };
$('compare').onclick = () => { $('ckForm').hidden = true; getRates(); show('check'); drawCheck(); };
$('ckBack').onclick = () => { show('result'); draw(); };

/* The picture to share. Hand-entered prices are labelled as such, so the reader knows. */
function summaryImage(c) {
  const s = summary(c), W = 1080, P = 72, cv = document.createElement('canvas'), q = cv.getContext('2d'), F = (w, z) => { q.font = `${Math.min(w, 700)} ${z}px Cabin,"Gill Sans",system-ui,sans-serif`; };
  const wrap = (t, w) => { const L = ['']; for (const x of t.split(' ')) { const n = (L.at(-1) + ' ' + x).trim(); if (q.measureText(n).width > w && L.at(-1)) L.push(x); else L[L.length - 1] = n; } return L; };
  const photo = shots.get(c.id), PW = photo ? 230 : 0, HW = W - 2 * P - (PW ? PW + 40 : 0) - 100, tint = '#07142e', mark = $('brandMark');
  const paint = real => {
    let y = 0; const put = (t, x, z, w, col, max, gap = 1.3) => { F(w, z); for (const l of wrap(t, max)) { y += z * gap; if (real) { q.fillStyle = col; q.fillText(l, x, y); } } };
    F(800, 72); const names = wrap(c.name, W - 2 * P); y = 64; const top = y;
    if (real) { q.fillStyle = '#fff'; q.fillRect(0, 0, W, cv.height); q.fillStyle = tint; q.fillRect(0, 0, W, paint.head); q.fillStyle = '#0b63f6'; q.fillRect(0, paint.head - 8, W, 8); if (mark?.complete && mark.naturalWidth) { const h = 96; q.drawImage(mark, W - P - (PW ? PW + 36 : 0) - h * .857, 56, h * .857, h); } if (photo) q.drawImage(photo, W - P - PW, 60, PW, PW * photo.height / photo.width); }
    put('Price check', P, 34, 600, '#fff', HW); put(c.name, P, 76, 700, '#fff', HW, 1.08); y += 8; put(cardLine(c), P, 34, 500, '#fff', HW); y = Math.max(y + 44, PW ? 60 + PW * photo.height / photo.width + 48 : 0); paint.head = y;
    y += 26; if (s.head) { put(s.head, P, 120, 800, '#1a181d', W - 2 * P, 1.05); y += 8; } put(s.line, P, 34, 500, '#625d66', W - 2 * P); y += 34;
    for (const x of s.g) {
      if (real) { q.fillStyle = '#e2dde0'; q.fillRect(P, y, W - 2 * P, 2); } y += 12; const y0 = y; F(750, 46); const pw = q.measureText(x.text).width;
      if (real) { q.fillStyle = '#1a181d'; q.fillText(x.text, W - P - pw, y0 + 52); } put(x.name, P, 40, 700, '#1a181d', W - 2 * P - pw - 30); y += 2;
      put(x.detail + (x.auto ? '' : '. Entered by hand.'), P, 30, 400, '#625d66', W - 2 * P); y += 24;
    }
    if (real) { q.fillStyle = '#e2dde0'; q.fillRect(P, y, W - 2 * P, 2); } y += 14;
    const now = new Date(); put(`Made ${now.toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })}. Prices are for ${c.grade ? Grade.name(c.grade) : 'ungraded'} cards.${rates ? ` Converted at 1 USD = ${rates.cad.toFixed(3)} CAD and 1 EUR = ${(rates.cad / rates.eur).toFixed(3)} CAD (${rates.day}).` : ''} An estimate, not an appraisal.`, P, 28, 400, '#625d66', W - 2 * P); y += 56; return y; };
  cv.width = W; cv.height = 100; const h = paint(false); cv.height = Math.ceil(h); paint(true); return cv;
}
$('ckShare').onclick = async () => {
  const b = await new Promise(r => summaryImage(card).toBlob(r, 'image/png')); if (!b) return;
  const f = new File([b], 'price-check.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const r = new FileReader(); r.onload = () => { $('ckImg').src = r.result; $('ckImg').hidden = false; $('ckImg').scrollIntoView({ block: 'center' }); $('ckSum').textContent = 'Press and hold the picture to save or send it.'; }; r.readAsDataURL(b);
};
