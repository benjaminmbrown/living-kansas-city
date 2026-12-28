import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { COMMON_FRAG, COMMON_VERT, U } from '../engine/env.ts';
import { toX, toZ } from '../../../shared/geo.ts';

/**
 * Monuments of stone, which a tower with windows is wrong for: fluted shafts and plain halls, from a small file that a person writes ("monuments" in city.json). Measures are a
 * survey's, all heights over `foot`, metres above the sea. Lamps at the foot light them at night; a shaft with `steam` has a lit plume on top then. The map's own buildings make way.
 */
export interface Shaft { at: [number, number]; height: number; /** half the width at the foot and under the crown */ foot: number; top: number; /** rounded ribs around it, with deep flutes between */ lobes: number; steam?: 1 }
export interface Hall { ring: [number, number][]; top: number; /** its own ground, metres above the sea, where that is not the place's */ foot?: number; /** where its walls begin, over the foot, for a part that rests on others */ low?: number; /** walls of milky glass, lit from inside at night */ glass?: 1; /** painted metal, as a canopy over a door */ dark?: 1; /** a roof with two slopes on a hall of four corners: how high its ridge is, over the foot. It runs the way of the first side */ ridge?: number; /** instead of two slopes, one from each side of the four, this many metres long as seen from above: they meet in a ridge, or leave a flat roof in the middle where the hall is wider than that */ hip?: number; /** its slopes have red clay tiles */ tiles?: 1; /** what of the middle stays flat has tan gravel in place of dark felt */ gravel?: 1 }
/** Columns, evenly spaced from the first point to the last. */
export interface Row { line: [[number, number], [number, number]]; count: number; height: number; wide: number; /** what they stand on, over the foot */ low?: number }
/** Windows on a wall, evenly spaced, each in the middle of its part of the line; the outside is on the right of who walks along it. */
export interface Windows { line: [[number, number], [number, number]]; count: number; wide: number; high: number; /** over the foot */ sill: number; /** with a half circle on top, within `high` */ round?: 1 }
/** A slab with a curved top, as one step of a ribbed shell: its two sides on the ground, the right one first for who looks along them, and how high the top is over the foot from their first end, 0, to their last, 1. Bright metal on top, stone at the sides. */
export interface Slab { sides: [[[number, number], [number, number]], [[number, number], [number, number]]]; top: [number, number][] }
/** A surface over rows of as many points each: longitude, latitude and height over the foot. Seen from outside the rows run left to right, the lowest first. */
export interface Sheet { rows: [number, number, number][][]; of: 'glass' | 'stone' | 'metal' }
export interface Monument { name: string; foot: number; stone: string; /** how high it is in all, over the foot, where another of these stands on top of it */ tall?: number; shafts?: Shaft[]; halls?: Hall[]; rows?: Row[]; windows?: Windows[]; slabs?: Slab[]; sheets?: Sheet[]; /** straight cables, from one end to the other: longitude, latitude and height over the foot; with a third number they are steel beams that wide */ cables?: [[number, number, number], [number, number, number], number?][]; /** what of the map's own makes way, if that is more than the halls */ covers?: [number, number][] }
export interface MonumentsFile { asOf: string; from: string; places: Monument[] }
const DEEP = 10; // how far down walls go, as the ground around is coarser than the survey

