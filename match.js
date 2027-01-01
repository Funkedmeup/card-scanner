// Works out which card is in view from any text that can be read on it: name, attacks,
// rules, flavour text, artist and number. No single part has to be readable.
//
// cards.json: [[setId, setName, printedTotal, year, setCode, [[number, name], ...], seriesId], ...]
// text.json:  v = every word used on cards, df = how many cards use it, g = text group of each card (in cards.json order),
//             t = per text group [hp, small print, artist, attacks and abilities, name], each a list of gaps between word numbers
const Match = (() => {
  let ids = new Map();
  // The anniversary reprints keep the number of the card they copy, 4/102, whatever their place in the set. Only the Pikachu logo with 25 or 30 on the picture sets them apart.
  const AS = { cel25cc: '2/102 4/102 15/102 73/102 8/82 15/82 15/132 24 20/111 66/64 9/95 86/109 88/92 93/101 17/17 15/106 109/111 145/147 107/123 113/114 114/114 54/99 97/146 76/108 60/145'.split(' '), '30th-c': '4/102 5/109 11/113 11/101 18/132 19/109 25/111 33/181 41/122 43/146 47/127 050/185 57/111 58/102 69/132 85/124 89/149 94/102 99/102 100/102 101/101 106/106 106/160 106/105 108/115 114/264 123/172 138/202 149/147 203/193'.split(' ') };
  const WEIGHT = [1, 1.3, 2, 2.6]; // small print, artist, attacks and abilities, name
  let cards = [], vocab = new Map(), idf = [], byLen = [], post = [], total = [], hps = [], groupCards = [], seen = new Map(), byKey = new Map();
  const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’']s?\b/g, ' ');
  const plain = s => fold(s).replace(/[^a-z0-9]+/g, '');
  const words = s => (fold(s).match(/[a-z]+/g) || []).filter(w => w.length > 1);
  const n0 = s => String(s).toUpperCase().replace(/^([A-Z]*)0+(?=\d)/, '$1');

  function load(sets, text, light) { // light: names and numbers only, for the page itself; the background reader holds the rest
    const from = cards.length;
    for (const [sid, set, tot, year, code, list, series] of sets) { const bare = year >= 2023 && /promos?$/i.test(set); for (const [num, name] of list) cards.push({ id: sid + '-' + num, sid, set, total: bare ? 0 : tot, year, code, num, name, series, key: plain(name), ...(bare && { bare }), ...(AS[sid]?.[num.replace(/\D/g, '') - 1] && { as: AS[sid][num.replace(/\D/g, '') - 1] }) }); } // bare: printed with the set code and number only, MEP EN 091
    for (let i = from; i < cards.length; i++) { const c = cards[i]; byKey.has(c.key) ? byKey.get(c.key).push(c) : byKey.set(c.key, [c]); }
    if (light) return; if (!text) { for (let i = from; i < cards.length; i++) { const g = total.length; total.push(0); hps.push(0); groupCards.push([cards[i]]); cards[i].g = g; for (const w of new Set(words(cards[i].name))) link(w, g, 3); } return; } // sets newer than the text file: name only
    text.v.split(' ').forEach((w, i) => { vocab.set(w, i); idf[i] = Math.log(text.g.length / text.df[i]); post[i] = []; (byLen[w.length] ??= []).push(w); });
    text.t.forEach(([hp, ...parts], g) => { hps[g] = hp; total[g] = 0; groupCards[g] = []; parts.forEach((d, k) => { let p = 0; for (const x of d) { p += x; post[p].push(g * 4 + k); total[g] += idf[p] * WEIGHT[k]; } }); });
    text.g.forEach((g, i) => { cards[i].g = g; groupCards[g].push(cards[i]); });
  }
  function link(w, g, k) { let i = vocab.get(w); if (i == null) { i = idf.length; vocab.set(w, i); idf[i] = 9; post[i] = []; (byLen[w.length] ??= []).push(w); } post[i].push(g * 4 + k); total[g] += idf[i] * WEIGHT[k]; }

  // Edit distance, giving up once it passes `max`.
  function dist(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return 99; let row = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) { const next = [i]; let low = i; for (let j = 1; j <= b.length; j++) { const v = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); next[j] = v; if (v < low) low = v; } if (low > max) return 99; row = next; }
    return row[b.length];
  }
  // The card word a read word most likely is: [[word number, sureness], ...]
  function lookup(w) {
    if (seen.has(w)) return seen.get(w); let out = [];
    if (vocab.has(w)) out = [[vocab.get(w), 1]];
    else if (w.length >= 5) { const max = w.length >= 9 ? 2 : 1; let best = max + 1; for (let n = w.length - max; n <= w.length + max; n++) for (const v of byLen[n] || []) { const d = dist(w, v, Math.min(best, max)); if (d < best) { best = d; out = []; } if (d === best && d <= max) out.push(vocab.get(v)); } out = out.length && out.length <= 4 ? out.map(i => [i, (best === 1 ? .7 : .5) / out.length]) : []; }
    // Two words run together ("trinitycharge"): split them where both halves are card words.
    if (!out.length && w.length >= 9) { let best = 0; for (let i = 4; i <= w.length - 4; i++) for (const skip of [0, 1]) { const a = w.slice(0, i), b = w.slice(i + skip); if (b.length < 4) continue; const x = half(a), y = half(b), v = (x ? x[1] : 0) + (y ? y[1] : 0); if (x && y && v > best) { best = v; out = [x, y]; } } }
    if (seen.size > 6000) seen.clear(); seen.set(w, out); return out;
  }
  const halves = new Map();
  function half(w) { // like lookup, for part of a run-together word: exact, or one letter off when long enough
    if (vocab.has(w)) return [vocab.get(w), .8]; if (w.length < 6) return null; if (halves.has(w)) return halves.get(w);
    let hit = null; for (let n = w.length - 1; n <= w.length + 1 && !hit; n++) for (const v of byLen[n] || []) if (dist(w, v, 1) <= 1) { hit = [vocab.get(v), .5]; break; }
    if (halves.size > 4000) halves.clear(); halves.set(w, hit); return hit;
  }
  const digits = s => s.toUpperCase().replace(/[OQD]/g, '0').replace(/[IL|]/g, '1').replace(/S/g, '5').replace(/B/g, '8').replace(/Z/g, '2');

  /* Evidence builds up over several camera frames, then fades, so one bad frame can't decide anything. */
  function tracker() {
    let frames = [], looks = new Map(), lab = null; // looks: how closely each printing's picture matches the scan; lab: what a grading label says
    function add(list, extra = '', more = false) { // list: [[text, confidence 0-100], ...]; extra: text from a closer look at the number; more: part of the same frame
      const last = more && frames.pop(), w = last ? last.w : new Map(), nums = last ? last.nums : new Set();
      for (const [t, c] of list) { for (const x of words(t)) for (const [i, q] of lookup(x)) w.set(i, Math.max(w.get(i) || 0, q * (c > 60 ? 1 : .75))); for (const n of t.match(/\d+/g) || []) nums.add(+n); }
      frames.push({ w, nums, raw: (last ? last.raw + '\n' : '') + list.map(x => x[0]).join(' ') + '\n' + extra }); if (frames.length > 6) frames.shift(); return result();
    }
    function result() {
      const w = new Map(), nums = new Map(); let raw = '';
      for (const f of frames) { for (const [i, q] of f.w) w.set(i, 1 - (1 - (w.get(i) || 0)) * (1 - q * .85)); for (const n of f.nums) nums.set(n, 1); raw += '\n' + f.raw; }
      const s = new Map(), strong = new Map(), title = new Map(); for (const [i, q] of w) for (const p of post[i]) { const g = p >> 2, v = q * idf[i] * WEIGHT[p & 3]; if ((p & 3) === 3) title.set(g, Math.max(title.get(g) || 0, q * idf[i])); s.set(g, (s.get(g) || 0) + v); if (p & 3) strong.set(g, (strong.get(g) || 0) + v); }
      let tops = [...s].map(([g, v]) => [g, v * (.4 + .6 * Math.min(1, v / total[g])) + (hps[g] && nums.has(hps[g]) ? 3 : 0), v / total[g]]).sort((a, b) => b[1] - a[1]).slice(0, 60);
      if (!tops.length) return { sure: false, named: false, side: '', title: false, names: new Set(), list: [], top: [] };
      const flat = digits(raw.replace(/\s*[\/]\s*/g, '/').replace(/[ \t]+/g, '')), upper = raw.toUpperCase(), all = [];
      const put = (c, v) => all.push({ c, text: v, own: strong.get(c.g) || 0, name: title.get(c.g) || 0, no: Math.min(18, number(c, flat, upper) + (lab ? labelled(c, lab) : 0)), pts: 0 });
      for (const [g, v] of tops) { if (v < tops[0][1] * .45) break; for (const c of groupCards[g]) put(c, v); }
      // Bring in every printing of the leading cards, so the number can pick between them all.
      const keys = new Set(all.slice(0, 12).map(x => x.c.key)), had = new Set(all.map(x => x.c)); for (const k of keys) for (const c of byKey.get(k)) if (!had.has(c)) put(c, s.get(c.g) || 0);
      // A number that is only partly readable can still settle it between the printings of one card: "16?/1?2" can only be 166/172.
      for (const k of keys) {
        const kin = all.filter(x => x.c.key === k), fit = kin.map(x => ({ x, d: miss(x.c, flat) })).sort((p, r) => p.d - r.d); if (!fit.length || fit[0].d > 2) continue;
        const twin = fit.find(f => f.d > fit[0].d || f.x.c.num !== fit[0].x.c.num || f.x.c.total !== fit[0].x.c.total), margin = (twin && twin !== fit[0] ? twin.d : 9) - fit[0].d; const f = fit[0];
        if (margin >= 2 && (!f.d || f.d + 2 <= 4)) f.x.no = Math.max(f.x.no, f.d ? 9 : 11); else if (margin >= 1) f.x.no = Math.max(f.x.no, 6);
      }
      // Printings of one card share their wording, so between them the number counts most and the wording little.
      const best = new Map(), bestOwn = new Map(); for (const a of all) { best.set(a.c.key, Math.max(best.get(a.c.key) || 0, a.text)); bestOwn.set(a.c.key, Math.max(bestOwn.get(a.c.key) || 0, a.own)); }
      // Between printings, attacks and artist matter; flavour text is often reused or missing from the list, so it hardly does.
      for (const a of all) { const t = best.get(a.c.key); a.pts = t - Math.max(0, t - a.text) * .12 - (bestOwn.get(a.c.key) - a.own) * .5 + a.no; const v = looks.get(a.c.id); if (v === NONE) a.art = NONE; else if (v != null) { const top = Math.max(...looks.values()); a.art = v; if (top > .5) a.pts += v > top - .07 ? 8 : -Math.min(14, (top - v) * 60); } } all.sort((a, b) => b.pts - a.pts || b.c.year - a.c.year);
      const a = all[0], b = all[1], gap = b ? a.pts - b.pts : 99, rival = all.find(x => x.c.key !== a.c.key), clear = !rival || a.pts - rival.pts > Math.max(7, a.pts * .15);
      const kin = all.filter(x => x !== a && x.c.key === a.c.key && x.own > a.own - 12);
      // Sure means the wording stands out from every other card, and the number (or there being no other printing) settles which printing it is.
      // The name and the full printed number agreeing is enough by itself, unless the name could be the "Evolves from" line.
      const plainly = a.no >= 14 && best.get(a.c.key) >= 9 && (title.get(a.c.g) || 0) >= 3.5 && !/VOLVES|FROM/.test(upper);
      const named = clear && (best.get(a.c.key) >= 18 || plainly), sure = named && gap > 4 && (pictured(a, all) || a.no >= 9 || (a.no >= 6 && kin.every(x => x.no < a.no - 4)) || !kin.length || (gap > 9 && a.text > 40));
      const eras = new Set(all.filter(x => x.c.key === a.c.key).map(x => x.c.year >= 2017 ? 'left' : 'right')), side = named && eras.size === 1 ? [...eras][0] : ''; // which corner holds the number
      return { sure, named, likely: named || (best.get(a.c.key) >= 12 && (!rival || a.pts - rival.pts > 2)), side, title: Math.max(0, ...title.values()) >= 3.5, names: new Set([...title].filter(x => x[1] >= 3.5).map(x => groupCards[x[0]][0].key)), list: all.slice(0, 24).map(x => x.c), top: all.slice(0, 5) };
    }
    return { add, result, peek(list) { const keep = frames.slice(), r = add(list); frames = keep; return r; }, see(m) { looks = m; return result(); }, label(t) { lab = t; return result(); }, clear() { frames = []; looks = new Map(); lab = null; }, get size() { return frames.length; } };
  }
  // The picture settles it when this printing matches well and every other printing of the card was compared and looks clearly different.
  // One with no picture to compare is ruled out only when the number read fits it worse.
  const NONE = -2;
  function pictured(a, all) { return a.art > .55 && all.every(x => x === a || x.c.key !== a.c.key || (x.art === NONE ? a.art > .62 && a.no > x.no : x.art != null && x.art < a.art - .1)); }
  // How well a grading label ("2021 POKEMON SWSH / LEAFEON VMAX / EVOLVING SKIES / #205") fits this card.
  function labelled(c, t) {
    const no = [...t.toUpperCase().matchAll(/#\s*([A-Z]{0,5}\d{1,3})(?!\d)/g)].map(m => n0(m[1])), w = words(t), sw = words(c.set).filter(x => x.length > 3), hit = sw.filter(x => w.some(y => dist(x, y, 1) <= 1)).length, year = +(t.match(/\b(199\d|20[0-3]\d)\b/)?.[1] || 0);
    const inSet = sw.length && hit / sw.length >= .6 ? 5 : 0, when = year && c.year ? (Math.abs(year - c.year) <= 1 ? 2 : -4) : 0; return (no.includes(n0((c.as || c.num).split('/')[0])) ? 7 : 0) + inSet + when;
  }
  // How well this one card's printed number shows up in what was read.
  const cache = new Map();
  function number(c, flat, upper) {
    if (c.as) { const [num, total] = c.as.split('/'); c = { num, total: +total || 0, year: 0 }; }
    let s = 0; if (c.code && new RegExp(`(^|[^A-Z])${c.code.replace(/\W/g, '.')}(EN|[^A-Z]|$)`).test(upper)) s += 4;
    if (/^[A-Z]+\d/i.test(c.num)) return s + (upper.replace(/\s/g, '').includes(c.num.toUpperCase()) ? 14 : 0);
    if (c.bare && new RegExp(`(^|[^A-Z])${c.code}[^A-Z0-9]*(E[NM])?[^A-Z0-9]*${c.num}(?!\\d)`).test(upper)) return s + 14;
    if (!c.total || !/^\d+$/.test(c.num)) return s;
    const a = n0(c.num), t = String(c.total), A = a.padStart(3, '0'), T = t.padStart(3, '0'); let best = 0;
    if (a.length === 2 && T !== t && new RegExp(`(^|[^0-9])${a}/${T}([^0-9]|$)`).test(flat)) best = 11; // the leading zero went missing
    for (const [x, y] of new Set([[a, t], [A, T]])) {
      if (new RegExp(`(^|[^0-9])${x}/${y}([^0-9]|$)`).test(flat)) return s + 14;
      if (new RegExp(`(^|[^0-9])${x}[17]?${y}([^0-9]|$)`).test(flat)) best = Math.max(best, x.length + y.length >= 5 ? 11 : 9); // slash misread
      else if (x.length + y.length >= 6) { if (new RegExp(`${x}[/17]?${y}`).test(flat)) best = Math.max(best, 9); else if (new RegExp(`${x}[0-9)]${y}`).test(flat)) best = Math.max(best, 9); else if (near(x + '/' + y, flat)) best = Math.max(best, 5); }
    }
    return s + best;
  }
  /* How many digits of the printed number are wrong at the best place in what was read, or 9 when nothing fits. A slash read as a digit counts as one wrong. */
  function miss(c, flat) {
    if (c.as) { const [num, total] = c.as.split('/'); c = { num, total: +total || 0, year: c.year }; }
    if (!c.total || !/^\d+$/.test(c.num)) return 9; const f = n0(c.num).padStart(3, '0') + '/' + String(c.total).padStart(3, '0'), old = c.year < 2023 ? n0(c.num) + '/' + c.total : f; let best = 9;
    for (const t of new Set([f, old])) { const k = t.indexOf('/'); if (t.length < 6) continue; for (let i = k; i < flat.length; i++) { let d = flat[i] === '/' ? 0 : /[0-9)]/.test(flat[i]) ? 1 : 9; for (let j = 0; j < t.length && d < best; j++) if (j !== k && flat[i - k + j] !== t[j]) d++; if (d < best) best = d; } } return best;
  }
  // How much of a card's name is among some words read from it, 0 when none. Short words such as "ex" don't count.
  function nameIn(c, list) { let v = 0; for (const w of words(c.name)) if (w.length >= 4 && list.some(x => dist(w, x, w.length >= 7 ? 2 : 1) <= (w.length >= 7 ? 2 : w.length >= 5 ? 1 : 0))) v += w.length; return v; }
  function near(f, flat) { const k = f.indexOf('/'); for (let i = 0; i + f.length <= flat.length; i++) { if (flat[i + k] !== '/') continue; let d = 0; for (let j = 0; j < f.length && d < 2; j++) if (j !== k && flat[i + j] !== f[j]) d++; if (d < 2) return true; } return false; }

  function search(q) {
    const parts = q.trim().split(/\s+/), num = parts.length > 1 || /^\d|\//.test(q) ? parts.filter(p => /\d/.test(p)) : [], name = plain(parts.filter(p => !num.includes(p)).join(''));
    if (!name && !num.length) return []; const [n, t] = (num[0] || '').split('/');
    return cards.filter(c => (!name || c.key.includes(name) || plain(c.set).includes(name)) && (!n || n0(c.num) === n0(n)) && (!t || c.total === +t))
      .sort((a, b) => (b.key.startsWith(name) - a.key.startsWith(name)) || a.key.length - b.key.length || b.year - a.year).slice(0, 60);
  }
  /* The original and its anniversary reprints: every card with the same name and printed number. Just the card itself for nearly all cards. */
  const printed = c => c.as ? c.as.replace(/^0+/, '') : n0(c.num) + (c.sid === 'basep' ? '' : '/' + c.total); let groups = null, groupsFor = 0;
  function family(c) {
    if (groupsFor !== cards.length) { groups = new Map(); groupsFor = cards.length; for (const x of cards) if (x.as) { const k = printed(x) + x.key.slice(0, 4); groups.has(k) ? groups.get(k).push(x) : groups.set(k, [x]); } for (const x of cards) if (!x.as) groups.get(printed(x) + x.key.slice(0, 4))?.unshift(x); }
    return groups.get(printed(c) + c.key.slice(0, 4)) || [c];
  }
  const twins = c => cards.filter(x => x.key === c.key && x !== c).sort((a, b) => (b.g === c.g) - (a.g === c.g) || (b.sid === c.sid) - (a.sid === c.sid) || b.year - a.year);
  return { family, load, tracker, search, twins, get: id => { if (ids.size !== cards.length) ids = new Map(cards.map(c => [c.id, c])); return ids.get(id); }, NONE, plain, nameIn, all: () => cards, near: c => [c, ...twins(c)].slice(0, 30), sets: () => new Set(cards.map(c => c.sid)) };
})();
if (typeof module !== 'undefined') module.exports = Match;
