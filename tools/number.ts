// Three building blocks for a small picture reader. Pictures are stored position by position, all channels together.
// @ts-ignore
@inline function relu(v: v128): v128 { return f32x4.max(v, f32x4.splat(0)); }
export function mem(bytes: i32): void { const need = (bytes + 65535) >> 16, has = memory.size(); if (need > has) memory.grow(need - has); }
/* first layer: k x k, one channel in, step 2. w: [co][k*k], b: [co] */
export function first(x: usize, H: i32, W: i32, w: usize, b: usize, co: i32, k: i32, y: usize): void {
  const p = k >> 1, h2 = (H + 1) >> 1, w2 = (W + 1) >> 1;
  for (let j = 0; j < h2; j++) for (let i = 0; i < w2; i++) {
    const o = y + (((j * w2 + i) * co) << 2);
    for (let c = 0; c < co; c += 4) {
      let a = v128.load(b + (c << 2));
      for (let u = 0; u < k; u++) { const Y = j * 2 + u - p; if (Y < 0 || Y >= H) continue; for (let v = 0; v < k; v++) { const X = i * 2 + v - p; if (X < 0 || X >= W) continue; a = f32x4.add(a, f32x4.mul(v128.load32_splat(x + ((Y * W + X) << 2)), v128.load(w + (((u * k + v) * co + c) << 2)))); } }
      v128.store(o + (c << 2), relu(a));
    }
  }
}
/* each channel by itself. w: [kh*kw][c]; sv: vertical step */
export function each(x: usize, H: i32, W: i32, c: i32, w: usize, b: usize, kh: i32, kw: i32, sv: i32, y: usize): void {
  const ph = kh >> 1, pw = kw >> 1, h2 = (H + sv - 1) / sv;
  for (let j = 0; j < h2; j++) for (let i = 0; i < W; i++) {
    const o = y + (((j * W + i) * c) << 2);
    for (let q = 0; q < c; q += 8) {
      let a = v128.load(b + (q << 2)), d = v128.load(b + (q << 2) + 16);
      for (let u = 0; u < kh; u++) { const Y = j * sv + u - ph; if (Y < 0 || Y >= H) continue; for (let v = 0; v < kw; v++) { const X = i + v - pw; if (X < 0 || X >= W) continue; const s = x + (((Y * W + X) * c + q) << 2), t = w + (((u * kw + v) * c + q) << 2); a = f32x4.add(a, f32x4.mul(v128.load(s), v128.load(t))); d = f32x4.add(d, f32x4.mul(v128.load(s + 16), v128.load(t + 16))); } }
      v128.store(o + (q << 2), relu(a)); v128.store(o + (q << 2) + 16, relu(d));
    }
  }
}
/* mixes channels at every position. w: [ci][co], co a multiple of 4; add: keep the input too */
export function mix(x: usize, n: i32, ci: i32, co: i32, w: usize, b: usize, y: usize, rect: i32, add: i32): void {
  for (let i = 0; i < n; i++) {
    const s = x + ((i * ci) << 2), o = y + ((i * co) << 2); let q = 0;
    for (; q + 16 <= co; q += 16) {
      let a0 = v128.load(b + (q << 2)), a1 = v128.load(b + (q << 2) + 16), a2 = v128.load(b + (q << 2) + 32), a3 = v128.load(b + (q << 2) + 48);
      for (let c = 0; c < ci; c++) { const v = v128.load32_splat(s + (c << 2)), t = w + ((c * co + q) << 2); a0 = f32x4.add(a0, f32x4.mul(v, v128.load(t))); a1 = f32x4.add(a1, f32x4.mul(v, v128.load(t, 16))); a2 = f32x4.add(a2, f32x4.mul(v, v128.load(t, 32))); a3 = f32x4.add(a3, f32x4.mul(v, v128.load(t, 48))); }
      if (rect) { a0 = relu(a0); a1 = relu(a1); a2 = relu(a2); a3 = relu(a3); }
      if (add) { a0 = f32x4.add(a0, v128.load(s + (q << 2))); a1 = f32x4.add(a1, v128.load(s + (q << 2), 16)); a2 = f32x4.add(a2, v128.load(s + (q << 2), 32)); a3 = f32x4.add(a3, v128.load(s + (q << 2), 48)); }
      v128.store(o + (q << 2), a0); v128.store(o + (q << 2), a1, 16); v128.store(o + (q << 2), a2, 32); v128.store(o + (q << 2), a3, 48);
    }
    for (; q < co; q += 4) { let a = v128.load(b + (q << 2)); for (let c = 0; c < ci; c++) a = f32x4.add(a, f32x4.mul(v128.load32_splat(s + (c << 2)), v128.load(w + ((c * co + q) << 2)))); if (rect) a = relu(a); if (add) a = f32x4.add(a, v128.load(s + (q << 2))); v128.store(o + (q << 2), a); }
  }
}
