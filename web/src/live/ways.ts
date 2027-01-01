import * as THREE from 'three';
import { lean } from '../engine/lean.ts';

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
/** a list, or a Grow (engine/grow.ts) */ type Numbers = Pick<number[], 'push' | 'length'>;
export function strip(q: [number, number, number][], c: [number, number, number, number], w: number, P: Numbers, C: Numbers, O: Numbers) {
  // plainly written, as a county of trails goes through here while the page opens
  const N = q.length, nx = new Array<number>(N), nz = new Array<number>(N), [r, g, b, a] = c;
  for (let i = 0; i < N; i++) { const s = q[Math.max(0, i - 1)], e = q[Math.min(N - 1, i + 1)], x = e[0] - s[0], z = e[2] - s[2], L = Math.sqrt(x * x + z * z) || 1; nx[i] = -z / L; nz[i] = x / L; }
  for (let i = 0; i + 1 < N; i++) for (let v = 0; v < 6; v++) { const k = v === 2 || v > 3 ? i + 1 : i, s = v === 1 || v === 3 || v === 4 ? -1 : 1, p = q[k]; P.push(p[0], p[1], p[2]); O.push(nx[k] * s, nz[k] * s, w); C.push(r, g, b, a); }
}

/** How much of what lies behind trees and hills may show through them: all of it from above, where a line under a canopy is to be followed, and nothing from the street, where it would shine through every wall as far as the horizon.
 * `over` is the eye's height over the ground in metres, `down` how steeply it looks down, 0 for level and 1 for straight down. */
export function through(over: number, down: number): number { if (over < 12) return 0; const s = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); }; return s(0.1, 0.34, down) * s(12, 60, over + down * 60); }
const onTop: THREE.ShaderMaterial[] = [];
/** Lets the lines that are drawn over everything do so, or hides them behind what stands in front, as `k` of through() says. */
export const showThrough = (k: number) => { for (const m of onTop) m.depthTest = k <= 0.01; };

/** A mesh for ribbons, `faint` times as strong as their colours: `min` is the least width in pixels, kept by setting uMpp, metres per pixel, each frame; from very near none is wider than some twelve pixels, or it would cover what it goes round. With uDay above 0 its colours go deeper and its casings (uCase) stronger, as pale ones are lost on sunlit ground. uDrop is how many metres lower it lies, and it is narrower, when seen from near: a line above the ground stands beside its path in a slanting view. */
export function wayMesh(min: number, depthTest: boolean, order: number, faint = 1): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest, side: THREE.DoubleSide, uniforms: { uFaint: { value: faint }, uMpp: { value: 1 }, uMin: { value: min }, uDay: { value: 0 }, uDrop: { value: 0 }, uCase: { value: new THREE.Vector4(0.1, 0.02, 0.1, 0.85) } }, vertexShader: 'attribute vec4 col; attribute vec3 off; uniform float uMpp,uMin,uDay,uDrop; uniform vec4 uCase; varying vec4 vC; void main(){ vC=off.z<0.?mix(col,uCase,uDay):vec4(mix(col.rgb,pow(col.rgb,vec3(2.4)),uDay),col.a); vec3 p=position; float near=uDrop>0.?1.-smoothstep(.12,.9,uMpp):0.; p.y-=uDrop*near; float edge=off.z<0.?3.5:0.; p.xz+=off.xy*max(min(abs(off.z)*(1.-.45*near),(12.+edge)*uMpp),(uMin+edge)*uMpp)*.5; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); gl_Position.z-=(.0008+.0025*near)*gl_Position.w; }', fragmentShader: 'precision highp float; uniform float uFaint; varying vec4 vC; void main(){ gl_FragColor=vec4(vC.rgb,vC.a*uFaint); }' }));
  if (!depthTest) onTop.push(m.material); m.frustumCulled = false; m.renderOrder = order; m.visible = false; return m;
}
/** The same ribbons as strip() lays, for very many lines: pieces share their corners, which is a fourth of the numbers, and it stops after every few thousand points, so that whoever asks can let a picture be drawn in between. */
export function* sheet(lines: readonly { q: [number, number, number][]; c: { r: number; g: number; b: number } }[], alpha: number, w: number): Generator<void, THREE.BufferGeometry, void> {
  let n = 0, m = 0; for (const { q } of lines) if (q.length > 1) { n += q.length; m += q.length - 1; } const P = new Float32Array(n * 6), O = new Float32Array(n * 6), C = new Uint16Array(n * 8), I = new Uint32Array(m * 6), a = Math.round(alpha * 65535); let v = 0, i = 0, since = 0, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const { q, c } of lines) {
    const N = q.length; if (N < 2) continue; const r = Math.round(c.r * 65535), g = Math.round(c.g * 65535), b = Math.round(c.b * 65535);
    for (let k = 0; k < N; k++, v += 2) {
      const [x, y, z] = q[k], s = q[k ? k - 1 : 0], e = q[k + 1 < N ? k + 1 : k], dx = e[0] - s[0], dz = e[2] - s[2], L = Math.sqrt(dx * dx + dz * dz) || 1, nx = -dz / L, nz = dx / L, p = v * 3, t = v * 4; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
      P[p] = P[p + 3] = x; P[p + 1] = P[p + 4] = y; P[p + 2] = P[p + 5] = z; O[p] = nx; O[p + 1] = nz; O[p + 3] = -nx; O[p + 4] = -nz; O[p + 2] = O[p + 5] = w; C[t] = C[t + 4] = r; C[t + 1] = C[t + 5] = g; C[t + 2] = C[t + 6] = b; C[t + 3] = C[t + 7] = a;
      if (k + 1 < N) { I[i++] = v; I[i++] = v + 1; I[i++] = v + 2; I[i++] = v + 1; I[i++] = v + 3; I[i++] = v + 2; }
    }
    if ((since += N) > 4000) { since = 0; yield; }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('col', new THREE.BufferAttribute(C, 4, true)); g.setAttribute('off', new THREE.BufferAttribute(O, 3)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.boundingSphere = n ? new THREE.Sphere(new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2) : new THREE.Sphere(); return lean(g);
}
export function fillWay(m: THREE.Mesh, P: number[], C: number[], O: number[]) {
  m.geometry.dispose(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('col', new THREE.Float32BufferAttribute(C, 4)); g.setAttribute('off', new THREE.Float32BufferAttribute(O, 3)); m.geometry = lean(g); m.visible = P.length > 0;
}
