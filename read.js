// One look at a card. The two small parts that settle most cards (name bar and number line) are
// judged first; the rest of the card, and a grading label if there is one, count when those aren't enough.
const Read = (() => {
  /* src: picture pixels; q: the card's corners in it; deep: also read just below the card, in case its bottom edge was missed; say: two text readers, each (picture) => [[word, confidence], ...] with the whole text, line by line, as .lines.
     Returns the tracker's verdict plus {slab: grade or null, maybe: looks like a slab, japan}. */
  async function look(src, q, turn, track, say, low, deep = true) {
    if (!track.size) track.odd = 0; const alone = Match.tracker(), before = track.result(), side = before.side, join = l => l.map(x => x[0]).join(' ');
    const footer = say[1](Find.foot(src, q, side, low && deep, turn % 2 > 0)), first = say[0](Find.head(src, q, turn)), rest = say[0](Find.words(src, q, turn, deep)); rest.catch(() => {}); // rest is ignored when the first two settle it
    const top = await first; const all = [...top]; all.lines = top.lines; const both = (l, t) => { track.add(l, t, true); all.push(...l); all.lines += '\n' + t; return alone.add(l, t, true); }; track.add(top, top.lines); alone.add(top, top.lines);
    const no = (await footer).lines; both([], no); let slab = null, tag = '';
    const maybe = Grade.hints(join(top)) || Find.busy(src, q) > .045, strip = maybe ? say[1](Grade.strip(src, q)) : null;
    // A different card has been put down: this look names another card, or two looks in a row show another card's name and not the first one's.
    const swap = () => {
      const m = alone.result(), so = track.result(), was = before.list[0]?.key, a = m.top[0]; if (!was || !a) return;
      const other = a.name >= 3.5 && a.c.key !== was && !m.names.has(was); track.odd = other ? (track.odd || 0) + 1 : 0;
      if ((m.named && so.named && a.c.key !== so.list[0].key) || track.odd > 1) { const p = track.odd > 1 && track.prev; track.clear(); if (p) track.add(p, p.lines); track.add(all, all.lines); track.odd = 0; }
      track.prev = all;
    };
    const label = async () => { if (!strip) return; const l = await strip; tag = l.lines; slab = Grade.parse(tag); if (slab || Grade.hints(tag)) { track.label(tag); both(l, ''); } };
    if (track.result().sure) await label(); else { await label(); const l = await rest; both(l, l.lines); }
    swap(); return Object.assign(track.result(), { slab, maybe: !!slab || Grade.hints(tag), japan: !!(slab || Grade.hints(tag)) && Grade.japanese(tag) });
  }
  return { look };
})();
if (typeof module !== 'undefined') module.exports = Read;
