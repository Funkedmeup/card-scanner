// Condition pricing and the price graph.
const HELPER = 'https://card-scanner.joshrrolson.workers.dev'; // address of the shared price helper (see helper/README.md), or '' while there is none
const canAsk = () => !!(piKey || HELPER), ask1 = path => fetch(...(piKey ? ['https://www.pokeinvest.io/api/' + path, { headers: { 'X-API-Key': piKey } }] : [HELPER + '/' + path])).catch(() => null); // a phone's own key goes first
/* ---------- condition ---------- */
// Market prices are for near mint cards. Other conditions are a percentage of that, set by the person using the app.
const CONDS = [['NM', 'Near mint', 100], ['LP', 'Lightly played', 85], ['MP', 'Moderately played', 70], ['HP', 'Heavily played', 50], ['DMG', 'Damaged', 35]];
let condPct = { ...Object.fromEntries(CONDS.map(c => [c[0], c[2]])), ...mem.get('condPct', {}) };
const condOf = c => c.grade ? 'NM' : c.cond || CONDS.find(x => x[1] === c.deal?.cond)?.[0] || 'NM', condName = k => CONDS.find(x => x[0] === k)[1], condTag = c => condOf(c) === 'NM' ? '' : condOf(c);
for (const c of [...saved, ...Object.values(pools).flat()]) if (c.deal?.cond) { const k = condOf(c); delete c.deal.cond; if (k !== 'NM') c.cond = k; } // where older versions kept it
function setCond(c, k) { if (k === 'NM') delete c.cond; else c.cond = k; if (c.deal?.cond) delete c.deal.cond; c.own = null; }
/* The near mint price k, brought down to the condition of card c. */
function worn(c, k) { const t = condOf(c); return !k || t === 'NM' ? k : { ...k, value: k.value * condPct[t] / 100, nm: k.value, low: null, mid: null, cond: t }; }
function condPick(c, done) { const s = el('select'); s.className = 'cd'; s.setAttribute('aria-label', 'Condition of ' + c.name); CONDS.forEach(([k, n]) => s.append(new Option(k === 'NM' ? n : `${n}, ${condPct[k]}%`, k, false, k === condOf(c)))); s.onchange = () => { setCond(c, s.value); done(); }; return s; }
function drawCond() {
  const c = card, now = condOf(c), base = c.grade ? null : c.kinds?.[c.kind]; $('condBox').hidden = !!c.grade;
  $('conds').replaceChildren(...CONDS.map(([k, n]) => { const b = el('button', k); b.append(el('span', base ? money(base.value * condPct[k] / 100, base.unit) : condPct[k] + '%')); b.setAttribute('aria-pressed', k === now); b.setAttribute('aria-label', n); b.onclick = () => { setCond(c, k); keep(c); draw(); if (k !== 'NM' && k !== 'DMG') realSales(c); }; return b; }));
  $('condName').textContent = condName(now) + (now === 'NM' ? '' : `, ${condPct[now]}% of near mint`);
  for (const [k] of CONDS.slice(1)) { const i = $('cp' + k); if (document.activeElement !== i) i.value = condPct[k]; }
  // What copies in this condition really sold for, when the graded feed has been asked about this card.
  const d = base?.pid && graded.get(base.pid), r = d?.ungraded?.by_condition?.[{ NM: 'near_mint', LP: 'lightly_played', MP: 'moderately_played', HP: 'heavily_played' }[now]]; $('condReal').hidden = !(good(r?.median_usd));
  if (good(r?.median_usd)) $('condReal').textContent = `Recent ${condName(now).toLowerCase()} sales: about ${money(r.median_usd, 'USD')}, from ${r.sales} sold${r.window_days ? ` in ${r.window_days} days` : ''}.${mixed(c) ? ' May be another finish of this card.' : ''}`;
}
/* Asks the graded feed, once per card and session, what worn copies went for. Only shown next to the price, never used in its place. */
async function realSales(c) { const pid = c.kinds?.[c.kind]?.pid; if (!canAsk() || !pid || graded.has(pid)) return; const r = await ask1('prices/' + encodeURIComponent(pid)); if (!r?.ok) return; graded.set(pid, await r.json()); if (card === c && !$('result').hidden) drawCond(); }
const mixed = c => { const p = c.kinds?.[c.kind]?.pid; return !!p && c.kinds.filter(k => k.pid === p).length > 1; }; // finishes that share one product number in the feed
for (const [k] of CONDS.slice(1)) $('cp' + k).oninput = () => { const v = amount($('cp' + k).value); if (!(v > 0 && v <= 100)) return; condPct[k] = v; mem.set('condPct', condPct); draw(); drawTray(); };

