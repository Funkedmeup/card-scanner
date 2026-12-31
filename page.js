// Binder page: reads one card per box, then puts a price tag on each.
const SHAPES = [[3, 3], [2, 2], [4, 3], [1, 2]]; // columns, rows
let shape = mem.get('shape', 0), cells = [], view = null, run = 0, crew = null;
if (!SHAPES[shape]) shape = 0;

function layGrid() {
  const [c, r] = SHAPES[shape], W = innerWidth - 20, H = innerHeight * .66, w = Math.min(W, H * (c * 63) / (r * 88));
  for (const g of [$('grid'), $('grid2')]) { g.style.width = w + 'px'; g.style.height = w * (r * 88) / (c * 63) + 'px'; g.style.gridTemplate = `repeat(${r},minmax(0,1fr)) / repeat(${c},minmax(0,1fr))`; g.replaceChildren(...Array.from({ length: c * r }, () => el('i'))); }
  $('pgShape').textContent = `${c} × ${r}`; $('pgShape').setAttribute('aria-label', `Page layout, ${c} across by ${r} down. Tap to change`);
}
const boxes = g => [...g.children].map(i => { const b = i.getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; });

/* The picture on screen: view.k is screen pixels per picture pixel. */
function place() { const c = $('still'); c.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.k})`; }
function openPage(c, k, x, y, fitting) {
  const s = $('still'); s.width = c.width; s.height = c.height; s.getContext('2d').drawImage(c, 0, 0);
  view = { k, x, y, min: k }; cells = []; $('tags').replaceChildren(); pageOpen = true; $('page').hidden = false; place();
  $('grid2').hidden = !fitting; $('pgFit').hidden = !fitting; $('pgZoom').value = 1; $('pgSum').hidden = $('pgTip').hidden = true; $('pgShape').hidden = !fitting;
  $('pgGo').textContent = fitting ? 'Read this page' : 'Scan another page'; $('pgGo').dataset.fit = fitting ? 1 : ''; layGrid();
}
function closePage() { run++; pageOpen = false; $('page').hidden = true; cells = []; $('still').width = $('still').height = 1; show(null); }
function snapPage() {
  const v = $('video'), W = v.videoWidth, H = v.videoHeight; if (!W) return hint('The camera is still starting');
  const s = Math.max(innerWidth / W, innerHeight / H), w = Math.min(W, Math.round(innerWidth / s)), h = Math.min(H, Math.round(innerHeight / s)), c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').drawImage(v, Math.round((W - w) / 2), Math.round((H - h) / 2), w, h, 0, 0, c.width, c.height);
  layGrid(); const at = boxes($('grid')); openPage(c, s, 0, 0, false); readPage(at);
}
function fitPhoto(c) { const k = Math.max(innerWidth / c.width, innerHeight * .66 / c.height); openPage(c, k, (innerWidth - c.width * k) / 2, innerHeight * .44 - c.height * k / 2, true); view.min = Math.min(innerWidth / c.width, k) * .8; $('pgZoom').min = view.min / k; view.base = k; }
function zoom(k, cx = innerWidth / 2, cy = innerHeight * .44) { k = Math.max(view.min, Math.min(view.base * 5, k)); view.x = cx - (cx - view.x) * k / view.k; view.y = cy - (cy - view.y) * k / view.k; view.k = k; $('pgZoom').value = k / view.base; place(); }
const touch = new Map(); let spread = 0;
$('page').addEventListener('pointerdown', e => { if (!$('pgGo').dataset.fit || e.target.closest('button,input')) return; touch.set(e.pointerId, [e.clientX, e.clientY]); spread = 0; $('page').setPointerCapture(e.pointerId); });
$('page').addEventListener('pointermove', e => {
  const p = touch.get(e.pointerId); if (!p) return; const q = [e.clientX, e.clientY]; touch.set(e.pointerId, q);
  view.x += (q[0] - p[0]) / touch.size; view.y += (q[1] - p[1]) / touch.size;
  if (touch.size === 2) { const [a, b] = [...touch.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (spread) zoom(view.k * d / spread, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); spread = d; }
  place();
});
for (const n of ['pointerup', 'pointercancel']) $('page').addEventListener(n, e => { touch.delete(e.pointerId); spread = 0; });
$('pgZoom').oninput = () => zoom($('pgZoom').value * view.base);
$('pgShape').onclick = () => { shape = (shape + 1) % SHAPES.length; mem.set('shape', shape); layGrid(); };
$('pgClose').onclick = closePage;
$('pgGo').onclick = () => { if (!$('pgGo').dataset.fit) return closePage(); const at = boxes($('grid2')); $('grid2').hidden = $('pgFit').hidden = $('pgShape').hidden = true; $('pgGo').dataset.fit = ''; $('pgGo').textContent = 'Scan another page'; readPage(at); };

/* Find the card's own edges near its box, so a slightly crooked page still reads. */
const E = document.createElement('canvas'); E.width = 100; E.height = 140; const ex = E.getContext('2d', { willReadFrequently: true });
function edge(src, [x, y, w, h]) {
  const X = x - w * .125, Y = y - h * .125, W = w * 1.25, H = h * 1.25; ex.fillStyle = '#000'; ex.fillRect(0, 0, 100, 140); ex.drawImage(src, X, Y, W, H, 0, 0, 100, 140);
  const d = ex.getImageData(0, 0, 100, 140).data, g = (i, j) => d[(j * 100 + i) * 4] * .3 + d[(j * 100 + i) * 4 + 1] * .59 + d[(j * 100 + i) * 4 + 2] * .11;
  const peaks = (n, from, to, f) => { const a = []; for (let p = from; p <= to; p++) a.push([p, f(p)]); return a.sort((q, r) => r[1] - q[1]).slice(0, n); };
  const col = p => { let s = 0; for (let j = 24; j < 116; j += 2) s += Math.abs(g(p + 1, j) - g(p - 1, j)); return s / 46; }, row = p => { let s = 0; for (let i = 18; i < 82; i += 2) s += Math.abs(g(i, p + 1) - g(i, p - 1)); return s / 32; };
  let best = null;
  for (const l of peaks(5, 1, 20, col)) for (const r of peaks(5, 79, 98, col)) for (const t of peaks(5, 1, 28, row)) for (const b of peaks(5, 111, 138, row)) {
    const cw = (r[0] - l[0]) / 100 * W, ch = (b[0] - t[0]) / 140 * H, off = Math.abs(cw / ch - 63 / 88) / (63 / 88); if (off > .07 || cw < w * .8 || cw > w * 1.08) continue;
    // Strong edges, true card shape, close to the box's middle; bigger only up to the box's own size, or it would take in a neighbour.
    const far = Math.hypot((l[0] + r[0]) / 2 - 49.5, ((t[0] + b[0]) / 2 - 69.5) / 1.4), s = Math.min(l[1], 90) + Math.min(r[1], 90) + Math.min(t[1], 90) + Math.min(b[1], 90) - off * 500 - far * 5 + Math.min(cw / w, 1) * 60 - Math.max(0, cw / w - 1) * 900; if (!best || s > best[0]) best = [s, [X + l[0] / 100 * W, Y + t[0] / 140 * H, cw, ch]];
  }
  return best && best[0] > 90 ? best[1] : [x, y, w, h];
}
async function readBox(w, src, [x, y, bw, bh]) {
  const t = async (l, a, r, b, tall, m, only = '') => { await w.setParameters({ tessedit_pageseg_mode: m, tessedit_char_whitelist: only }); return (await w.recognize(strip(src, [x + bw * l, y + bh * a, bw * (r - l), bh * (b - a)], tall))).data.text; };
  const N = '0123456789/', top = await t(.02, .01, .88, .14, 190, '6');
  // The number is bottom left on newer cards and bottom right on older ones. Digits-only reads the small print best.
  let foot = await t(.02, .9, .5, 1, 200, '7', N) + '\n' + await t(.5, .9, .98, 1, 200, '7', N), m = Match.rank(top, foot); if (m.sure) return m;
  foot += '\n' + await t(.02, .9, .5, 1, 200, '6') + '\n' + await t(.5, .9, .98, 1, 200, '6'); m = Match.rank(top, foot); if (m.sure) return m;
  foot += '\n' + await t(.02, .92, .5, .975, 110, '7', N) + '\n' + await t(.5, .92, .98, .975, 110, '7', N); m = Match.rank(top, foot); if (m.sure) return m;
  return Match.rank(top + ' ' + await t(0, 0, 1, .17, 230, '11'), foot);
}
async function readPage(at) {
  const my = ++run, src = $('still'); getRates();
  cells = at.map(b => { const p = [(b[0] - view.x) / view.k, (b[1] - view.y) / view.k, b[2] / view.k, b[3] / view.k]; return { box: edge(src, p), state: 'wait' }; }); tags();
  try {
    await ready; crew ??= Promise.all([getReader(), makeReader()]).catch(e => { crew = null; throw e; }); const team = await crew, todo = [...cells];
    await Promise.all(team.map(async w => { for (let c; my === run && (c = todo.shift());) { const m = await readBox(w, src, c.box); if (my !== run) return; c.list = m.list; if (m.sure) settle(c, m.list[0], my); else c.state = 'ask'; tags(); } }));
  } catch (e) { console.warn('page', e); if (my === run) { for (const c of cells) if (c.state === 'wait') c.state = 'ask'; tags(); $('pgSum').textContent = 'Card reading didn’t start. Check your connection and try again.'; } }
}
function cut(b) { const c = document.createElement('canvas'), k = Math.min(1, 1600 / b[3]), m = .03; c.width = b[2] * (1 + 2 * m) * k; c.height = b[3] * (1 + 2 * m) * k; c.getContext('2d').drawImage($('still'), b[0] - b[2] * m, b[1] - b[3] * m, b[2] * (1 + 2 * m), b[3] * (1 + 2 * m), 0, 0, c.width, c.height); return c; }
async function settle(c, m, my = run) {
  c.card = { id: m.id, name: m.name, set: m.set, num: m.num, total: m.total, kind: 0 }; c.state = 'price'; shots.set(m.id, cut(c.box)); tags();
  const s = saved.find(x => x.id === m.id); if (s) c.card = { ...s };
  try { const p = await priceOf(m.id); Object.assign(c.card, p); c.card.kind = p.kinds[c.card.kind] ? c.card.kind : 0; c.state = p.kinds.length ? 'ok' : 'none'; } catch { c.state = 'fail'; }
  if (my === run) tags();
}
const worth = c => { const k = c.card?.kinds?.[c.card.kind]; return k && c.state === 'ok' ? conv(k.value, k.unit)[0] : 0; };
function tags() {
  if (!pageOpen) return; const left = cells.filter(c => c.state === 'wait' || c.state === 'price').length, top = cells.reduce((a, c) => worth(c) > worth(a) ? c : a, cells[0] || {}), out = [];
  for (const c of cells) {
    const [x, y, w, h] = c.box.map(v => v * view.k), best = !left && c === top && worth(c) > 0, b = el('button'), k = c.card?.kinds?.[c.card.kind], u = el('u');
    Object.assign(u.style, { left: x + view.x + 'px', top: y + view.y + 'px', width: w + 'px', height: h + 'px' }); u.className = best ? 'best' : ''; out.push(u);
    b.textContent = { wait: '…', price: c.card?.name || '…', ask: 'Which card?', none: 'No price', fail: 'Try again' }[c.state] || money(k.value, k.unit); b.className = best ? 'best' : c.state === 'ask' ? 'ask' : '';
    b.setAttribute('aria-label', c.card ? `${c.card.name}, ${b.textContent}${best ? ', highest on this page' : ''}` : b.textContent); b.disabled = c.state === 'wait' || c.state === 'price';
    const half = best ? 62 : 46; b.style.left = Math.max(half, Math.min(innerWidth - half, x + view.x + w / 2)) + 'px'; b.style.top = y + view.y + h / 2 + 'px';
    b.onclick = () => { if (c.state === 'ask') { lastShot = null; onPick = m => { settle(c, m); show(null); }; return choose(c.list || []); } if (c.state === 'fail') return settle(c, c.card);
      card = c.card; guesses = c.list || []; show('result'); draw(); };
    out.push(b);
  }
  $('tags').replaceChildren(...out); const n = cells.filter(c => c.state === 'ok').length, sum = cells.reduce((s, c) => s + worth(c), 0), ask = cells.filter(c => c.state === 'ask').length;
  $('pgTip').hidden = !!left || ask < cells.length / 2;
  $('pgSum').hidden = !cells.length; $('pgSum').textContent = left ? `Reading, ${cells.length - left} of ${cells.length} done` : n ? `${n} ${n === 1 ? 'card' : 'cards'}, ${plainMoney(sum)}${ask ? `, ${ask} to pick` : ''}` : 'No cards read. Move closer or cut the glare';
}
const fixBox = id => { const c = cells.find(x => x.card?.id === id); return m => { if (c) settle(c, m); show(null); }; };
const plainMoney = n => n.toLocaleString('en-CA', { style: 'currency', currency: conv(1, 'USD')[1], currencyDisplay: 'narrowSymbol' });
addEventListener('resize', () => { layGrid(); }); layGrid();
// Finish, currency or price changes made on a card's sheet show on its tag.
new MutationObserver(() => { if (pageOpen && !open()) { for (const c of cells) if (c.state === 'ok' && !c.card.kinds?.length) c.state = 'none'; tags(); } }).observe($('result'), { attributes: true, attributeFilter: ['hidden'] });