/** How far out a shaft's face is, in parts of its width, `e` around it: wide ribs, the first to the east, narrow flutes between them, and flat bands at the foot and the crown. */
export function rib(e: number, lobes: number, up: number) {
  const t = 1 - Math.abs(((((e / (Math.PI * 2)) * lobes) % 1) + 1) % 1 - 0.5) * 2, flute = Math.max(0, (t - 0.56) / 0.44), band = Math.min(1, Math.max(0, (up - 0.05) / 0.06)) * Math.min(1, Math.max(0, (0.955 - up) / 0.02)); return 1 - 0.36 * Math.sqrt(1 - (1 - flute) ** 2) * band;
}
/** One plain column with a base and a wider head. */
export function column(x: number, z: number, foot: number, height: number, wide: number): Made {
  const o: Made = { p: [], h: [], s: [], i: [] }, N = 14, rows: [number, number][] = [[-0.1, 1.2], [0.03, 1.2], [0.031, 1], [0.94, 0.86], [0.941, 1.05], [1, 1.25], [1, 0]];
  rows.forEach(([v, k], j) => { for (let q = 0; q <= N; q++) { const e = (q / N) * Math.PI * 2; o.p.push(x + (Math.cos(e) * k * wide) / 2, foot + v * height, z + (Math.sin(e) * k * wide) / 2); o.h.push(Math.max(0, v)); o.s.push(1); if (j && q) { const b = j * (N + 1) + q, a = b - N - 1; o.i.push(a - 1, b - 1, a, a, b - 1, b); } } });
  return o;
}
export interface Made { p: number[]; h: number[]; /** how open to the light, less down in a flute */ s: number[]; i: number[]; /** which corners are a sloping roof's */ roof?: [number, number]; /** what a corner is made of, where that is not the same all over: see `glass` below */ of?: number[]; /** metres along and up a sheet, for the frames of its panes */ g?: number[] }
/** Panes just before a wall. */
export function windows(w: Windows, foot: number): Made {
  const o: Made = { p: [], h: [], s: [], i: [] }, [ax, az, bx, bz] = [toX(w.line[0][0]), toZ(w.line[0][1]), toX(w.line[1][0]), toZ(w.line[1][1])], l = Math.hypot(bx - ax, bz - az) || 1, dx = (bx - ax) / l, dz = (bz - az) / l, r = w.wide / 2, up = w.round ? w.high - r : w.high;
  const edge: [number, number][] = [[-r, 0], [r, 0], [r, up]]; if (w.round) for (let k = 1; k < 12; k++) edge.push([Math.cos((k / 12) * Math.PI) * r, up + Math.sin((k / 12) * Math.PI) * r]); edge.push([-r, up]);
  for (let k = 0; k < w.count; k++) { const t = ((k + 0.5) / w.count) * l, n = o.h.length; for (const [a, y] of edge) { o.p.push(ax + dx * (t + a) - dz * 0.12, foot + w.sill + y, az + dz * (t + a) + dx * 0.12); o.h.push(0.5); o.s.push(1); } for (let j = 2; j < edge.length; j++) o.i.push(n, n + j - 1, n + j); /* a number of its own, by which its light goes out at night */ const own = Math.abs(Math.sin((ax + dx * t) * 12.9898 + (az + dz * t) * 78.233 + w.sill * 37.7) * 43758.5453) % 1; for (let j = 0; j < edge.length; j++) (o.g ??= []).push(own, 0); }
  return o;
}
export function slab(l: Slab, foot: number, most: number): Made & { top: number } {
  const o: Made = { p: [], h: [], s: [], i: [] }, [a, b] = l.sides.map(([p, q]) => [toX(p[0]), toZ(p[1]), toX(q[0]), toZ(q[1])]), put = (e: number[], t: number, y: number) => { o.p.push(e[0] + (e[2] - e[0]) * t, foot + y, e[1] + (e[3] - e[1]) * t); o.h.push(Math.max(0, y / most)); o.s.push(1); return o.h.length - 1; };
  for (const k of [0, 2]) { const x = b[k] - a[k], z = b[k + 1] - a[k + 1], w = 0.05 / (Math.hypot(x, z) || 1); a[k] -= x * w; a[k + 1] -= z * w; b[k] += x * w; b[k + 1] += z * w; } // a little into its neighbours, so that no light comes between
  l.top.forEach(([t, y], k) => { put(a, t, y); const n = put(b, t, y); if (k) o.i.push(n - 3, n - 1, n - 2, n - 2, n - 1, n); }); const top = o.h.length;
  for (const [e, out] of [[a, 1], [b, 0]] as [number[], number][]) l.top.forEach(([t, y], k) => { put(e, t, -DEEP); const n = put(e, t, y); if (k) out ? o.i.push(n - 3, n - 1, n - 2, n - 2, n - 1, n) : o.i.push(n - 3, n - 2, n - 1, n - 2, n, n - 1); });
  for (const [[t, y], c, d] of [[l.top[0], b, a], [l.top[l.top.length - 1], a, b]] as [[number, number], number[], number[]][]) { const n = put(c, t, -DEEP); put(d, t, -DEEP); put(d, t, y); put(c, t, y); o.i.push(n, n + 1, n + 2, n, n + 2, n + 3); }
  return { ...o, top };
}
/** A cable, as two thin bands across each other, so that it shows from every side. */
export function cable([a, b]: [[number, number, number], [number, number, number]], foot: number, wide = 0.2): Made {
  const o: Made = { p: [], h: [], s: [], i: [] }, A = new THREE.Vector3(toX(a[0]), foot + a[2], toZ(a[1])), B = new THREE.Vector3(toX(b[0]), foot + b[2], toZ(b[1])), d = B.clone().sub(A).normalize(), u = new THREE.Vector3(0, 1, 0).cross(d); if (u.lengthSq() < 1e-6) u.set(1, 0, 0); u.normalize(); const v = d.clone().cross(u);
  for (const w of [u, v]) { const n = o.h.length; for (const [e, k] of [[A, -1], [A, 1], [B, 1], [B, -1]] as [THREE.Vector3, number][]) { const q = e.clone().addScaledVector(w, (k * wide) / 2); o.p.push(q.x, q.y, q.z); o.h.push(1); o.s.push(1); } o.i.push(n, n + 1, n + 2, n, n + 2, n + 3); } return o;
}
export function sheet(l: Sheet, foot: number, most: number): Made {
  const o = { p: [], h: [], s: [], i: [], g: [] } as Made & { g: number[] }, w = l.rows[0].length; l.rows.forEach((r, j) => r.forEach(([lon, lat, y], k) => { o.p.push(toX(lon), foot + y, toZ(lat)); const n = j * w + k, far = (m: number) => Math.hypot(o.p[n * 3] - o.p[m * 3], o.p[n * 3 + 1] - o.p[m * 3 + 1], o.p[n * 3 + 2] - o.p[m * 3 + 2]); /* the panes line up from the bottom to the top */ o.g.push(j ? o.g[k * 2] : k ? o.g[k * 2 - 2] + far(k - 1) : 0, j ? o.g[(n - w) * 2 + 1] + far(n - w) : 0); o.h.push(Math.max(0, y / most)); o.s.push(1); if (j && k) { o.i.push(n - w - 1, n - w, n, n - w - 1, n, n - 1); } })); return o;
}
export function shaft(s: Shaft, foot: number): Made {
  const o: Made = { p: [], h: [], s: [], i: [] }, x = toX(s.at[0]), z = toZ(s.at[1]), N = s.lobes * 24, crown = 0.955, rows: [number, number][] = [[-DEEP / s.height, 1.02], [0.02, 1.02], [0.021, 1], [0.05, 1], [0.08, 1], [0.11, 1], [0.3, 1], [0.5, 1], [0.7, 1], [0.86, 1], [0.935, 1], [crown, 1], [0.956, 0.93], [0.985, 0.9], [0.986, 0.8], [1, 0.76], [1, 0.45], [0.985, 0]];
  rows.forEach(([v, k], j) => { const wide = (s.foot + (s.top - s.foot) * Math.min(1, Math.max(0, v))) * k; for (let q = 0; q <= N; q++) { const e = (q / N) * Math.PI * 2, k0 = rib(e, s.lobes, v), r = wide * k0; o.s.push(1 - (1 - k0) * 1.15); o.p.push(x + Math.cos(e) * r, foot + v * s.height, z + Math.sin(e) * r); o.h.push(v); if (j && q) { const b = j * (N + 1) + q, a = b - N - 1; o.i.push(a - 1, b - 1, a, a, b - 1, b); } } });
  return o;
}
export function hall(l: Hall, foot: number): Made {
  const o: Made = { p: [], h: [], s: [], i: [] }, q = l.ring.map(([lon, lat]) => new THREE.Vector2(toX(lon), toZ(lat))), top = foot + l.top, from = foot + (l.low ?? -DEEP); if (turn(q.flatMap((v) => [v.x, v.y])) > 0) q.reverse(); // so that walls look out and roofs up
  const put = (v: THREE.Vector2, y: number, h: number) => { o.p.push(v.x, y, v.y); o.h.push(h); o.s.push(1); return o.h.length - 1; };
  q.forEach((a, k) => { const b = q[(k + 1) % q.length], n = put(a, from, 0.8); put(b, from, 0.8); put(b, top, 1); put(a, top, 1); o.i.push(n, n + 1, n + 2, n, n + 2, n + 3); });
  if (l.ridge !== undefined && l.hip && q.length === 4) {
    const mid = (a: number, b: number) => q[a].clone().sub(q[b]), side = mid(1, 0), deep = mid(3, 0), w = side.length(), d = deep.length(), run = Math.min(l.hip, w / 2, d / 2), rise = foot + l.ridge - top, over = 0.7; side.divideScalar(w); deep.divideScalar(d); o.of = o.h.map(() => 0);
    const ring = (by: number) => q.map((v, k) => v.clone().addScaledVector(side, k === 0 || k === 3 ? by : -by).addScaledVector(deep, k < 2 ? by : -by)), out = ring(-over), inn = ring(run), low = top - (rise / run) * over;
    for (let k = 0; k < 4; k++) { const m = (k + 1) % 4, n = put(out[k], low, 1); put(out[m], low, 1); put(inn[m], top + rise, 1); put(inn[k], top + rise, 1); o.i.push(n, n + 1, n + 2, n, n + 2, n + 3); for (let j = 0; j < 4; j++) o.of.push(l.tiles ? 7 : 3); }
    if (run < Math.min(w, d) / 2 - 0.05) { const n = o.h.length, y = top + rise - 0.35; inn.forEach((v) => put(v, y, 1)); o.i.push(n, n + 1, n + 2, n, n + 2, n + 3); inn.forEach((v, k) => { const m = inn[(k + 1) % 4], a = put(v, y, 1); put(m, y, 1); put(m, top + rise, 1); put(v, top + rise, 1); o.i.push(a, a + 2, a + 1, a, a + 3, a + 2); }); while (o.of.length < o.h.length) o.of.push(l.gravel ? 9 : 8); }
    return o;
  }
  if (l.ridge !== undefined && q.length === 4) { // the ring may have been turned round, but its first side still lies along the ridge
    const y = foot + l.ridge, m = q[0].clone().add(q[3]).multiplyScalar(0.5), k = q[1].clone().add(q[2]).multiplyScalar(0.5), face = (...c: [THREE.Vector2, number][]) => { const n = c.map(([v, h]) => put(v, h, 1)); for (let j = 2; j < n.length; j++) o.i.push(n[0], n[j - 1], n[j]); };
    const n = o.h.length; face([q[0], top], [q[1], top], [k, y], [m, y]); face([q[2], top], [q[3], top], [m, y], [k, y]); o.roof = [n, o.h.length]; face([q[3], top], [q[0], top], [m, y]); face([q[1], top], [q[2], top], [k, y]); return o;
  }
  const c = q.reduce((s, v) => s.add(v), new THREE.Vector2()).divideScalar(q.length), lid = q.map((v) => put(v, top, 1)), inn = q.map((v) => put(v.clone().lerp(c, 0.05), top, 1)), low = q.map((v) => put(v.clone().lerp(c, 0.05), top - 0.7, 1)); q.forEach((_, k) => { const m = (k + 1) % q.length; o.i.push(lid[k], lid[m], inn[m], lid[k], inn[m], inn[k], inn[k], inn[m], low[m], inn[k], low[m], low[k]); }); for (const [a, b, d] of THREE.ShapeUtils.triangulateShape(q, [])) o.i.push(low[a], low[d], low[b]);
  return o;
}

