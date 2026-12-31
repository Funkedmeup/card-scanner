// One look at a card. The two small parts that settle most cards (name bar and number line) are
// judged first; the rest of the card, and a grading label if there is one, count when those aren't enough.
const Read = (() => {
  /* src: picture pixels; q: the card's corners in it; say: two text readers, each (picture) => [[word, confidence], ...] with the whole text, line by line, as .lines.
     Returns the tracker's verdict plus {slab: grade or null, maybe: looks like a slab, japan}. */
  async function look(src, q, turn, track, say, low) {
    const alone = Match.tracker(), side = track.result().side, join = l => l.map(x => x[0]).join(' ');
    const footer = say[1](Find.foot(src, q, side, low, turn % 2 > 0)), first = say[0](Find.head(src, q, turn)), rest = say[0](Find.words(src, q, turn)); rest.catch(() => {}); // rest is ignored when the first two settle it
    const top = await first; const all = [...top]; all.lines = top.lines; const both = (l, t) => { track.add(l, t, true); all.push(...l); all.lines += '\n' + t; return alone.add(l, t, true); }; track.add(top, top.lines); alone.add(top, top.lines);
    const no = (await footer).lines; both([], no); let slab = null, tag = '';
    const maybe = Grade.hints(join(top)) || Find.busy(src, q) > .045, strip = maybe ? say[1](Grade.strip(src, q)) : null;
    const swap = () => { const m = alone.result(), so = track.result(); if (m.named && so.named && m.list[0].key !== so.list[0].key) { track.clear(); track.add(all, all.lines); } }; // a different card has been put down
    const label = async () => { if (!strip) return; const l = await strip; tag = l.lines; slab = Grade.parse(tag); if (slab || Grade.hints(tag)) { track.label(tag); both(l, ''); } };
    if (track.result().sure) await label(); else { await label(); const l = await rest; both(l, l.lines); }
    swap(); return Object.assign(track.result(), { slab, maybe: !!slab || Grade.hints(tag), japan: !!(slab || Grade.hints(tag)) && Grade.japanese(tag) });
  }
  return { look };
})();
if (typeof module !== 'undefined') module.exports = Read;