/* ---------- price graph ---------- */
const SPANS = [['1M', 30, 'month'], ['3M', 91, '3 months'], ['6M', 182, '6 months'], ['1Y', 365, 'year']], DAY = 864e5; let span = mem.get('span', '6M'), hist = mem.get('hist', {}), histFor = '', shown = [];
const histKey = c => c.grade ? Grade.name(c.grade) : 'RAW', isoDay = t => new Date(t).toISOString().slice(0, 10);
/* Every sale price the feed has for this card, by grade, looked up at most once a day. Only the last 400 days are kept. */
async function history1(c) {
  const pid = c.kinds?.[c.kind]?.pid; if (!pid) return { msg: 'No sales history is linked to this card.' }; const g = histKey(c), had = hist[pid]; if (had && Date.now() - had.at < DAY) return { list: find1(had.g, g) };
  const r = await ask1('price-history/' + encodeURIComponent(pid));
  if (!r?.ok) return had ? { list: find1(had.g, g), old: had.at } : { msg: r?.status === 401 ? 'PokeInvest didn’t accept your key. Check it below.' : r?.status === 429 ? 'You’ve used this month’s free lookups.' : r?.status === 404 ? 'No sales history for this card yet.' : 'Couldn’t reach the price history. Check your connection.', retry: !r || r.status >= 500 };
  const d = await r.json(), from = isoDay(Date.now() - 400 * DAY), out = {};
  for (const [name, l] of Object.entries(d.grades || {})) { const a = (Array.isArray(l) ? l : []).filter(p => good(p?.price_usd) && /^\d{4}-\d\d-\d\d/.test(p.date)).map(p => [p.date.slice(0, 10), p.price_usd, p.sales || 0]).sort((x, y) => x[0] < y[0] ? -1 : 1), i = a.findLastIndex(p => p[0] < from); if (a.length) out[name] = a.slice(Math.max(0, i)); }
  hist[pid] = { at: Date.now(), g: out }; for (const k of Object.keys(hist).sort((a, b) => hist[b].at - hist[a].at).slice(30)) delete hist[k]; if (!mem.set('hist', hist)) { hist = { [pid]: hist[pid] }; mem.set('hist', hist); } return { list: find1(out, g) };
}
const find1 = (g, name) => g[Object.keys(g).find(k => same(k, name))] || [];
/* The part of a history inside the last n days. A price holds until the next one is written, so the line starts from the price in force that day and runs to today. */
function slice1(list, n, now = Date.now()) {
  const start = now - n * DAY, pts = list.map(p => ({ t: Date.parse(p[0] + 'T12:00:00Z'), v: p[1], n: p[2] })).filter(p => p.t <= now), i = pts.findLastIndex(p => p.t <= start), out = pts.slice(i + 1); if (i >= 0) out.unshift({ ...pts[i], t: start }); if (out.length) out.push({ ...out.at(-1), t: now }); return out;
}
async function drawHist() {
  const c = card, box = $('histBox'), on = box.open, id = c.uid + c.kind + histKey(c); if (!on) { histFor = ''; return; }
  const say = (t, key) => { $('histMsg').textContent = t; $('histMsg').hidden = !t; $('histKey').hidden = !key; $('histIn').hidden = true; }; if (!canAsk()) { histFor = ''; return say('The graph needs a free PokeInvest key. You add it once.', true); } if (!c.kinds) return say('Loading…'); if (c.grade && !c.grade.score) return say('Pick the grade to see its history.');
  if (histFor !== id) { histFor = id; say('Loading…'); const a = await history1(c).catch(() => ({ msg: 'Couldn’t read the price history.', retry: true })); if (card !== c || histFor !== id) return; if (a.retry) histFor = ''; shown = a.list || []; if (!shown.length) return say(a.msg || `No ${c.grade ? histKey(c) : 'ungraded'} sales history for this card yet.`, /key/.test(a.msg || '')); }
  if (!shown.length) return; say(''); const [, n, word] = SPANS.find(s => s[0] === span) || SPANS[2], pts = slice1(shown, n).map(p => ({ ...p, v: conv(p.v, 'USD')[0] })); $('histIn').hidden = false;
  $('spans').replaceChildren(...SPANS.map(s => { const b = el('button', s[0]); b.setAttribute('aria-pressed', s[0] === span); b.onclick = () => { span = s[0]; mem.set('span', span); drawHist(); }; return b; }));
  const a = pts[0], z = pts.at(-1), up = z.v - a.v, pc = Math.round(up / a.v * 100), day = t => new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' }), late = a.t > Date.now() - (n - 3) * DAY, lo = Math.min(...pts.map(p => p.v)), hi = Math.max(...pts.map(p => p.v));
  const rest = () => { $('histNow').textContent = plainMoney(z.v); $('histUp').textContent = Math.abs(up) < .005 ? 'No change' : `${up < 0 ? '−' : '+'}${plainMoney(Math.abs(up))} (${Math.abs(pc)}%) ${late ? 'since ' + day(a.t) : 'over the last ' + word}`; $('histUp').className = Math.abs(up) < .005 ? '' : up < 0 ? 'down' : 'up'; $('histDot').setAttribute('visibility', 'hidden'); $('histRule').setAttribute('visibility', 'hidden'); };
  const W = 340, H = 150, T = 10, B = 8, t0 = Date.now() - n * DAY, pad = (hi - lo) * .08 || hi * .1, y0 = Math.max(0, lo - pad), y1 = hi + pad, X = t => Math.max(0, (t - t0) / (Date.now() - t0)) * W, Y = v => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B), path = pts.map((p, i) => (i ? 'L' : 'M') + X(p.t).toFixed(1) + ' ' + Y(p.v).toFixed(1)).join('');
  $('histLine').setAttribute('d', path); $('histHi').textContent = `High ${plainMoney(hi)}`; $('histLo').textContent = `Low ${plainMoney(lo)}`; $('histFrom').textContent = day(t0); $('histSvg').setAttribute('aria-label', `Price over the last ${word}: from ${plainMoney(a.v)} to ${plainMoney(z.v)}, low ${plainMoney(lo)}, high ${plainMoney(hi)}`);
  $('histWhat').textContent = `Typical ${c.grade ? histKey(c) : 'ungraded'} sale price${c.grade ? '' : ', any condition, so it can differ from the market price above'}.${mixed(c) ? ' May be another finish of this card.' : ''}${code1() === 'CAD' ? ' In CAD at today’s exchange rate.' : ''}`;
  const at = e => { const r = $('histSvg').getBoundingClientRect(), x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), t = t0 + x * (Date.now() - t0); if (t < a.t) return rest(); let i = pts.findLastIndex(p => p.t <= t); i = Math.max(0, Math.min(i, pts.length - 2)); const p = pts[i], q = pts[i + 1], near = q && i + 1 < pts.length - 1 && q.t - t < t - p.t ? q : p; $('histNow').textContent = plainMoney(near.v); $('histUp').className = ''; $('histUp').textContent = `${day(near.t)}${near.n ? `, ${near.n} ${near.n === 1 ? 'sale' : 'sales'}` : ''}`; for (const [k, v] of [['cx', X(near.t)], ['cy', Y(near.v)], ['visibility', 'visible']]) $('histDot').setAttribute(k, v); for (const [k, v] of [['x1', X(near.t)], ['x2', X(near.t)], ['visibility', 'visible']]) $('histRule').setAttribute(k, v); };
  const s = $('histSvg'); s.onpointerdown = s.onpointermove = at; s.onpointerleave = s.onpointerup = s.onpointercancel = rest; rest();
}
$('histBox').open = mem.get('histOpen', false); $('histBox').addEventListener('toggle', () => { mem.set('histOpen', $('histBox').open); if (card && !$('result').hidden) drawHist(); });
$('histSvg').addEventListener('touchstart', e => e.stopPropagation(), { passive: true }); // so a drag along the graph never closes the page
$('histKey').onclick = () => { $('keyBox').hidden = false; $('whyDo').click(); };
