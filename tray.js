// The tray under the camera: every card scanned lands here with its price. Trade value turns the tray into an offer.
const saveTray = () => { pools[pool] = tray; const { tray: main, ...rest } = pools; return mem.set('tray', main) && mem.set('pools', rest); }, many = () => tray.reduce((s, c) => s + (c.qty || 1), 0);
const each = c => { const k = kindNow(c); return k ? conv(k.value, k.unit)[0] : null; }; // price of one, in the currency on screen
const cards = n => `${n} ${n === 1 ? 'card' : 'cards'}`;

/* made: a card already opened on its own page, instead of a fresh scan. */
function add(c, grade, face, made) {
  const key = keyOf({ id: c.id, grade, mark: made?.mark }), had = tray.find(x => x !== made && keyOf(x) === key && (!made || condOf(x) === condOf(made))); last = { key, any: c.key || Match.get(c.id)?.key, face, away: false, off: 0, stamp: grade ? 0 : 14 };
  if (had && made) { had.qty = (had.qty || 1) + 1; keep(had); return toast(had, `Now ${had.qty} of ${had.name}`, 'Undo', () => { had.qty--; keep(had); }); }
  if (had) { last.twin = c; navigator.vibrate?.(20); return toast(had, `${had.name} is already in the tray`, 'Add another', () => { if (condTag(had)) return addCopy(had); had.qty = (had.qty || 1) + 1; keep(had); }); }
  const n = made || { id: c.id, name: c.name, set: c.set, num: c.num, total: c.total, kind: 0, ...(grade ? { grade } : {}) }; n.uid = uid(); n.qty = made?.qty || 1;
  last.entry = n; adopt(n); tray.unshift(n); saveTray(); drawTray(true); navigator.vibrate?.(40); toast(n, '', 'Undo', () => { tray = tray.filter(x => x !== n); saveTray(); drawTray(); if (last?.key === key) last.away = true; }); fill(n);
}
/* Another copy of a card that is in the tray in a worse condition: its own line, near mint until told otherwise. */
function addCopy(x) { const n = { ...x, uid: uid(), qty: 1, own: null }; setCond(n, 'NM'); delete n.src; delete n.deal; tray.unshift(n); if (last) last.entry = n; saveTray(); drawTray(true); }
async function fill(c) { c.busy = true; drawTray(); getRates(); try { await priceInto(c); } catch {} delete c.busy; saveTray(); drawTray(); if (told?.c === c) toastText(); if (!$('trade').hidden) drawTrade(); }
let catching = false;
async function catchUp() { if (catching) return; catching = true; for (const c of [...tray]) if (tray.includes(c) && (!c.got || Date.now() - c.got > 432e5)) await fill(c); catching = false; } // prices missed while offline, or half a day old
function undoable(text, act) { pools[pool] = tray; const was = JSON.stringify([pools, saved]); act(); saveTray(); mem.set('cards', saved); drawTray(); toast(null, text, 'Undo', () => { let p; [p, saved] = JSON.parse(was); Object.assign(pools, p); tray = pools[pool]; saveTray(); mem.set('cards', saved); drawTray(); }, 8000); }
function drop(c) { undoable(`${c.name} removed`, () => { tray = tray.filter(x => x !== c); }); if (!$('trade').hidden) drawTrade(); }

