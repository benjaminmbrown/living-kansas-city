/** Lines on the ground that can be pointed at: trails, and the edges of fields. Screen positions are pixels, null when behind the camera. */
type P2 = readonly [number, number] | null;

/** How far a point is from a line, in pixels. */
export function nearWay(s: P2[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 1; i < s.length; i++) {
    const a = s[i - 1], b = s[i]; if (!a || !b) continue; const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L)) : 0;
    best = Math.min(best, Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y));
  }
  return best;
}
/** The area in square pixels of a closed line around a point, 0 when the point is outside it or part of it is behind the camera. */
export function insideWay(s: P2[], x: number, y: number): number {
  let inside = false, area = 0;
  for (let i = 1; i < s.length; i++) { const a = s[i - 1], b = s[i]; if (!a || !b) return 0; if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside; area += a[0] * b[1] - b[0] * a[1]; }
  return inside ? Math.abs(area) / 2 : 0;
}
/** Adds a ribbon along `q` to a mesh's position, colour and sideways offset lists. `w` is its width in metres; below zero it is a casing, a little wider than the ribbon over it. */
export function strip(q: [number, number, number][], c: [number, number, number, number], w: number, P: number[], C: number[], O: number[]) {
  const n = q.map((_, i) => { const a = q[Math.max(0, i - 1)], b = q[Math.min(q.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1; return [-(b[2] - a[2]) / L, (b[0] - a[0]) / L]; });
  for (let i = 0; i + 1 < q.length; i++) for (const [k, s] of [[i, 1], [i, -1], [i + 1, 1], [i, -1], [i + 1, -1], [i + 1, 1]]) { P.push(...q[k]); O.push(n[k][0] * s, n[k][1] * s, w); C.push(...c); }
}
