// Turns the text read from a card into a ranked list of cards from cards.json.
// cards.json: [[setId, setName, printedTotal, year, setCode, [[number, name], ...]], ...]
const Match = (() => {
  let cards = [], byName = new Map(), byPair = new Map(), byCode = new Map();
  const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const n0 = s => String(s).toUpperCase().replace(/^([A-Z]*)0+(?=\d)/, '$1');
  const push = (m, k, v) => m.has(k) ? m.get(k).push(v) : m.set(k, [v]);

  function load(sets) {
    for (const [sid, set, total, year, code, list] of sets) for (const [num, name] of list) {
      const c = { id: sid + '-' + num, sid, set, total, year, code, num, name, key: plain(name) };
      cards.push(c); push(byName, c.key, c); push(byPair, n0(num) + '/' + total, c);
      if (/^[A-Z]+\d+$/i.test(num)) push(byCode, n0(num), c);
    }
  }
  // How well `name` appears somewhere inside `text`: 1 is exact, 0 is not at all.
  function within(name, text) {
    if (!name || !text) return 0;
    if (text.includes(name)) return 1;
    let row = new Array(text.length + 1).fill(0);
    for (let i = 1; i <= name.length; i++) {
      const next = [i];
      for (let j = 1; j <= text.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (name[i - 1] === text[j - 1] ? 0 : 1));
      row = next;
    }
    return 1 - Math.min(...row) / name.length;
  }
  const digits = s => s.toUpperCase().replace(/[OQ]/g, '0').replace(/[IL|]/g, '1').replace(/S/g, '5').replace(/B/g, '8');
  function pairs(text) {
    const out = new Set(), t = text.toUpperCase().replace(/[ \t]*([\/\\])[ \t]*/g, '/');
    for (const m of t.matchAll(/([A-Z]{0,3}[0-9OQILSB|]{1,3})\/([A-Z]{0,3}[0-9OQILSB|]{2,3})/g)) {
      const pre = m[1].match(/^(TG|GG|SV|RC|SH|H)(?=\d)/)?.[0] || '';
      out.add(n0(pre + digits(m[1].slice(pre.length))) + '/' + +(digits(m[2]).replace(/\D/g, '')));
    }
    return out;
  }
  // top: text from the name line; foot: text from the bottom line
  function rank(top, foot) {
    const text = plain(top).slice(0, 160), got = new Map(), P = pairs(foot), words = foot.toUpperCase().match(/[A-Z0-9]+/g) || [];
    const hit = (c, pts, why) => { const g = got.get(c.id) || { c, pts: 0 }; g.pts += pts; g[why] = true; got.set(c.id, g); };
    for (const p of P) for (const c of byPair.get(p) || []) hit(c, 5, 'pair');
    for (const w of words) for (const c of byCode.get(n0(w)) || []) hit(c, 4, 'pair');
    const nums = new Set([...P].map(p => p.split('/')[0]));
    for (const [key, list] of byName) {
      const s = within(key, text); if (s < .6) { for (const c of list) if (got.has(c.id)) got.get(c.id).sim = s; continue; }
      const w = s * (1.6 + Math.min(key.length, 14) * .17);
      for (const c of list) { hit(c, w, 'named'); got.get(c.id).sim = s; if (nums.has(n0(c.num))) hit(c, 1.5, 'num'); if (c.code && words.includes(c.code)) hit(c, 1.5, 'code'); }
    }
    if (!P.size) { // slash missed ("4102") or read as another character ("41102") for 4/102: trusted only when the name agrees
      const tries = new Set();
      for (const m of foot.toUpperCase().matchAll(/(?<![A-Z0-9])\d{1,3}[\dIL|T]\d{1,4}(?!\d)/g)) {
        if (/^(19|20)\d\d$/.test(m[0])) continue;
        for (let i = 1; i <= 3; i++) for (const skip of [0, 1]) {
          const a = m[0].slice(0, i), b = m[0].slice(i + skip);
          if (/^\d+$/.test(a) && /^\d{2,3}$/.test(b) && (!skip || /[17ILT|]/.test(m[0][i]))) tries.add(n0(a) + '/' + +b);
        }
      }
      for (const p of tries) for (const c of byPair.get(p) || []) if (got.get(c.id)?.sim >= .75) hit(c, 4, 'pair');
    }
    // If some other name fits the text clearly better, the number was probably misread.
    const clearest = Math.max(0, ...[...got.values()].filter(x => x.named && x.c.key.length > 3).map(x => x.sim));
    const all = [...got.values()].sort((a, b) => b.pts - a.pts || b.c.year - a.c.year);
    const a = all[0], b = all[1];
    const sure = !!a && a.sim > clearest - .15 && ((a.pair && a.sim >= .6) || (a.named && a.num && a.code)) && (!b || a.pts - b.pts > .3);
    return { sure, list: all.slice(0, 30).map(x => x.c) };
  }
  function search(q) {
    const parts = q.trim().split(/\s+/), num = parts.length > 1 || /^\d|\//.test(q) ? parts.filter(p => /\d/.test(p)) : [], name = plain(parts.filter(p => !num.includes(p)).join(''));
    if (!name && !num.length) return [];
    const [n, t] = (num[0] || '').split('/');
    return cards.filter(c => (!name || c.key.includes(name) || plain(c.set).includes(name)) && (!n || n0(c.num) === n0(n)) && (!t || c.total === +t))
      .sort((a, b) => (b.key.startsWith(name) - a.key.startsWith(name)) || a.key.length - b.key.length || b.year - a.year).slice(0, 60);
  }
  return { load, rank, search, get: id => cards.find(c => c.id === id), sets: () => new Set(cards.map(c => c.sid)) };
})();
if (typeof module !== 'undefined') module.exports = Match;