let told = null, toastT;
function toastText() { const { c, text } = told; if (!text) { const v = each(c); $('toastText').textContent = `${c.name}${c.grade ? ' ' + Grade.name(c.grade) : ''}${v != null ? '  ' + plainMoney(v) : c.busy ? '' : c.grade && !c.grade.score ? '. Tap it to set the grade' : '. No price yet'}`; } else $('toastText').textContent = text; }
function toast(c, text, act, run, ms = 5000) { told = { c, text }; toastText(); $('toastDo').textContent = act; $('toastDo').onclick = () => { $('toast').hidden = true; told = null; run(); }; $('toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { $('toast').hidden = true; told = null; }, ms); }

const thumbs = new Map(); // the tray's picture elements, kept between redraws so they don't blink
function thumb(c) { const k = c.uid + c.id + (c.image || ''); let i = thumbs.get(k); if (!i) { i = pic(c); i.loading = 'eager'; thumbs.set(k, i); } return i; }
function drawTray(fresh) {
  if (pool !== 'tray') drawPool(); if (!$('dealPage').hidden && !/INPUT|SELECT/.test(document.activeElement?.tagName)) drawDealPage(); // prices that arrive while a deal is open
  const n = many(), sum = tray.reduce((s, c) => s + (each(c) || 0) * (c.qty || 1), 0); $('trayNone').hidden = n > 0; $('trayBar').hidden = $('strip').hidden = !n; if (!n) { thumbs.clear(); return; }
  $('trayCount').textContent = cards(n); $('traySum').textContent = plainMoney(sum);
  $('strip').replaceChildren(...tray.map((c, i) => {
    const b = el('button'), v = each(c), s = el('span', v != null ? plainMoney(v) : c.busy ? '…' : c.grade ? c.grade.score ? 'Set price' : 'Set grade' : c.got ? 'No price' : 'Retry'); if (v == null && !c.busy) s.className = 'todo';
    b.setAttribute('aria-label', `${c.name}, ${s.textContent}`); if (fresh && !i) b.className = 'new'; b.append(thumb(c), s); if (c.qty > 1) { const q = el('b', '×' + c.qty); q.className = 'qty'; b.append(q); } if (c.grade) { const g = el('b', Grade.name(c.grade)); g.className = 'gr'; b.append(g); } else if (condTag(c)) { const g = el('b', condTag(c)); g.className = 'gr'; b.append(g); }
    b.onclick = () => { if (!open()) { guesses = guesses.some(x => x.id === c.id) ? guesses : []; openCard(c, 'tray'); } }; return b;
  })); if (fresh) $('strip').scrollLeft = 0;
}

/* ---------- trade value ---------- */
const RATES = [70, 75, 80, 90], DAVE = 75; let pct = mem.get('pct', 80);
const cents = n => Math.round(n * 100 + 1e-7) / 100, offer = (c, p = pct) => { const v = each(c); return v == null ? null : cents(v * p / 100); }; // for one card
const total = p => tray.reduce((s, c) => s + (offer(c, p) || 0) * (c.qty || 1), 0), rateName = p => p === DAVE ? 'Dave’s Price' : `${p}%`;
function drawTrade(typing) {
  const n = many(), sum = tray.reduce((s, c) => s + (each(c) || 0) * (c.qty || 1), 0), none = tray.filter(c => each(c) == null).length;
  $('trWorth').textContent = plainMoney(sum); $('trCount').textContent = `${code1()} market value of ${cards(n)}`;
  if (!$('trRates').childElementCount) $('trRates').append(...RATES.map(p => { const b = el('button'); b.append(el('span', rateName(p)), el('b')); if (p === DAVE) b.firstChild.append(el('small', '75%')); b.onclick = () => setRate(p); return b; }));
  [...$('trRates').children].forEach((b, i) => { b.lastChild.textContent = plainMoney(total(RATES[i])); b.setAttribute('aria-pressed', RATES[i] === pct); }); // the same buttons are kept, so a tap right after typing isn't lost
  if (typing !== $('trPct')) $('trPct').value = RATES.includes(pct) ? '' : pct; $('trOther').textContent = RATES.includes(pct) ? '' : plainMoney(total(pct));
  $('trNone').hidden = !none; $('trNone').textContent = none ? `${none === 1 ? '1 card has' : none + ' cards have'} no price and count${none === 1 ? 's' : ''} as zero. Type a price below.` : '';
  $('trBuy').textContent = `Bought for ${plainMoney(total(pct))}`; $('trBuy').disabled = $('trSave').disabled = $('trShare').disabled = !n; $('trCredit').hidden = !tray.some(c => kindNow(c)?.from === 'PokeInvest');
  if (typing) return document.querySelectorAll('#trRows li').forEach(li => { const c = tray.find(x => x.uid === li.dataset.u); if (c) li.querySelector('.off').textContent = offerText(c); });
  $('trRows').replaceChildren(...tray.map(c => {
    const li = el('li'), who = el('div'), open = el('button'), v = each(c), price = el('input'), q = el('div'), off = el('b', offerText(c)); li.dataset.u = c.uid; open.className = 'thumb'; open.setAttribute('aria-label', 'Open ' + c.name); open.append(pic(c)); open.onclick = () => { guesses = []; openCard(c, 'trade'); };
    who.append(el('strong', c.name), el('small', [c.set, fullNo(c)].filter(Boolean).join(' ')));
    if (c.grade) who.append(el('small', c.grade.score ? Grade.name(c.grade) : c.grade.by + ', grade not set')); else if (c.kinds?.length > 1) { const s = el('select'); s.setAttribute('aria-label', 'Finish of ' + c.name); c.kinds.forEach((k, i) => s.append(new Option(k.label, i, false, i === c.kind))); s.onchange = () => { c.kind = +s.value; if (c.kinds[c.kind].stamp) c.mark = 1; else delete c.mark; c.own = null; keep(c); }; who.append(s); } if (!c.grade) who.append(condPick(c, () => keep(c)));
    price.inputMode = 'decimal'; price.autocomplete = 'off'; price.placeholder = '0.00'; price.value = v == null ? '' : v.toFixed(2); price.setAttribute('aria-label', 'Price of ' + c.name); price.oninput = () => { const x = amount(price.value); c.own = valid(x) && x > 0 ? { value: x, unit: code1() } : null; saveTray(); drawTrade(price); }; price.onchange = () => { drawTray(); };
    const mk = (t, l, f) => { const b = el('button', t); b.setAttribute('aria-label', l); b.onclick = f; return b; }; q.className = 'step'; q.append(mk('−', 'One less ' + c.name, () => (c.qty || 1) > 1 ? step(c, -1) : drop(c)), el('span', c.qty || 1), mk('+', 'One more ' + c.name, () => step(c, 1))); off.className = 'off';
    const box = el('label'); box.append(el('small', code1()), price); li.append(open, who, box, q, off); return li;
  }));
}
const offerText = c => { const o = offer(c); return o == null ? 'No price' : plainMoney(o * (c.qty || 1)); };
function setRate(p) { pct = p; mem.set('pct', p); $('trPct').value = ''; drawTrade($('trRates')); }
$('trPct').oninput = () => { const v = amount($('trPct').value); if (v > 0 && v <= 200) { pct = v; mem.set('pct', v); } drawTrade($('trPct')); };
$('toTrade').onclick = () => { getRates(); show('trade'); drawTrade(); catchUp(); };
/* Moves the tray into My cards. paid: also records what was paid, so profit shows there. */
function keepAll(paid) {
  const n = many(), text = paid ? `${cards(n)} bought for ${plainMoney(total(pct))}` : `${cards(n)} saved to My cards`;
  undoable(text, () => {
    for (const c of tray) {
      const o = paid ? offer(c) : null, deal = { ...c.deal, ...(o != null ? { paid: o, cur: code1() } : {}) }, label = x => x.kinds?.[x.kind]?.label || '', had = saved.find(x => keyOf(x) === keyOf(c) && label(x) === label(c) && condOf(x) === condOf(c));
      if (had) { const a = had.qty || 1, b = c.qty || 1, p = dealOf(had).paid; if (deal.paid != null && p != null) had.deal = { ...had.deal, paid: cents((p * a + conv(deal.paid, deal.cur)[0] * b) / (a + b)), cur: code1() }; else if (deal.paid != null && had.deal?.paid == null) had.deal = { ...had.deal, paid: deal.paid, cur: deal.cur }; had.qty = a + b; }
      else saved.unshift({ ...c, deal, at: Date.now() });
    } tray = [];
  }); show(null);
}
$('trBuy').onclick = () => keepAll(true); $('trSave').onclick = () => keepAll(false);
/* Wipes the tray in one tap, ready for the next trade. My cards isn't touched, and Undo brings it back. */
const reset = () => { const n = many(); if (!n) return; undoable(`${cards(n)} cleared`, () => { tray = []; }); fresh(); };
$('reset').onclick = reset;
/* Empties My cards. Asks for a second tap, because what was paid goes too. */
let calmT; const calm = () => { clearTimeout(calmT); $('wipe').className = ''; $('wipe').textContent = 'Reset all'; };
$('wipe').onclick = () => {
  const n = saved.reduce((s, c) => s + (c.qty || 1), 0); if ($('wipe').className !== 'sure') { $('wipe').className = 'sure'; $('wipe').textContent = `Tap again to delete ${cards(n)}`; calmT = setTimeout(calm, 5000); return; }
  calm(); undoable(`${cards(n)} deleted`, () => { saved = []; }); show(null);
}; $('trClear').onclick = () => { reset(); show(null); };
$('trShare').onclick = async () => {
  const lines = tray.map(c => { const v = each(c), o = offer(c), q = c.qty || 1, k = c.grade ? Grade.name(c.grade) : [c.kinds?.length > 1 ? c.kinds[c.kind].label : '', condTag(c)].filter(Boolean).join(', '); return `${q > 1 ? q + ' × ' : ''}${[c.name, fullNo(c), k].filter(Boolean).join(' ')}: ${v == null ? 'no price' : `${plainMoney(o * q)} (market ${plainMoney(v * q)})`}`; });
  const text = [`${pct === DAVE ? 'Dave’s Price (75%)' : `Offer at ${pct}% of market`}: ${plainMoney(total(pct))} ${code1()} for ${cards(many())}`, '', ...lines, '', `Market prices checked ${new Date().toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}.`].join('\n');
  if (navigator.share) try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text); $('trMsg').textContent = 'Offer copied.'; } catch { $('trMsg').textContent = 'Couldn’t share it from this browser.'; }
};

