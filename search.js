// Food search: every word must match, small typos and word order don't matter.
const SAME = { grilled:['broiled','roasted'], fries:['french-fried'], yoghurt:['yogurt'], prawn:['shrimp'], mince:['ground'], soda:['carbonated'], pop:['carbonated'], hamburger:['ground'], cooked:['roasted','boiled','broiled'], oatmeal:['oats'], oats:['oatmeal'], fibre:['fiber'], pepper:['peppers'] };
const stem = w => w.length > 4 && /(oes|ches|shes)$/.test(w) ? w.slice(0,-2) : w.length > 4 && w.endsWith('ies') ? w.slice(0,-3)+'y' : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0,-1) : w;
const wordsOf = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').split(/[^a-z0-9%-]+/).filter(Boolean).map(stem);

// True when two words differ by one letter added, dropped, changed or swapped
function oneOff(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  if (a[i] === b[i+1] && a[i+1] === b[i] && a.slice(i+2) === b.slice(i+2)) return true;
  return a.slice(i+1) === b.slice(i+1) || a.slice(i) === b.slice(i+1) || a.slice(i+1) === b.slice(i);
}
// Search words go in w and aw. Early versions saved alt as a list of words, so accept that too.
const index = f => { f.alt = [].concat(f.alt || '').join(' '); f.w = wordsOf(f.name); f.aw = wordsOf(f.alt); return f; };

function wordScore(q, f, typo, last) {
  let best = 0;
  f.w.forEach((w, i) => {
    let s = w === q ? 10 : last && w.startsWith(q) ? 6 : typo && q.length > 3 && w[0] === q[0] && oneOff(q, w) ? 4 : 0;
    if (s) best = Math.max(best, s + (i === 0 ? 7 : i === 1 ? 3 : 0));
  });
  if (!best && f.aw.some(w => w === q || last && w.startsWith(q))) best = 7;
  return best;
}
const RARE = /baby|infant|babyfood|toddler|native|industrial|fast food|restaurant/i;
function search(list, text, max = 40) {
  const qs = wordsOf(text); if (!qs.length) return [];
  const run = typo => {
    const hits = [];
    for (const f of list) {
      let score = 0;
      for (let i = 0; i < qs.length; i++) {
        const last = i === qs.length - 1;
        let s = wordScore(qs[i], f, typo, last);
        if (!s) for (const alt of SAME[qs[i]] || []) s = Math.max(s, wordScore(stem(alt), f, false, false) - 2);
        if (s <= 0) { score = -1; break; }
        score += s;
      }
      if (score < 0) continue;
      score -= f.w.length * .45;                                    // plain foods before long descriptions
      if (/\braw\b/i.test(f.name)) score += 3;
      if (/dehydrated|dried|powder|flour|canned|frozen|imitation|juice/i.test(f.name) && !/dehydrat|dried|powder|flour|canned|frozen|imitation|juice/i.test(text)) score -= 3;
      if (RARE.test(f.name + f.group) && !RARE.test(text)) score -= 8;
      if (f.id[0] === 'c') score += 1;
      if (f.staple) score += 12;
      if (f.used) score += 8 + Math.min(f.used, 10);
      if (f.fav) score += 6;
      hits.push([score, f]);
    }
    return hits.sort((a,b) => b[0]-a[0] || a[1].name.length - b[1].name.length).slice(0, max).map(h => h[1]);
  };
  const exact = run(false);
  return exact.length ? exact : run(true);
}
if (typeof module !== 'undefined') module.exports = { search, index };
