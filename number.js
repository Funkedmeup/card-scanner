// Reads the small card number in the bottom corner, such as 166/172 or SWSH233. A small trained reader does the looking;
// what it sees is then held against the numbers that really exist, so a doubtful digit can't turn into a card that isn't there.
const Num = (() => {
  const CH = '0123456789/ABCDGHLMPRSTVWXY', K = CH.length + 1, WIDE = 28; // 0 is "nothing here"
  // [channels in, out, kernel height, kernel width, vertical step, keep input too]
  const LAYERS = [[16, 32, 3, 3, 1, 0], [32, 48, 3, 3, 2, 0], [48, 64, 3, 3, 1, 0], [64, 96, 3, 3, 2, 0], [96, 96, 3, 7, 1, 1], [96, 96, 3, 7, 1, 1]];
  let ex = null, at = [], base = 0, root = null, cardsOf = new Map();
  async function start(wasm, weights) {
    ex = (await WebAssembly.instantiate(wasm, { env: { abort() {} } })).instance.exports; ex.mem(24 << 20); const w = new Float32Array(weights), F = new Float32Array(ex.memory.buffer); let p = 0, o = 16384; at = [];
    const put = (n, pad) => { const start = o; F.set(w.subarray(p, p + n), o); p += n; o += pad || n; o = (o + 3) & ~3; at.push(start * 4); };
    put(16 * 25); put(16); for (const [a, b, h, k] of LAYERS) { put(h * k * a); put(a); put(a * b); put(b); }
    // the last layer is widened to a multiple of four
    const start2 = o; for (let i = 0; i < 96; i++) for (let c = 0; c < K; c++) F[o + i * WIDE + c] = w[p + i * K + c]; p += 96 * K; o += 96 * WIDE; at.push(start2 * 4); at.push(o * 4); F.set(w.subarray(p, p + K), o); o += WIDE; base = (o + 3) & ~3;
  }
  /* px: grey picture, 0 to 255. Evens out the light: each point against its surroundings. */
  function level(px, H, W, out) {
    const I = new Float64Array((W + 1) * (H + 1)), Q = new Float64Array((W + 1) * (H + 1)), S = W + 1;
    for (let y = 0; y < H; y++) { let a = 0, b = 0; for (let x = 0; x < W; x++) { const v = px[y * W + x]; a += v; b += v * v; const k = (y + 1) * S + x + 1; I[k] = I[k - S] + a; Q[k] = Q[k - S] + b; } }
    for (let y = 0; y < H; y++) { const t = Math.max(0, y - 12) * S, b = Math.min(H, y + 13) * S, h = (b - t) / S; for (let x = 0; x < W; x++) { const l = Math.max(0, x - 12), r = Math.min(W, x + 13), n = h * (r - l), m = (I[b + r] - I[b + l] - I[t + r] + I[t + l]) / n, s = Math.sqrt(Math.max(0, (Q[b + r] - Q[b + l] - Q[t + r] + Q[t + l]) / n - m * m)); out[y * W + x] = (px[y * W + x] - m) / (s + 8); } }
  }
  /* Runs the reader. Returns {rows, cols, at(row, col)} of log-likelihoods. */
  function run(px, H, W) {
    const F = new Float32Array(ex.memory.buffer), A = base * 4, B = A + (4 << 20), C = B + (8 << 20); level(px, H, W, F.subarray(base, base + H * W));
    let h = (H + 1) >> 1; const w = (W + 1) >> 1; ex.first(A, H, W, at[0], at[1], 16, 5, B); let x = B, k = 2;
    for (const [a, b, kh, kw, sv, keep] of LAYERS) { const y = x === B ? C : B; ex.each(x, h, w, a, at[k], at[k + 1], kh, kw, sv, A); h = Math.ceil(h / sv); ex.mix(A, h * w, a, b, at[k + 2], at[k + 3], y, 1, 0); if (keep) { const G = new Float32Array(ex.memory.buffer); const p = x >> 2, q = y >> 2; for (let i = 0; i < h * w * b; i++) G[q + i] += G[p + i]; } x = y; k += 4; }
    const y = x === B ? C : B; ex.mix(x, h * w, 96, WIDE, at[k], at[k + 1], y, 0, 0); const out = new Float32Array(h * w * K), q = y >> 2;
    for (let i = 0; i < h * w; i++) { let m = -1e9, s = 0; for (let c = 0; c < K; c++) m = Math.max(m, F[q + i * WIDE + c]); for (let c = 0; c < K; c++) s += Math.exp(F[q + i * WIDE + c] - m); s = m + Math.log(s); for (let c = 0; c < K; c++) out[i * K + c] = F[q + i * WIDE + c] - s; }
    return { rows: h, cols: w, p: out };
  }
  /* The numbers that exist. cards: [{id, num, total}, ...] */
  function load(cards) {
    root = { n: [], end: null }; cardsOf = new Map();
    for (const c of cards) for (const s of forms(c)) { if (!cardsOf.has(s)) { cardsOf.set(s, []); let t = root; for (const ch of s) { const i = CH.indexOf(ch); if (i < 0) { t = null; break; } t = t.n[i] ??= { n: [], end: null }; } if (t) t.end = s; else { cardsOf.delete(s); break; } } cardsOf.get(s).push(c); }
  }
  // The ways a card's number may be printed.
  function forms(c) {
    const n = String(c.num).toUpperCase(); if (c.as) return c.as.includes('/') ? [c.as] : []; if (c.bare) return /^\d+$/.test(n) ? [n.padStart(3, '0')] : []; if (/^\d+$/.test(n)) { if (!c.total) return []; const a = String(+n), t = String(c.total); if (c.year >= 2020 && c.total <= 25) return [`${a}/${t}`, `${a.padStart(3, '0')}/${t.padStart(3, '0')}`, ...(c.sid === 'cel25' ? [a.padStart(3, '0')] : [])]; // on shiny Celebrations cards often only half of 025/025 can be read
      return [c.year >= 2020 && !(c.year === 2020 && /^sm/.test(c.sid)) ? `${a.padStart(3, '0')}/${t.padStart(3, '0')}` : `${a}/${t}`]; } // three digits since 2020, so 6/172 can only be a cut-off 166/172
    if (/^(TG|GG)\d+$/.test(n)) return [`${n}/${n.slice(0, 2)}${c.total}`]; return /^SWSH\d{3}$/.test(n) ? [n, n.slice(4)] : /^[A-Z]+\d+$/.test(n) && n.length >= 3 ? [n] : []; // the small SWSH is often too faint to read
  }
  /* Best real numbers for one stretch of one row: [[number, likelihood 0 to 1], ...] */
  const add = (a, b) => a === -Infinity ? b : b === -Infinity ? a : Math.max(a, b) + Math.log1p(Math.exp(-Math.abs(a - b)));
  function fit(g, row, t0, t1) {
    let beam = new Map([['', { t: root, last: -1, b: 0, n: -Infinity }]]);
    for (let t = t0; t <= t1; t++) {
      const o = (row * g.cols + t) * K, next = new Map(), P = g.p, get = (s, node, last) => { let e = next.get(s); if (!e) next.set(s, e = { t: node, last, b: -Infinity, n: -Infinity }); return e; };
      for (const [s, e] of beam) {
        const all = add(e.b, e.n), same = get(s, e.t, e.last); same.b = add(same.b, all + P[o]); if (e.last >= 0) same.n = add(same.n, e.n + P[o + e.last + 1]);
        for (const i in e.t.n) { const q = P[o + +i + 1]; if (q < -9) continue; const x = get(s + CH[i], e.t.n[i], +i); x.n = add(x.n, (+i === e.last ? e.b : all) + q); }
      }
      beam = next.size > 24 ? new Map([...next].sort((a, b) => add(b[1].b, b[1].n) - add(a[1].b, a[1].n)).slice(0, 24)) : next;
    }
    return [...beam.values()].filter(e => e.t.end).map(e => [e.t.end, Math.exp(add(e.b, e.n))]).sort((a, b) => b[1] - a[1]).slice(0, 6);
  }
  /* Everything in the picture that looks like a card number: [[number, likelihood], ...], best first. */
  const bare = s => /^\d{3}$/.test(s); // today's promos have no slash: MEP EN 091
  function read(px, H, W) {
    const g = run(px, H, W), best = new Map();
    for (let r = 0; r < g.rows; r++) {
      // a number cut off by the edge of the picture is left alone: 166/172 would pass for 6/172
      let a = -1, z = -1, n = 0, prev = 0; const end = () => { if (n >= 3 && a > 2 && z < g.cols - 2) for (const [s, p] of fit(g, r, Math.max(0, a - 3), Math.min(g.cols - 1, z + 3))) if ((n > 3 || bare(s)) && p > (best.get(s) || .002)) best.set(s, p); a = -1; n = 0; };
      for (let t = 0; t < g.cols; t++) { const o = (r * g.cols + t) * K; let c = 0; for (let i = 1; i < K; i++) if (g.p[o + i] > g.p[o + c]) c = i; if (c) { if (a >= 0 && t - z > 14) end(); if (a < 0) a = t; z = t; if (c !== prev) n++; } prev = c; } if (a >= 0) end();
    }
    return [...best].sort((a, b) => b[1] - a[1]).slice(0, 6);
  }
  /* Which number to go with. list: [[number, sum of likelihoods], ...]; wrong: those already looked up that weren't the card in view.
     A number with a slash or letters goes first. Three bare digits turn up by chance more easily, and may be what glare left of 012/086. */
  function lead(list, wrong = new Map()) {
    const top = (l, least) => { l.sort((a, b) => b[1] - a[1]); return l[0] && l[0][1] > least && (!l[1] || l[0][1] > l[1][1] * 2) ? l[0][0] : null; }, full = list.filter(x => !bare(x[0])), a = top(full, .35); if (a && !wrong.has(a)) return a;
    return top(list.filter(([s, p]) => bare(s) && !full.some(([t, q]) => t.startsWith(s + '/') && q > p * .15)), .5) || a;
  }
  return { lead, start, load, read, run, ready: () => !!ex, bare, cards: s => cardsOf.get(s) || [], CH, K };
})();
if (typeof module !== 'undefined') module.exports = Num;
