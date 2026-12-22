/**
 * How well a name answers what was typed: 5 the same, 3 starts with it, 2 a word starts with it, 1 it is in there somewhere, 0 not.
 * Streets are written out on the map ("West 119th Street") and typed short ("w 119th st"), so both are also compared in short form.
 */
const SHORT: Record<string, string> = {
  north: 'n', south: 's', east: 'e', west: 'w', northeast: 'ne', northwest: 'nw', southeast: 'se', southwest: 'sw',
  street: 'st', saint: 'st', avenue: 'ave', av: 'ave', boulevard: 'blvd', road: 'rd', drive: 'dr', parkway: 'pkwy', highway: 'hwy', terrace: 'ter', terr: 'ter',
  court: 'ct', lane: 'ln', place: 'pl', circle: 'cir', trafficway: 'trfy', square: 'sq', mount: 'mt', fort: 'ft',
};
export const short = (s: string) => s.toLowerCase().replace(/[.,'\u2019]/g, '').split(/\s+/).filter(Boolean).map((w) => SHORT[w] ?? w).join(' ');
const score = (t: string, q: string) => (t === q ? 5 : t.startsWith(q) ? 3 : t.includes(' ' + q) ? 2 : 0);

/** A scorer for one typed text. A single word is never shortened: "north" would become "n" and match half the map. */
export function matcher(typed: string, memo = new Map<string, string>()) {
  const q = typed.trim().toLowerCase(), words = short(q), two = words.includes(' ');
  return (s: string) => {
    const t = s.toLowerCase(), plain = score(t, q) || (t.includes(q) ? 1 : 0); if (!two || plain > 1) return plain;
    let k = memo.get(s); if (k === undefined) { if (memo.size > 60000) memo.clear(); memo.set(s, (k = short(s))); }
    return Math.max(plain, score(k, words));
  };
}
