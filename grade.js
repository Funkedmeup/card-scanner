// Graded cards: reads the grading company's label above the card, and looks up what that grade sells for.
const Grade = (() => {
  const COMPANIES = ['PSA', 'BGS', 'CGC', 'TAG', 'SGC', 'ACE'];
  const CHOICES = { PSA: ['10', '9', '8', '7', '6', '5', '4', '3', '2', '1'], BGS: ['Black Label 10', '10', '9.5', '9', '8.5', '8'], CGC: ['Pristine 10', '10', '9.5', '9', '8.5', '8'], TAG: ['Pristine 10', '10', '9', '8'], SGC: ['Pristine 10', '10', '9.5', '9', '8'], ACE: ['10', '9', '8'] };
  /* label: text read from the strip above the card. Returns {by, score, cert, sure}, or null when it isn't a grading label.
     score is '' when the company shows but the grade can't be trusted. */
  function parse(label) {
    const t = label.toUpperCase().replace(/[|]/g, 'I'), flat = t.replace(/\s+/g, ' ');
    let by = /BECKETT|\bBGS\b/.test(t) ? 'BGS' : /\bCGC\b|CERTIFIED GUARANTY/.test(t) ? 'CGC' : /\bSGC\b/.test(t) ? 'SGC' : /\bACE\s+GRAD/.test(t) ? 'ACE' : /\bP[S5]A\b/.test(t) ? 'PSA' : /\bTAG\b(?!\s*TEAM)/.test(t) && /GEM|MINT|PRISTINE/.test(t) ? 'TAG' : '';
    const cert = flat.match(/(?<!\d)\d{8,10}(?!\d)/)?.[0] || '', game = /P[O0]K[EÉ]M/.test(flat);
    const gem = /G[EFC]M\s*[\-–]?\s*M/.test(flat), pristine = /PRISTINE/.test(flat), nmmt = /\bNM\s*[\-–\/+]?\s*M(T|INT)|NEAR\s*MINT\s*[\-–\/]\s*MINT/.test(flat), exmt = /\bEX\s*[\-–\/]?\s*M(T|INT)\b/.test(flat), mint = /\bMINT\b/.test(flat) && !gem && !nmmt && !exmt;
    // PSA's name is a small logo the reader often misses; its label pairs a grade word with a certificate number.
    if (!by && game && cert && (gem || mint || nmmt)) by = 'PSA';
    if (!by) return null;
    // A grade stands by itself on the label: not a year, a card number (#089) or the certificate.
    const alone = new Set([...t.replace(/\b1[O0]\b|\bI[O0]\b/g, '10').matchAll(/(?<![\d#.\/A-Z])(10|[1-9](?:\.5)?)(?![\d.\/A-Z])/g)].map(m => m[1]));
    const word = by === 'BGS' ? (pristine ? '10' : gem ? '9.5' : nmmt ? '8' : mint ? '9' : '') : pristine || gem ? (by === 'CGC' && alone.has('9.5') && !alone.has('10') ? '9.5' : '10') : nmmt ? '8' : exmt ? '6' : mint ? (by === 'CGC' && alone.has('9.5') ? '9.5' : '9') : '';
    const score = word || (alone.size === 1 && by === 'PSA' ? [...alone][0] : ''), full = score === '10' ? (/BLACK\s*LABEL/.test(flat) && by === 'BGS' ? 'Black Label 10' : pristine && by !== 'BGS' ? 'Pristine 10' : '10') : score;
    return { by, score: full, cert, sure: !!word && (alone.has(word) || (by === 'PSA' && !!cert)) };
  }
  // Text that suggests a grading label even when it can't be read well.
  const hints = t => /P[O0]K[EÉ]M[O0]N\s*(JPN|JAP|S[WV]|GAME|XY|SM|\d|#)|GEM\s*M|\bPSA\b|\bCGC\b|BECKETT|(199\d|20[0-3]\d)\s*P[O0]K/i.test(t);
  const japanese = t => /\b(JPN|JAPAN(ESE)?)\b|JPN\./i.test(t);
  // The label is above the card, or near the top when the whole slab was outlined, so this covers both.
  const strip = (src, q, above) => { const W = 900, H = above ? 402 : 660, d = new Uint8ClampedArray(W * H * 4); Find.flatten(src, Find.part(q, -.08, -.4, 1.08, above ? -.01 : .24), W, H, d); Find.even(d, W, H, 30); return { data: d, width: W, height: H }; };
  return { COMPANIES, CHOICES, parse, hints, japanese, strip, name: g => g ? `${g.by} ${g.score}`.trim() : '' };
})();
if (typeof module !== 'undefined') module.exports = Grade;