const FRAG = COMMON_FRAG + `varying vec3 vW,vN; varying float vH,vS,vG; varying vec2 vQ; uniform vec3 stone;
void main(){ REFLCLIP vec3 n=normalize(vN); float row=vW.y/1.1, w=fwidth(row), joint=(1.-smoothstep(.02,.06,min(fract(row),1.-fract(row))))*(1.-smoothstep(.15,.5,w)); vec3 a=stone*(.92+.12*noise(vec2(vW.x+vW.z,vW.y)*.5)+.06*noise(vW.xz*.07))*(1.-.16*joint)*vS;
 a=mix(a,vec3(.86,.89,.93),uSnow*smoothstep(.45,.85,n.y)); float side=1.-smoothstep(.3,.8,abs(n.y)); vec3 c=lit(a,n,vW,1.)+a*vec3(1.,.87,.66)*uLamps*side*mix(.9,.22,smoothstep(0.,1.,vH)); if(vG>7.5) c=lit(mix((vG>8.5?vec3(.30,.245,.165):vec3(.085,.088,.095))*(.85+.2*noise(vW.xz*.31)+.12*noise(vW.xz*2.1)),vec3(.86,.89,.93),uSnow),n,vW,1.);
 else if(vG>6.5){ vec2 g=vec2(dot(vW.xz,normalize(vec2(-n.z,n.x)+1e-5))/.32,vW.y/.21), f=fwidth(g); float t=fract(g.x)-.5, fine=1.-smoothstep(.25,.8,f.x), near=1.-smoothstep(.25,.8,f.y), own=fract(sin(dot(floor(g),vec2(12.9898,78.233)))*43758.5453); vec3 m=mix(vec3(.30,.118,.075),vec3(.40,.205,.140),.55*noise(vW.xz*.16+3.)+.45*mix(.5,own,fine*near)); m*=1.-.5*smoothstep(.3,.5,abs(t))*fine; m*=1.-.3*smoothstep(.72,1.,fract(g.y))*near; m*=.93+.14*noise(vW.xz*.05);
  vec3 q=normalize(n+vec3(-n.z,0.,n.x)*(t*1.1*fine)); c=lit(mix(m,vec3(.86,.89,.93),uSnow*smoothstep(.45,.85,n.y)),q,vW,1.); }
 else if(vG>5.5){ vec2 g=vQ/vec2(2.6,2.9), f=fwidth(g), e=min(fract(g),1.-fract(g)); float bar=max((1.-smoothstep(.012,.035,e.x))*(1.-smoothstep(.2,.6,f.x)),(1.-smoothstep(.012,.035,e.y))*(1.-smoothstep(.2,.6,f.y))); vec3 v=normalize(cameraPosition-vW); float k=pow(1.-abs(dot(n,v)),3.); c=lit(mix(mix(vec3(.07,.11,.12)*(.55+.9*noise(floor(g)*3.7)),vec3(.3,.32,.32),bar),vec3(.86,.89,.93),uSnow*smoothstep(.45,.85,n.y)),n,vW,1.)+uSkyCol*(.1+.45*k)*(1.-bar)*(1.-uLamps)+vec3(1.,.78,.5)*uLamps*mix(.07,.42,side)*(1.-.6*bar)*(.12+1.1*pow(noise(floor(g)*vec2(.23,.9)+3.),1.6)); }
 else if(vG>4.5){ float g=vW.y/.9, f=fwidth(g), seam=smoothstep(.985,.9,abs(n.y))*(1.-smoothstep(.03,.08,min(fract(g),1.-fract(g))))*(1.-smoothstep(.2,.6,f)); vec3 v=normalize(cameraPosition-vW), r=reflect(-v,n); vec3 m=mix(vec3(.5,.52,.55)*(1.-.18*seam)*(.93+.1*noise(vec2(floor(g)*7.,dot(vW.xz,vec2(.21,.17))))),vec3(.86,.89,.93),uSnow*smoothstep(.6,.95,n.y)); c=lit(m,n,vW,1.)+(uSkyCol*.42*smoothstep(-.2,.9,r.y)+uSunCol*.3*pow(max(dot(r,uSunDir),0.),14.)*smoothstep(0.,.25,dot(n,uSunDir)))*(1.-uLamps)+m*vec3(1.,.8,.55)*uLamps*mix(.5,.1,smoothstep(0.,.9,vH)); }
 else if(vG>3.5) c=lit(mix(vec3(.05,.085,.075),vec3(.86,.89,.93),uSnow*smoothstep(.45,.85,n.y)),n,vW,1.);
 else if(vG>2.5){ float g=dot(vW.xz,normalize(vec2(-n.z,n.x)+1e-5))/1.6, f=fwidth(g), seam=(1.-smoothstep(.08,.2,min(fract(g),1.-fract(g))))*(1.-smoothstep(.2,.7,f)); c=lit(mix(stone*vec3(.86,.84,.78)*(1.-.22*seam),vec3(.86,.89,.93),uSnow*smoothstep(.45,.85,n.y)),n,vW,1.); }
 else if(vG>1.5){ vec2 g=vec2(dot(vW.xz,normalize(vec2(-n.z,n.x)+1e-5))/1.05,vW.y/1.3), f=fwidth(g), e=min(fract(g),1.-fract(g)); float bar=max((1.-smoothstep(.05,.1,e.x))*(1.-smoothstep(.2,.6,f.x)),(1.-smoothstep(.04,.08,e.y))*(1.-smoothstep(.2,.6,f.y))); c=lit(mix(vec3(.035,.045,.05),vec3(.07,.1,.09),bar),n,vW,1.)+uSkyCol*.05*(1.-bar)+vec3(1.,.74,.42)*uLamps*.5*(1.-.8*bar)*(.8+.3*noise(g*.35))*step(vQ.x,mix(.85,.07,smoothstep(21.,25.5,uHour<12.?uHour+24.:uHour))+.6*smoothstep(28.8,31.,uHour<12.?uHour+24.:uHour)); /* few stay lit into the night, and some are lit again before dawn */ }
 else if(vG>.5){ float across=dot(vW.xz,normalize(vec2(-n.z,n.x)+1e-5))/.42, fine=fwidth(across), rib=(1.-smoothstep(.06,.16,min(fract(across),1.-fract(across))))*(1.-smoothstep(.2,.6,fine)); vec3 m=side>.5?vec3(.6,.66,.64)*(1.-.22*rib):vec3(.42,.44,.43); m=mix(m,vec3(.86,.89,.93),uSnow*smoothstep(.45,.85,n.y)); c=lit(m,n,vW,1.)+side*uLamps*vec3(1.,.9,.66)*.5*(1.-.3*rib)*(.86+.14*noise(vec2(across*.05,vW.y*.3))); } c=fog(c,vW,cameraPosition); float sum=c.x+c.y+c.z; if(isnan(sum)||isinf(sum)||sum<=0.) c=stone*(.25+.5*uSkyCol); /* a sliver seen edge on has no numbers to go by */ if(uXray>.01) c=mix(c,c*.3+vec3(.008,.016,.026),uXray); gl_FragColor=vec4(c,1.); }`;
