// Finds a card's four corners in a picture, then flattens it as if seen straight on.
const Find = (() => {
  const N = 240;
  /* px: RGBA pixels of a square N x N picture. Returns corners [tl, tr, br, bl] as fractions of the square, or null. */
  function corners(px) {
    const g = [new Float32Array(N * N), new Float32Array(N * N)], blur = new Float32Array(N * N * 3);
    for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) for (let c = 0; c < 3; c++) { let s = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) s += px[((y + j) * N + x + i) * 4 + c]; blur[(y * N + x) * 3 + c] = s / 9; }
    for (let y = 2; y < N - 2; y++) for (let x = 2; x < N - 2; x++) { let a = 0, b = 0; for (let c = 0; c < 3; c++) { a = Math.max(a, Math.abs(blur[(y * N + x + 1) * 3 + c] - blur[(y * N + x - 1) * 3 + c])); b = Math.max(b, Math.abs(blur[((y + 1) * N + x) * 3 + c] - blur[((y - 1) * N + x) * 3 + c])); } g[0][y * N + x] = a > b * .7 ? Math.min(a, 40) : 0; g[1][y * N + x] = b > a * .7 ? Math.min(b, 40) : 0; }
    // k 0: upright lines, by x at the top and bottom of the square; k 1: level lines, by y at its left and right
    const lines = k => {
      const G = g[k], H = 100, all = [], S = 44;
      for (let a = 4; a < N - 4; a += 2) for (let b = Math.max(4, a - S); b < Math.min(N - 4, a + S); b += 2) { let s = 0; for (let t = 0; t < H; t++) { const p = Math.round(t * (N - 1) / (H - 1)), q = Math.round(a + (b - a) * t / (H - 1)); const v = k ? G[q * N + p] : G[p * N + q]; if (v > 7) s += v; } all.push([s, a, b]); }
      all.sort((p, q) => q[0] - p[0]); const keep = []; for (const l of all) { if (keep.length >= 22) break; if (!keep.some(m => Math.abs(m[1] - l[1]) < 7 && Math.abs(m[2] - l[2]) < 7)) keep.push(l); } return keep;
    };
    const V = lines(0), R = lines(1), M = N - 1;
    const meet = (v, h) => { const m = (v[2] - v[1]) / M, n = (h[2] - h[1]) / M, y = (h[1] + n * v[1]) / (1 - m * n); return [v[1] + m * y, y]; };
    const side = (p, q, k) => { const L = 36; let s = 0, on = 0; for (let t = 1; t < L; t++) { const x = p[0] + (q[0] - p[0]) * t / L, y = p[1] + (q[1] - p[1]) * t / L; let v = 0; for (let d = -1; d < 2; d++) { const X = Math.round(k ? x : x + d), Y = Math.round(k ? y + d : y); if (X >= 0 && Y >= 0 && X < N && Y < N) v = Math.max(v, g[k][Y * N + X]); } if (v > 7) on++; s += v; } return on / L * .75 + Math.min(1, s / L / 26) * .25; };
    const len = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]); let best = null; const tall = new Map();
    for (const l of V) for (const r of V) {
      const w = (r[1] + r[2] - l[1] - l[2]) / 2; if (w < 52 || w > 176) continue;
      for (const t of R) for (const b of R) {
        const h = (b[1] + b[2] - t[1] - t[2]) / 2; if (h < 84 || w / h < .6 || w / h > .81) continue;
        const c = [meet(l, t), meet(r, t), meet(r, b), meet(l, b)]; if (c.some(p => p[0] < -6 || p[1] < -6 || p[0] > N + 5 || p[1] > N + 5)) continue;
        const wt = len(c[0], c[1]), wb = len(c[3], c[2]), hl = len(c[0], c[3]), hr = len(c[1], c[2]); if (Math.min(wt, wb) / Math.max(wt, wb) < .78 || Math.min(hl, hr) / Math.max(hl, hr) < .8) continue;
        const s = [side(c[0], c[3], 0), side(c[1], c[2], 0), side(c[0], c[1], 1), side(c[3], c[2], 1)], low = Math.min(...s); if (low < .45) continue;
        const mid = [(c[0][0] + c[2][0]) / 2, (c[0][1] + c[2][1]) / 2], ar = (wt + wb) / (hl + hr);
        const score = (s[0] + s[1] + s[2] + s[3]) / 4 + low * .5 + Math.min(h, 190) / 190 * .45 - Math.abs(ar - .716) * 2.4 - Math.hypot(mid[0] - N / 2, mid[1] - N / 2) / N * .5;
        const k = t[1] + ',' + b[1], o = tall.get(k); if (!o || score > o.score) tall.set(k, { score, h, c }); if (!best || score > best.score) best = { score, h, c };
      }
    }
    if (!best) return null; const frac = q => q.c.map(p => [p[0] / N, p[1] / N]);
    // A second opinion: the best outline that is clearly taller, for when an inner line was taken for the bottom edge.
    let other = null; for (const q of tall.values()) if (q.h > best.h * 1.07 && q.score > best.score - .35 && (!other || q.score > other.score)) other = q;
    return { score: best.score, at: frac(best), other: other && frac(other) };
  }
  /* Flatten: src is {data, width, height}; quad in its pixels; returns RGBA pixels w x h. */
  function flatten(src, q, w, h, out) {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q, dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3, den = dx1 * dy2 - dx2 * dy1;
    const G = (dx3 * dy2 - dx2 * dy3) / den, H = (dx1 * dy3 - dx3 * dy1) / den, a = x1 - x0 + G * x1, b = x3 - x0 + H * x3, d = y1 - y0 + G * y1, e = y3 - y0 + H * y3, S = src.data, W = src.width, L = src.height;
    for (let j = 0, o = 0; j < h; j++) { const v = (j + .5) / h; for (let i = 0; i < w; i++, o += 4) { const u = (i + .5) / w, z = G * u + H * v + 1, X = Math.max(0, Math.min(W - 1.01, (a * u + b * v + x0) / z)), Y = Math.max(0, Math.min(L - 1.01, (d * u + e * v + y0) / z)), xi = X | 0, yi = Y | 0, fx = X - xi, fy = Y - yi, p = (yi * W + xi) * 4, r = p + W * 4; for (let c = 0; c < 3; c++) out[o + c] = (S[p + c] * (1 - fx) + S[p + 4 + c] * fx) * (1 - fy) + (S[r + c] * (1 - fx) + S[r + 4 + c] * fx) * fy; out[o + 3] = 255; } }
    return out;
  }
  /* Even out glare and foil: each pixel against its surroundings. */
  function even(px, w, h, r) {
    const g = new Float32Array(w * h), I = new Float64Array((w + 1) * (h + 1)), Q = new Float64Array((w + 1) * (h + 1));
    for (let i = 0; i < g.length; i++) g[i] = px[i * 4] * .3 + px[i * 4 + 1] * .59 + px[i * 4 + 2] * .11;
    for (let y = 0; y < h; y++) { let a = 0, b = 0; for (let x = 0; x < w; x++) { const v = g[y * w + x]; a += v; b += v * v; const k = (y + 1) * (w + 1) + x + 1; I[k] = I[k - w - 1] + a; Q[k] = Q[k - w - 1] + b; } }
    for (let y = 0; y < h; y++) { const t = Math.max(0, y - r), b = Math.min(h, y + r + 1); for (let x = 0; x < w; x++) { const l = Math.max(0, x - r), z = Math.min(w, x + r + 1), n = (b - t) * (z - l), A = t * (w + 1), B = b * (w + 1), m = (I[B + z] - I[B + l] - I[A + z] + I[A + l]) / n, s = Math.sqrt(Math.max(0, (Q[B + z] - Q[B + l] - Q[A + z] + Q[A + l]) / n - m * m)), v = Math.max(0, Math.min(255, 140 + (g[y * w + x] - m) / (s + 10) * 52)), o = (y * w + x) * 4; px[o] = px[o + 1] = px[o + 2] = v; } }
    return px;
  }
  /* Keep only ink: thin strokes darker than what surrounds them (or lighter, for white print). Foil, artwork and glare drop out. */
  function ink(px, w, h, r, light, bold) { // bold: only near-black print, for lettering with a pale glow over artwork
    const n = w * h, v = new Uint8Array(n), a = new Uint8Array(n), b = new Uint8Array(n);
    for (let i = 0; i < n; i++) { const k = i * 4; v[i] = light ? 255 - Math.min(px[k], px[k + 1], px[k + 2]) : Math.max(px[k], px[k + 1], px[k + 2]); }
    const slide = (src, out, len, count, step, stride, up) => { // running max (or min) over 2r+1 samples along one direction
      const q = new Int32Array(len + 1); for (let c = 0; c < count; c++) { let hd = 0, tl = 0; const o = c * stride; for (let i = 0; i < len + r; i++) { if (i < len) { const x = src[o + i * step]; while (tl > hd && (up ? src[o + q[tl - 1] * step] <= x : src[o + q[tl - 1] * step] >= x)) tl--; q[tl++] = i; } const j = i - r; if (j >= 0) { while (q[hd] < j - r) hd++; out[o + j * step] = src[o + q[hd] * step]; } } } };
    slide(v, a, w, h, 1, w, true); slide(a, b, h, w, w, 1, true); slide(b, a, w, h, 1, w, false); slide(a, b, h, w, w, 1, false);
    // strength of a stroke relative to how bright its surroundings are, so shade doesn't matter
    for (let i = 0; i < n; i++) { const d = (b[i] - v[i]) / (b[i] + 24), t = Math.max(0, Math.min(255, 255 - (bold ? (d - .5) * 900 : (d - .12) * 480))), k = i * 4; px[k] = px[k + 1] = px[k + 2] = t; }
    return px;
  }
  // The part of a card between left u0 and right u1, top v0 and bottom v1 (0 to 1 is the card itself), as corners.
  function part(q, u0, v0, u1, v1) { const at = (u, v) => { const a = [q[0][0] + (q[1][0] - q[0][0]) * u, q[0][1] + (q[1][1] - q[0][1]) * u], b = [q[3][0] + (q[2][0] - q[3][0]) * u, q[3][1] + (q[2][1] - q[3][1]) * u]; return [a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v]; }; return [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)]; }
  /* Pictures for the text reader. words: the name bar and everything below the artwork. foot: the number line, enlarged, dark and light print. */
  function stack(src, q, W, rows) { // rows: [v0, v1, how]
    const hs = rows.map(([a, b]) => Math.round((b - a) * W * 1.397 / 1.04)), H = hs.reduce((x, y) => x + y), out = new Uint8ClampedArray(W * H * 4); let o = 0;
    rows.forEach(([a, b, how, u0 = -.02, u1 = 1.02], i) => { const h = hs[i], d = out.subarray(o, o += W * h * 4); flatten(src, part(q, u0, a, u1, b), W, h, d); if (how === 'even') even(d, W, h, Math.round(W / 40)); else ink(d, W, h, Math.abs(how), how < 0); });
    return { data: out, width: W, height: H };
  }
  /* How each look cleans up the print. A number is the reach of ink(), negative for white print. A short reach (4 to 6) is what reads dark
     lettering with a pale glow, as on V, ex and full-art cards: a longer one sees past the glow to the artwork. */
  const way = turn => [5, 9, 4, 'even', 6, -9][turn % 6];
  const head = (src, q, turn) => stack(src, q, 1040, [[-.03, way(turn) === 'even' ? .15 : .14, way(turn)]]);
  // deep looks past the bottom edge, in case it was missed. Turned off when another card is lying there.
  const words = (src, q, turn, deep) => stack(src, q, 1040, [[-.03, way(turn) === 'even' ? .15 : .14, way(turn)], [.5, deep ? way(turn) === 'even' ? 1.1 : 1.22 : 1.04, way(turn)]]);
  // side: 'left' (2017 on), 'right' (before that) or '' for both. low looks further down, in case the bottom edge was missed.
  function foot(src, q, side, low, turn = 0) { // dark, glowing and white numbers each need their own clean-up
    const small = turn % 2 > 0, ways = [[5, -8], [4, -15], [18, 'plain']][turn % 3];
    const W = small ? 740 : 900, a = low ? 1 : .885, b = low ? 1.24 : 1.02, out = [];
    for (const [u0, u1, s] of [[0, .46, 'left'], [.54, 1.01, 'right']]) if (!side || side === s) for (const how of ways) {
      const h = Math.round(W / (u1 - u0) * 1.397 * (b - a)), d = new Uint8ClampedArray(W * h * 4); flatten(src, part(q, u0, a, u1, b), W, h, d);
      if (how !== 'plain') ink(d, W, h, Math.abs(how), how < 0); else { let lo = 255, hi = 0; const hist = new Uint32Array(256); for (let i = 0; i < d.length; i += 4) { const g = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8; d[i] = g; hist[g]++; } let n = 0, cut = W * h * .01; for (lo = 0; (n += hist[lo]) < cut;) lo++; n = 0; for (hi = 255; (n += hist[hi]) < cut;) hi--; const f = 255 / Math.max(30, hi - lo); for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = (d[i] - lo) * f; }
      out.push([d, h]);
    }
    const H = out.reduce((s, x) => s + x[1], 0), data = new Uint8ClampedArray(W * H * 4); let o = 0; for (const [d] of out) { data.set(d, o); o += d.length; } return { data, width: W, height: H };
  }
  /* How alike two pictures of cards are, -1 to 1, allowing for a slightly off outline and different light.
     ref: RGBA 32 x 44 of the clean picture. shot: RGBA 80 x 112 of the scan, taken with a 12% margin all round. */
  const RW = 32, RH = 44, SW = 80, SH = 112;
  function level(v) { for (let c = 0; c < 3; c++) { let m = 0, s = 0; const n = v.length / 3; for (let i = c; i < v.length; i += 3) m += v[i]; m /= n; for (let i = c; i < v.length; i += 3) { v[i] -= m; s += v[i] * v[i]; } s = Math.sqrt(s) || 1; for (let i = c; i < v.length; i += 3) v[i] /= s; } return v; }
  // Only the inside of the card counts: borders are alike on every card.
  const grid = []; for (let y = 3; y < RH - 3; y++) for (let x = 2; x < RW - 2; x++) grid.push([(x + .5) / RW, (y + .5) / RH]);
  function fit(ref, shot) { // {v: how alike, t: [width, height, right, down, lean, tilt] that lines the scan up best}
    const a = new Float32Array(grid.length * 3), b = new Float32Array(grid.length * 3); grid.forEach(([u, v], i) => { const k = (Math.floor(v * RH) * RW + Math.floor(u * RW)) * 4; for (let c = 0; c < 3; c++) a[i * 3 + c] = ref[k + c]; }); level(a); let best = -1, t = null;
    const at = m => {
      const [sx, sy, dx, dy, kx, ky] = m; for (let i = 0, o = 0; i < grid.length; i++) { const u = grid[i][0] - .5, v = grid[i][1] - .5, X = Math.max(0, Math.min(SW - 1, Math.floor((u * sx + v * kx + .62 + dx) / 1.24 * SW))), Y = Math.max(0, Math.min(SH - 1, Math.floor((v * sy + u * ky + .62 + dy) / 1.24 * SH))), k = (Y * SW + X) * 4; b[o++] = shot[k]; b[o++] = shot[k + 1]; b[o++] = shot[k + 2]; }
      level(b); let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; if (s / 3 > best) { best = s / 3; t = m; return true; } return false;
    };
    for (const sx of [.92, 1, 1.08]) for (const sy of [.88, .95, 1, 1.06]) for (let dx = -.06; dx < .07; dx += .03) for (let dy = -.08; dy < .09; dy += .04) at([sx, sy, dx, dy, 0, 0]);
    if (best > .2) for (const step of [.03, .015]) for (let n = 0, go = true; go && n < 4; n++) { go = false; for (let k = 0; k < 6; k++) for (const d of [step, -step]) { const m = t.slice(); m[k] += d; if (Math.abs(m[k] - (k < 2 ? 1 : 0)) < .17 && at(m)) go = true; } } // only worth it when it could be the same card
    return { v: best, t };
  }
  const alike = (ref, shot) => fit(ref, shot).v;
  /* Two small pictures of what is in view: one to remember, one to compare with it, so a change of card is noticed. */
  const view = (src, q) => ({ ref: flatten(src, q, RW, RH, new Uint8ClampedArray(RW * RH * 4)), shot: flatten(src, part(q, -.12, -.12, 1.12, 1.12), SW, SH, new Uint8ClampedArray(SW * SH * 4)) });
  /* How much fine detail there is just above the card: near 0 on a bare table, high when a grading label is there. */
  function busy(src, q) { const W = 180, H = 70, d = flatten(src, part(q, .04, -.34, .96, -.04), W, H, new Uint8ClampedArray(W * H * 4)); let n = 0, m = 0; const g = i => d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11; for (let y = 0; y < H; y++) for (let x = 1; x < W - 1; x++) { const i = (y * W + x) * 4; m++; if (Math.abs(2 * g(i) - g(i - 4) - g(i + 4)) > 30) n++; } return n / m; }
  /* Is there something printed on the picture that the clean picture doesn't have, such as the set's logo on a prerelease card?
     ref: greys of the clean picture, TW x TH. q: the card in src. Small patches are looked up in the scan; over a stamp a whole block of them
     finds nothing while the rest of the picture matches. Glare spoils patches all over, so then there is no answer. */
  const TW = 128, TH = 179, TM = .1;
  function stamp(ref, small, src, q0) { // small: the clean picture as for alike, to line the scan up first
    const [sx, sy, dx, dy, kx, ky] = fit(small, view(src, q0).shot).t, q = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => { const X = (u - .5) * sx + (v - .5) * kx + .5 + dx, Y = (v - .5) * sy + (u - .5) * ky + .5 + dy; return part(q0, X, Y, X, Y)[0]; });
    const W = Math.round(TW * 1.2), H = Math.round(TH * 1.2), d = flatten(src, part(q, -TM, -TM, 1 + TM, 1 + TM), W, H, new Uint8ClampedArray(W * H * 4)), s = new Float32Array(W * H), w = 24, h = 17, n = w * h, ox = Math.round(TM * TW), oy = Math.round(TM * TH), v = [];
    for (let i = 0; i < s.length; i++) s[i] = d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11;
    for (let gy = 0; gy < 11; gy++) for (let gx = 0; gx < 9; gx++) {
      const x = Math.round(4 + gx * (TW - 8 - w) / 8), y = Math.round(TH * .12 + gy * TH * .038); let m = 0, r = 0; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const p = ref[(y + j) * TW + x + i]; m += p; r += p * p; } const sd = Math.sqrt(Math.max(1, r / n - (m / n) ** 2));
      const at = (dx, dy) => { const X = x + ox + dx, Y = y + oy + dy; if (X < 0 || Y < 0 || X + w > W || Y + h > H) return -1; let a = 0, b = 0, c = 0; for (let j = 0; j < h; j++) { let k = (Y + j) * W + X, l = (y + j) * TW + x; for (let i = 0; i < w; i++) { const z = s[k++]; a += z; b += z * z; c += z * ref[l++]; } } return (c / n - a * m / n / n) / (sd * Math.sqrt(Math.max(1, b / n - (a / n) ** 2))); };
      let best = -1, bx = 0, by = 0; for (let dy = -10; dy <= 10; dy += 2) for (let dx = -10; dx <= 10; dx += 2) { const c = at(dx, dy); if (c > best) { best = c; bx = dx; by = dy; } } for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) best = Math.max(best, at(bx + dx, by + dy)); v.push(best);
    }
    const all = v.slice(0, 90).sort((a, b) => a - b), mid = all[45], bad = all.filter(x => x < .55).length; let low = 2, place = null; for (let y = 3; y < 9; y++) for (let x = 0; x < 8; x++) { const i = y * 9 + x, p = (v[i] + v[i + 1] + v[i + 9] + v[i + 10]) / 4; if (p < low) { low = p; place = [x, y]; } }
    return { mid, low, bad, place, sure: mid > .7 && low < .36 && bad < 17, yes: mid > .7 && low < .44 && bad < 20, no: mid > .7 && low > .55 };
  }
  /* Two or more pictures of nearly the same card, such as an original and its reprint with a logo on it. Which one is the scan?
     refs: [{px: RGBA TW x TH, small}, ...]. Only the places where the pictures differ from each other count. Returns {best, lead, n}:
     the picture that fits better there than every other one, by how much at least, and in how many places they differ. */
  function tell(refs, src, q0) {
    const sh = view(src, q0).shot, { t: [sx, sy, dx, dy, kx, ky] } = refs.map(r => fit(r.small, sh)).sort((a, b) => b.v - a.v)[0], q = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => { const X = (u - .5) * sx + (v - .5) * kx + .5 + dx, Y = (v - .5) * sy + (u - .5) * ky + .5 + dy; return part(q0, X, Y, X, Y)[0]; });
    const W = Math.round(TW * 1.2), H = Math.round(TH * 1.2), scan = flatten(src, part(q, -TM, -TM, 1 + TM, 1 + TM), W, H, new Uint8ClampedArray(W * H * 4)), ox = Math.round(TM * TW), oy = Math.round(TM * TH), w = 16, h = 16, n = w * h;
    // how alike a patch of picture a is to the best place near it in picture b, in colour
    const near = (a, x, y, b, bw, bh, X0, Y0, R) => {
      const m = [0, 0, 0]; let r = 0; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = ((y + j) * TW + x + i) * 4; for (let c = 0; c < 3; c++) { m[c] += a[k + c]; r += a[k + c] ** 2; } } const sd = Math.sqrt(Math.max(3 * n * 20, r - (m[0] ** 2 + m[1] ** 2 + m[2] ** 2) / n));
      const at = (dx, dy) => { const X = X0 + dx, Y = Y0 + dy; if (X < 0 || Y < 0 || X + w > bw || Y + h > bh) return -1; let s0 = 0, s1 = 0, s2 = 0, q = 0, p = 0; for (let j = 0; j < h; j++) { let k = ((Y + j) * bw + X) * 4, l = ((y + j) * TW + x) * 4; for (let i = 0; i < w; i++, k += 4, l += 4) { const u = b[k], v = b[k + 1], z = b[k + 2]; s0 += u; s1 += v; s2 += z; q += u * u + v * v + z * z; p += u * a[l] + v * a[l + 1] + z * a[l + 2]; } } return (p - (s0 * m[0] + s1 * m[1] + s2 * m[2]) / n) / (sd * Math.sqrt(Math.max(3 * n * 20, q - (s0 * s0 + s1 * s1 + s2 * s2) / n))); };
      let best = -1, bx = 0, by = 0; for (let dy = -R; dy <= R; dy += 2) for (let dx = -R; dx <= R; dx += 2) { const c = at(dx, dy); if (c > best) { best = c; bx = dx; by = dy; } } for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) best = Math.max(best, at(bx + dx, by + dy)); return best;
    };
    const memo = new Map(), fits = (i, x, y) => { const k = i * 1e6 + y * 1000 + x; if (!memo.has(k)) memo.set(k, near(refs[i].px, x, y, scan, W, H, x + ox, y + oy, 6)); return memo.get(k); }, low = refs.map(() => 9); let places = 99;
    for (let i = 0; i < refs.length; i++) for (let j = i + 1; j < refs.length; j++) {
      const l = []; for (let y = Math.round(TH * .1); y + h < TH * .9; y += 7) for (let x = 7; x + w < TW - 6; x += 7) { const d = Math.min(near(refs[i].px, x, y, refs[j].px, TW, TH, x, y, 4), near(refs[j].px, x, y, refs[i].px, TW, TH, x, y, 4)); if (d < .9) l.push([d, x, y]); }
      l.sort((a, b) => a[0] - b[0]); l.length = Math.min(l.length, 24); places = Math.min(places, l.length); let s = 0, c = 0, m = 0; for (const [d, x, y] of l) { const a = fits(i, x, y), b = fits(j, x, y); if (Math.max(a, b) < .45) continue; s += a - b; c += 1 - d; m++; } const v = m > 1 ? s / c : 0; low[i] = Math.min(low[i], v); low[j] = Math.min(low[j], -v);
    }
    const best = low.indexOf(Math.max(...low)); return { best, lead: low[best], n: places };
  }
  return { tell, TW, TH, stamp, RW, RH, SW, SH, fit, alike, view, busy, N, corners, flatten, even, ink, part, head, words, foot };
})();
if (typeof module !== 'undefined') module.exports = Find;
