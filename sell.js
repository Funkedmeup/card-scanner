// Profit on a card, and a ready-to-post listing.
let fees = mem.get('fees', { pct: null, ship: null, cur: 'CAD' });
/* All amounts in the currency on screen; null where a figure is missing. */
function dealOf(c) {
  const k = kindNow(c); if (!k) return { qty: c.qty || 1 }; const [market, code] = conv(k.value, k.unit), into = (v, u) => { if (v == null) return null; const [a, x] = conv(v, u); return x === code ? a : null; };
  const paid = into(c.deal?.paid, c.deal?.cur), ship = into(fees.ship, fees.cur) || 0, cost = market * (fees.pct || 0) / 100 + ship;
  return { market, code, paid, cost, qty: c.qty || 1, net: paid == null ? null : market - cost - paid };
}
const signed = n => (n < 0 ? '−' : '+') + plainMoney(Math.abs(n));
function drawDeal(typing) {
  const c = card, d = dealOf(c), put = (i, v) => { if ($(i) !== typing) $(i).value = v; };
  $('cond').value = c.deal?.cond || 'Near mint'; put('paid', d.paid == null ? '' : d.paid.toFixed(2)); put('fee', fees.pct ?? ''); const s = fees.ship == null ? null : conv(fees.ship, fees.cur)[0]; put('ship', s == null ? '' : s.toFixed(2));
  const p = $('profit'); p.className = d.net == null ? 'none' : d.net < 0 ? 'down' : 'up'; p.textContent = d.net == null ? 'Enter what you paid' : signed(d.net);
  if (!c.grade && c.deal?.cond && c.deal.cond !== 'Near mint' && d.market) { p.className = d.net < 0 ? 'down' : ''; p.textContent = d.net == null ? p.textContent : signed(d.net) + ' at most'; }
  $('costs').querySelector('summary').textContent = d.cost ? `Selling costs, ${plainMoney(d.cost)}` : 'Selling costs';
}
const valid = v => v != null && v >= 0 && v < 1e7;
const code1 = () => conv(1, 'USD')[1];
$('cond').onchange = () => { card.deal = { ...card.deal, cond: $('cond').value }; keep(card); drawDeal(); };
$('paid').oninput = () => { const v = amount($('paid').value); card.deal = { ...card.deal, paid: valid(v) ? v : null, cur: code1() }; keep(card); drawDeal($('paid')); };
$('fee').oninput = () => { const v = amount($('fee').value); fees.pct = v != null && v >= 0 && v <= 100 ? v : null; mem.set('fees', fees); drawDeal($('fee')); };
$('ship').oninput = () => { const v = amount($('ship').value); fees.ship = valid(v) ? v : null; fees.cur = code1(); mem.set('fees', fees); drawDeal($('ship')); };

/* ---------- listing ---------- */
let pics = [], touched = false;
const cardNo = c => fullNo(c);
const kindOf = c => { const l = c.kinds?.[c.kind]?.label || ''; return l === 'Normal' ? '' : l; };
function describe() {
  const c = card; return [`${c.name} ${cardNo(c)} from ${c.set}${kindOf(c) ? `, ${kindOf(c).toLowerCase()}` : ''}.`, `${c.grade ? `Graded ${Grade.name(c.grade)}${c.grade.cert ? `, certificate ${c.grade.cert}` : ''}` : `Condition: ${c.deal?.cond || 'Near mint'}, ungraded`}. Please look at the photos before buying.`, `${$('slShip').value}.`].join('\n');
}
$('list1').onclick = () => {
  const c = card, k = kindNow(c); const parts = ['Pokémon', c.name, cardNo(c), c.set, kindOf(c), c.grade ? Grade.name(c.grade) : c.deal?.cond || 'Near mint']; while (parts.filter(Boolean).join(' ').length > 80 && parts.length > 3) parts.splice(parts.length > 4 ? 3 : parts.length - 1, 1);
  $('slTitle').value = parts.filter(Boolean).join(' ').slice(0, 80); touched = false; $('slText').value = describe(); $('slPrice').value = k ? conv(k.value, k.unit)[0].toFixed(2) : ''; $('slMsg').textContent = '';
  pics = []; const s = shots.get(c.id); show('sell'); count(); drawPics(); if (s) s.toBlob(b => { if (b && card === c) { pics.unshift(new File([b], 'card.jpg', { type: 'image/jpeg' })); drawPics(); } }, 'image/jpeg', .92);
};
const count = () => { $('slLen').textContent = `${$('slTitle').value.length} of 80`; };
$('slTitle').oninput = count; $('slText').oninput = () => { touched = true; }; $('slShip').onchange = () => { if (!touched) $('slText').value = describe(); };
let urls = [];
function drawPics() {
  urls.forEach(u => URL.revokeObjectURL(u)); urls = []; const add = el('button', pics.length ? 'Add photo' : 'Add a photo'); add.onclick = () => $('slFile').click();
  $('slPics').replaceChildren(...pics.map((f, i) => { const d = el('div'), m = el('img'), x = el('button', 'Remove'), u = URL.createObjectURL(f); urls.push(u); m.src = u; m.alt = 'Listing photo ' + (i + 1); x.onclick = () => { pics.splice(i, 1); drawPics(); }; d.append(m, x); return d; }), add);
}
$('slFile').onchange = e => { pics.push(...e.target.files); e.target.value = ''; drawPics(); };
const copy = async (t, what) => { try { await navigator.clipboard.writeText(t); $('slMsg').textContent = what + ' copied.'; } catch { $('slMsg').textContent = 'Couldn’t copy. Press and hold the text to copy it.'; } };
$('slCopyT').onclick = () => copy($('slTitle').value, 'Title'); $('slCopyD').onclick = () => copy($('slText').value, 'Description');
$('slShare').onclick = async () => {
  const v = amount($('slPrice').value); if (!(v > 0)) { $('slMsg').textContent = 'Enter a price first.'; return $('slPrice').focus(); }
  const text = `${$('slTitle').value}\n${plainMoney(v)} ${code1()}\n\n${$('slText').value}`, d = { text }; if (pics.length && navigator.canShare?.({ files: pics, text })) d.files = pics;
  if (navigator.share) { try { await navigator.share(d); return; } catch (e) { if (e.name === 'AbortError') return; } } copy(text, 'Listing');
};
$('slBack').onclick = () => { show('result'); draw(); };