/* ---------- graded prices ---------- */
let piKey = mem.get('pikey', ''); const graded = new Map(); // answers this session, by product
const same = (a, b) => { const w = s => String(s).toLowerCase().split(/[^a-z0-9.]+/).filter(Boolean).sort().join(' '); return w(a) === w(b); };
/* Looks up what this grade sells for. Returns a message when there is no price. */
async function gradedInto(c, again) { // needs the card's TCGplayer number, which comes with its market price
  const name = Grade.name(c.grade), pid = c.kinds?.[c.kind]?.pid ?? null; if (c.own) return ''; if (!canAsk()) return `No price for ${name} yet. Type one below, or turn on automatic graded prices.`; if (!pid) { c.gp = null; return `No graded sales are linked to this card. Check eBay sold, then type a price.`; }
  let d = !again && graded.get(pid); if (!d) { const r = await ask1('prices/' + encodeURIComponent(pid)); if (!r?.ok) return r?.status === 401 ? 'PokeInvest didn’t accept your key. Check it below.' : r?.status === 429 ? 'You’ve used this month’s free graded lookups.' : r?.status === 404 ? `No ${name} sales found for this card.` : 'Couldn’t reach the graded price feed.'; d = await r.json(); graded.set(pid, d); }
  const g = (d.graded || []).find(x => x.grader === c.grade.by && same(x.grade, c.grade.score)); if (!good(g?.median_usd)) { c.gp = null; return `No recent ${name} sales for this card. Check eBay sold, then type a price.`; }
  c.gp = { for: name, pid, label: name, value: g.median_usd, unit: 'USD', from: 'PokeInvest', exact: true, detail: g.basis === 'last' || g.sales === 1 ? `Last ${name} sale only${g.newest_sale?.date ? ', ' + g.newest_sale.date : ''}.` : `Middle of ${g.sales} ${name} sales${g.window_days ? ` over ${g.window_days} days` : ''}.` }; return '';
}
function drawGrade() {
  const c = card, g = c.grade; $('gradeBy').value = g?.by || ''; const list = g ? Grade.CHOICES[g.by] : []; $('gradeNo').hidden = !g; $('gradeNo').replaceChildren(new Option('Grade?', ''), ...[...list, ...(g?.score && !list.includes(g.score) ? [g.score] : [])].map(x => new Option(x, x))); $('gradeNo').value = g?.score || '';
  if (document.activeElement !== $('own')) $('own').value = c.own ? conv(c.own.value, c.own.unit)[0].toFixed(2) : ''; $('keyBox').hidden = !g && !$('histBox').open; $('keyState').textContent = canAsk() ? 'On' : 'Off'; if (document.activeElement !== $('piKey')) $('piKey').value = piKey;
}
const regrade = g => { card.grade = g; card.gp = card.own = null; if (!g) delete card.grade; keep(card); price(); };
$('gradeBy').onchange = () => { const v = $('gradeBy').value; regrade(v ? { by: v, score: '' } : null); };
$('gradeNo').onchange = () => regrade({ ...card.grade, score: $('gradeNo').value });
$('own').oninput = () => { const v = amount($('own').value); card.own = valid(v) && v > 0 ? { value: v, unit: code1() } : null; keep(card); draw(); };
$('whyDo').onclick = () => { $('keyBox').open = true; $('keyBox').scrollIntoView({ block: 'center', behavior: 'smooth' }); };
$('keySave').onclick = () => { piKey = $('piKey').value.trim(); mem.set('pikey', piKey); graded.clear(); histFor = ''; $('piKey').blur(); $('result').scrollTop = 0; price(); if (piKey) for (const c of tray) if (c !== card && c.grade?.score && !kindNow(c)) fill(c); };