/** Steam: a card that turns to the eye, blown one way and coming apart as it rises. */
const STEAM = COMMON_FRAG + `varying vec2 vP; void main(){ float t=uTime*.55, y=vP.y; vec2 q=vec2(vP.x*2.2+noise(vec2(y*2.4-t,3.))*.5*y,y*2.6-t*1.4); float d=noise(q*1.7)*.6+noise(q*4.1+7.)*.4, wide=.22+.62*y, k=smoothstep(wide,wide*.25,abs(vP.x))*(1.-y)*smoothstep(0.,.08,y); k*=smoothstep(.18,.75,d+.35*(1.-y)); gl_FragColor=vec4(mix(vec3(1.,.45,.14),vec3(1.,.72,.42),y)*k*1.1*uLamps,0.); }`;

export class Monuments {
  constructor(private en: Engine) {}
  load(d: MonumentsFile) {
    for (const m of d.places) {
      const P: number[] = [], H: number[] = [], S: number[] = [], K: number[] = [], Q: number[] = [], I: number[] = [], most = high(m), shafts = m.shafts ?? [], halls = m.halls ?? [], cols = (m.rows ?? []).flatMap((r) => Array.from({ length: r.count }, (_, k) => { const t = r.count > 1 ? k / (r.count - 1) : 0, [a, b] = r.line; return column(toX(a[0] + (b[0] - a[0]) * t), toZ(a[1] + (b[1] - a[1]) * t), m.foot + (r.low ?? 0), r.height, r.wide); }));
      for (const o of [...shafts.map((s) => shaft(s, m.foot)), ...halls.map((l) => ({ ...hall(l, l.foot ?? m.foot), glass: l.glass ?? (l.dark ? 4 : 0) })), ...cols, ...(m.windows ?? []).map((w) => ({ ...windows(w, m.foot), glass: 2 })), ...(m.slabs ?? []).map((l) => slab(l, m.foot, most)), ...(m.cables ?? []).map((l) => ({ ...cable([l[0], l[1]], m.foot, l[2]), glass: l[2] ? 5 : 4 })), ...(m.sheets ?? []).map((l) => ({ ...sheet(l, m.foot, most), glass: { glass: 6, metal: 5, stone: 0 }[l.of] }))] as (Made & { glass?: number; top?: number })[]) { o.h.forEach((_, k) => K.push(o.of ? o.of[k] : k < (o.top ?? 0) ? 5 : o.roof && k >= o.roof[0] && k < o.roof[1] ? 3 : o.glass ?? 0)); const n = H.length; P.push(...o.p); H.push(...o.h); S.push(...o.s); Q.push(...(o.g ?? o.h.flatMap(() => [0, 0]))); for (const i of o.i) I.push(n + i); }
      const g = new THREE.BufferGeometry(), c = new THREE.Color(m.stone); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('up01', new THREE.Float32BufferAttribute(H, 1)); g.setAttribute('glass', new THREE.Float32BufferAttribute(K, 1)); g.setAttribute('open', new THREE.Float32BufferAttribute(S, 1)); g.setAttribute('grid', new THREE.Float32BufferAttribute(Q, 2)); g.setIndex(I); g.computeVertexNormals(); g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...U, stone: { value: new THREE.Vector3(c.r, c.g, c.b) } }, vertexShader: COMMON_VERT + 'attribute float up01,open,glass; attribute vec2 grid; varying vec3 vW,vN; varying float vH,vS,vG; varying vec2 vQ; void main(){ vQ=grid; vH=up01; vS=open; vG=glass; vN=normal; vW=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: FRAG }));
      mesh.userData.depth = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'void main(){ gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: 'void main(){ gl_FragColor=vec4(1.); }' }); this.en.scene.add(mesh); this.en.casters.push(mesh);
      for (const s of shafts) if (s.steam) {
        const q = new THREE.PlaneGeometry(2, 1); q.translate(0, 0.5, 0); const o = new THREE.Mesh(q, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { ...U }, vertexShader: COMMON_VERT + 'varying vec2 vP; void main(){ vP=position.xy; vec3 o=(modelMatrix*vec4(0.,0.,0.,1.)).xyz, e=cameraPosition-o; vec2 s=normalize(vec2(e.z,-e.x)+1e-4); vec3 w=o+vec3(s.x,0.,s.y)*position.x*5.5+vec3(0.,position.y*11.,0.); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }', fragmentShader: STEAM }));
        o.position.set(toX(s.at[0]), m.foot + s.height - 1, toZ(s.at[1])); o.frustumCulled = false; o.renderOrder = 6; this.en.scene.add(o); this.en.onFrame.push(() => { const p = this.en.rig.pose; o.visible = U.uLamps.value > 0.05 && Math.hypot(p.x - o.position.x, p.z - o.position.z) < 6000; });
      }
    }
    this.en.sDirty = true; const flat = (r: [number, number][]) => r.flatMap(([lon, lat]) => [toX(lon), toZ(lat)]); return d.places.flatMap((m) => m.covers ? [{ ring: grow(flat(m.covers), 0.6), tall: high(m), gone: 1 as const }] : [...(m.shafts ?? []).map((s) => ({ ring: around(s), tall: s.height })), ...(m.halls ?? []).filter((q) => q.low === undefined).map((q) => ({ ring: grow(flat(q.ring), 0.6), tall: q.top }))].map((q) => ({ ...q, gone: 1 as const })));
  }
}
/** The highest point of it, over the foot. */
const high = (m: Monument) => m.tall ?? Math.max(1, ...(m.halls ?? []).map((q) => q.ridge ?? q.top), ...(m.shafts ?? []).map((q) => q.height), ...(m.slabs ?? []).flatMap((q) => q.top.map(([, y]) => y)), ...(m.sheets ?? []).flatMap((q) => q.rows.flat().map(([, , y]) => y)));
/** What the map has where a shaft stands is seldom drawn as exactly, so all that is whole within a few metres of it goes. */
export const around = (s: Shaft) => Array.from({ length: 16 }, (_, k) => { const e = (k / 8) * Math.PI, r = s.foot + 5; return [toX(s.at[0]) + Math.cos(e) * r, toZ(s.at[1]) + Math.sin(e) * r]; }).flat();
/** Whether a ring x, z, x, z, .. has a point in it. */
/** Whether a building with its middle there is the one with this outline: the middle of a curved one lies outside it. */
export const same = (ring: number[], x: number, z: number) => { if (inside(ring, x, z)) return true; const m = [0, 1].map((k) => { let a = Infinity, b = -Infinity; for (let i = k; i < ring.length; i += 2) { a = Math.min(a, ring[i]); b = Math.max(b, ring[i]); } return (a + b) / 2; }); return Math.hypot(m[0] - x, m[1] - z) < 6; };
export function inside(r: number[], x: number, z: number) { let odd = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) odd = !odd; return odd; }
/** Twice the area of a ring x, z, x, z, .., above 0 if it runs from x towards z. */
const turn = (r: number[]) => { let a = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) a += r[j] * r[i + 1] - r[i] * r[j + 1]; return a; };
/** A ring with every side moved out by `by`, so that corners on its line are inside. */
export function grow(r: number[], by: number) {
  const n = r.length / 2, way = turn(r) > 0 ? 1 : -1, side = (k: number) => { const a = ((k + n) % n) * 2, b = ((k + 1) % n) * 2, x = r[b] - r[a], z = r[b + 1] - r[a + 1], l = Math.hypot(x, z) || 1; return [(z / l) * way, (-x / l) * way]; };
  return Array.from({ length: n }, (_, k) => { const [a, b] = side(k - 1), [c, d] = side(k), m = by / Math.max(0.35, 1 + a * c + b * d); return [r[k * 2] + (a + c) * m, r[k * 2 + 1] + (b + d) * m]; }).flat();
}
