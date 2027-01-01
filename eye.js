// Everything that works on camera pixels. Runs in the background, so the live picture stays smooth.
// Loaded as a worker by app.js, or straight into the page on browsers where that isn't possible.
const Eye = (() => {
  const worker = typeof document === 'undefined'; if (worker) importScripts('find.js', 'number.js', 'match.js', 'grade.js', 'read.js');
  const N = Find.N, sheet = (w, h) => { if (!worker) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; } return new OffscreenCanvas(w, h); };
  let small, sx, big, bx, ask = null; const frames = new Map(), tracks = new Map(); // frames kept for a closer look; what has been read about each card in view
  const CW = 336, CH = 208, cornerPx = new Uint8ClampedArray(CW * CH * 4), grey = new Float32Array(CW * CH);
  // A picture for the text reader: plain greyscale, which needs no packing or unpacking.
  function plain(p) { const h = new TextEncoder().encode(`P5\n${p.width} ${p.height}\n255\n`), g = new Uint8Array(h.length + p.width * p.height); g.set(h); for (let i = 0, k = h.length; i < p.data.length; i += 4) g[k++] = p.data[i]; return g; }
  const px = (f, a) => a.map(p => [p[0] * f.n, p[1] * f.n]);
  const words = l => Object.assign(l.list, { lines: l.lines });
  const brief = m => ({ sure: m.sure, named: m.named, likely: m.likely, slab: m.slab || null, maybe: !!m.maybe, japan: !!m.japan, list: m.list.map(c => c.id) });
  const tidy = id => { for (const [k, x] of frames) if (k !== id && ((frames.size > 3 && !x.held) || frames.size > 7)) frames.delete(k); };
  function load(pic, pixels, n) { // into the big canvas; returns the small version
    if (!big || big.width !== n) { big = sheet(n, n); bx = big.getContext('2d', { willReadFrequently: true }); }
    if (pixels) bx.putImageData(new ImageData(pixels, n, n), 0, 0); else { bx.drawImage(pic, 0, 0, n, n); pic.close?.(); }
    sx.drawImage(big, 0, 0, N, N); return sx.getImageData(0, 0, N, N);
  }
  function light(s) { let lit = 0, sum = 0, c = 0; for (let y = 60; y < 180; y++) for (let x = 60; x < 180; x += 4) { const i = (y * N + x) * 4, v = Math.max(s.data[i], s.data[i + 1], s.data[i + 2]); sum += v; c++; if (v > lit) lit = v; } return { lit, dark: sum / c < 88 }; }
  const api = {
    /* Loads the card list and the number reader. extra: sets added since the app was built. */
    async start({ extra }) {
      small = sheet(N, N); sx = small.getContext('2d', { willReadFrequently: true }); if (!sx) throw new Error('no canvas'); const f = (n, k) => fetch(n).then(r => { if (!r.ok) throw new Error(n); return r[k](); });
      const engine = (async () => { const [w, b] = await Promise.all([f('number.wasm', 'arrayBuffer'), f('number.bin', 'arrayBuffer')]); await Num.start(w, b); return true; })().catch(() => false), [sets, text] = await Promise.all([f('cards.json', 'json'), f('text.json', 'json')]);
      Match.load(sets, text); if (extra?.length) Match.load(extra); Num.load(Match.all()); const quick = await engine; if (quick) Num.read(new Float32Array(CW * CH), CH, CW); return { quick, groups: Uint32Array.from(Match.all(), c => c.g) };
    },
    more({ row }) { Match.load([row]); Num.load(Match.all()); return true; },
    /* Takes a new frame. Finds the card, and says how much it looks like `ref`, the one seen before. */
    /* Every card in a frame that one of these windows shows: wins: [[centre x, centre y, size], ...] as parts of the square. */
    table({ id, pic, pixels, n, wins }) {
      const s = load(pic, pixels, n), { lit, dark } = light(s), found = [];
      for (const [x, y, z] of wins) { sx.fillStyle = '#777'; sx.fillRect(0, 0, N, N); sx.drawImage(big, (x - z / 2) * n, (y - z / 2) * n, z * n, z * n, 0, 0, N, N); const r = Find.corners(sx.getImageData(0, 0, N, N).data); if (!r || r.score < 1.45) continue; const back = q => q && q.map(p => [x - z / 2 + p[0] * z, y - z / 2 + p[1] * z]), at = { score: r.score, at: back(r.at), other: back(r.other) }; if (at.at.some(p => p[0] < -.02 || p[1] < -.02 || p[0] > 1.02 || p[1] > 1.02)) continue; found.push({ at }); }
      const src = { data: pixels || bx.getImageData(0, 0, n, n).data, width: n, height: n }; frames.set(id, { n, src }); for (const d of found) d.face = Find.view(src, d.at.at.map(p => [p[0] * n, p[1] * n])); tidy(id); return { lit, dark, found };
    },
    see({ id, pic, pixels, n: size, ref, any }) {
      const s = load(pic, pixels, size), r = Find.corners(s.data), { lit, dark } = light(s);
      const out = { lit, dark, at: r }; if (!r || (r.score < 1.45 && !any)) return out;
      out.face = Find.view(s, r.at.map(p => [p[0] * N, p[1] * N])); if (ref) out.v = Find.alike(ref, out.face.shot);
      frames.set(id, { n: size, src: { data: pixels || bx.getImageData(0, 0, size, size).data, width: size, height: size } }); tidy(id); return out;
    },
    hold({ id }) { const f = frames.get(id); if (f) f.held = true; },
    kept() { return [frames.size, tracks.size]; },
    loose({ id }) { const f = frames.get(id); if (f) f.held = false; },
    drop({ id }) { frames.delete(id); },
    /* Looks for the corner number in a few places: [[place, quad, [left, top, size]], ...]. Stops at the first clear one. */
    glimpse({ id, tries, all }) {
      const f = frames.get(id), out = []; if (!f) return out;
      for (const [v, quad, [u, t, size]] of tries) { Find.flatten(f.src, Find.part(px(f, quad), u, t, u + CW / size, t + CH / size / 1.397), CW, CH, cornerPx); for (let i = 0; i < grey.length; i++) grey[i] = cornerPx[i * 4] * .3 + cornerPx[i * 4 + 1] * .59 + cornerPx[i * 4 + 2] * .11; const got = Num.read(grey, CH, CW); out.push([v, got]); if (!all && got[0]?.[1] > .5 && !Num.bare(got[0][0])) break; } return out;
    },
    alike({ refs, shot }) { return refs.map(r => r ? Find.alike(r, shot) : null); },
    bar({ id, at }) { const f = frames.get(id); return f ? plain(Find.head(f.src, px(f, at), 0)) : null; },
    strip({ id, at, first }) { const f = frames.get(id); if (!f) return null; const q = px(f, at), rough = Find.busy(f.src, q) > .045; return !rough && !first ? { rough } : { rough, pic: plain(Grade.strip(f.src, q, rough && first)) }; },
    face({ id, at }) { const f = frames.get(id); return f ? Find.view(f.src, px(f, at)) : null; },
    stamp({ id, at, ref, small }) { const f = frames.get(id); return f ? Find.stamp(ref, small, f.src, px(f, at)) : null; },
    tell({ id, at, refs }) { const f = frames.get(id); return f ? Find.tell(refs, f.src, px(f, at)) : null; },
    photo({ id, at, w, h }) { const f = frames.get(id); if (!f) return null; return Find.flatten(f.src, Find.part(px(f, at), -.02, -.02, 1.02, 1.02), w, h, new Uint8ClampedArray(w * h * 4)); },
    /* One thorough look at the whole card, added to what is known about it under `key`. */
    async look({ id, key, at, turn, low, deep, lead }) {
      const f = frames.get(id); if (!f) throw new Error('frame gone'); let t = tracks.get(key); if (!t) { tracks.set(key, t = Match.tracker()); while (tracks.size > 3) tracks.delete(tracks.keys().next().value); }
      const say = [0, 1].map(i => async p => words(await ask(i, plain(p)))), q = px(f, at), m = await Read.look(f.src, q, turn, t, say, low, deep); if (lead) Object.assign(m, t.add([], lead, true));
      return Object.assign(brief(m), { shot: Find.flatten(f.src, Find.part(q, -.12, -.12, 1.12, 1.12), Find.SW, Find.SH, new Uint8ClampedArray(Find.SW * Find.SH * 4)) });
    },
    weigh({ key, seen }) { const t = tracks.get(key); if (!t) return null; const m = t.see(new Map(seen)), b = brief(m); return { sure: b.sure, named: b.named, likely: b.likely, list: b.list }; },
    forget({ key }) { tracks.delete(key); },
  };
  if (worker) {
    let asks = 0; const waiting = new Map(); ask = (i, pic) => new Promise((ok, no) => { const k = ++asks; waiting.set(k, [ok, no]); self.postMessage({ ask: k, i, pic }, [pic.buffer]); });
    self.onmessage = async e => {
      const { call, k, args, told, answer, failed } = e.data; if (told) { const w = waiting.get(told); waiting.delete(told); return failed ? w?.[1](new Error('reader')) : w?.[0](answer); }
      try { const r = await api[call](args || {}), move = []; if (r instanceof Uint8Array || r instanceof Uint8ClampedArray) move.push(r.buffer); else if (r?.pic) move.push(r.pic.buffer); self.postMessage({ k, r }, move); } catch (x) { self.postMessage({ k, x: String(x?.message || x) }); }
    };
  }
  return { api, listen: f => { ask = f; } };
})();
