import * as THREE from 'three';
import { U } from './env.ts';
import { BULB_GLSL, bulbUniforms, plays } from './decor.ts';
import { HOME_GLSL, LAMP_GLSL, lampKind, LAMPS } from './lamps.ts';

/**
 * The light that lamps throw on the ground around the view, drawn from straight above into one picture (uLightMap over uLightBox).
 * Ground, walls and trees then take it from there in their own colours (`lampLight` in env.ts). Each tree near a lamp puts a soft
 * streak of shade into it, pointing away from the lamp. The discs of glow.ts stay in use beyond the picture and where it is off.
 * It is redrawn only when the view moves by a few cells, more of the city arrives or the season changes, and never by day.
 */
const BOX = `uniform vec4 uBox; vec4 above(vec2 xz){ return vec4((xz-uBox.xy)/uBox.z*2.-1.,0.,1.); }`, uBox = { value: new THREE.Vector4(0, 0, 1, 0) };
const pool = new THREE.ShaderMaterial({
  uniforms: { uBox, uHour: U.uHour }, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  vertexShader: LAMP_GLSL + HOME_GLSL + BOX + `uniform float uHour; attribute vec4 iGlow; attribute float iKind; varying vec2 vP; varying vec3 vC;
    void main(){ vP=position.xz; int k=int(iKind-.5); float reach=iKind<.5?1.:LAMP_H[k].y; vC=iKind<.5?vec3(1.,.74,.46)*.9*homeLight(-iKind,uHour):LAMP[k].rgb*LAMP[k].a*min(1.,14./reach)*1.7;
      vec4 w=modelMatrix*vec4(vec3(iGlow.x,iGlow.y,iGlow.z)+vec3(position.x,0.,position.z)*(iKind>.5?reach:iGlow.w),1.); gl_Position=iKind>.5&&fract(iKind)>.2?vec4(2.,2.,2.,1.):above(w.xz); }`,
  // light on flat ground from a lamp at height h falls as (1+d²/h²)^-3/2; reach is about three heights, and it ends softly there
  fragmentShader: `precision highp float; varying vec2 vP; varying vec3 vC; void main(){ float d=dot(vP,vP); if(d>1.) discard; gl_FragColor=vec4(vC*pow(1.+d*5.,-1.5)*(1.-d)*(1.-d),0.); }`,
});
/** Shade: takes away a part of the light that is there. Rows of [x, z, along x, along z], [half width at the trunk, how much wider at the end, 0, 0]. */
const shade = new THREE.ShaderMaterial({
  uniforms: { uBox, uLeaf: U.uLeaf }, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcColorFactor,
  vertexShader: BOX + `attribute vec4 iFrom,iWide; uniform float uLeaf; varying vec2 vP; varying float vK;
    void main(){ float s=position.x, t=position.z*.5+.5; vP=vec2(s,t); vK=mix(.3,.8,uLeaf); vec2 a=iFrom.zw, n=normalize(vec2(-a.y,a.x)); vec4 w=modelMatrix*vec4(iFrom.x,0.,iFrom.y,1.); gl_Position=above(w.xz+a*t+n*s*iWide.x*(1.+iWide.y*t)); }`,
  fragmentShader: `precision highp float; varying vec2 vP; varying float vK; void main(){ float s=1.-vP.x*vP.x, k=vK*s*smoothstep(0.,.12,vP.y)*(1.-vP.y*vP.y); gl_FragColor=vec4(vec3(k),0.); }`,
});
/** Holiday lights: every fourth bulb of a string stands for its neighbours and throws its colour on what is near. Not from a tower, whose strings hang too high. */
export const SPILL = { /** metres */ reach: 7, power: 0.085, /** times a second that strings which play are drawn again, seen from nearer than `near` metres */ rate: 12, near: 1400 };
const spill = new THREE.ShaderMaterial({
  uniforms: { uBox, uTexel: { value: 1 }, ...bulbUniforms }, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  vertexShader: BULB_GLSL + BOX + `attribute vec4 bulb; uniform float uTexel; varying vec3 vC;
    void main(){ vec4 n=whole(bulb), w=modelMatrix*vec4(n.xyz/16.,1.), b=bulbLight(n.w,4.); gl_Position=b.a>.5&&b.a<1.5?above(w.xz):vec4(2.,2.,2.,1.); gl_PointSize=max(1.,${(SPILL.reach * 2).toFixed(1)}/uTexel); vec3 c=b.rgb*b.rgb/max(max(b.r,max(b.g,b.b)),.01); vC=c*1.6/(.6+c.r+c.g+c.b)* /* a white string outshines a red one less than its numbers say */ ${SPILL.power.toFixed(3)}*(n.w<0.?.6:1.); /* the fully lit places are streets of taller buildings */ }`,
  fragmentShader: `precision highp float; varying vec3 vC; void main(){ vec2 p=gl_PointCoord*2.-1.; float d=dot(p,p); if(d>1.) discard; gl_FragColor=vec4(vC*(1.-d)*(1.-d),0.); }`,
});
/** The light of a sports ground's lamps, which hang high all around it: even over the field, and soft at its edge. */
const flood = new THREE.ShaderMaterial({ uniforms: { uBox }, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  vertexShader: BOX + 'varying vec2 vP; void main(){ vP=position.xz; vec4 w=modelMatrix*vec4(position,1.); gl_Position=above(w.xz); }', fragmentShader: 'precision highp float; varying vec2 vP; void main(){ gl_FragColor=vec4(vec3(1.,.98,.93)*.7*(1.-smoothstep(.55,1.,length(vP))),0.); }' });
/** One for Engine.floods: `r` metres around x, z. */
export function floodMesh(x: number, z: number, r: number): THREE.Mesh { const o = new THREE.Mesh(QUAD, flood); o.position.set(x, 0, z); o.scale.set(r, 1, r); o.userData.flood = true; o.matrixAutoUpdate = false; o.updateMatrix(); o.updateMatrixWorld(true); return o; }
const copy = new THREE.ShaderMaterial({ uniforms: { uFrom: { value: null as THREE.Texture | null } }, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vU; void main(){ vU=position.xz*.5+.5; gl_Position=vec4(position.xz,0.,1.); }', fragmentShader: 'precision highp float; uniform sampler2D uFrom; varying vec2 vU; void main(){ gl_FragColor=texture2D(uFrom,vU); }', side: THREE.DoubleSide });
const QUAD = (() => { const g = new THREE.PlaneGeometry(2, 2); g.rotateX(-Math.PI / 2); return g; })();

/** What draws into the light map, by the shape it is drawn on: to build these programs before the first lamp is near. Left to the first drawing, the page stood still for about 0.2 s at one of them. */
export const lightMakers = () => ({ plain: [pool, shade], sheet: [flood, copy], points: [spill] });

/** The shade each tree throws from the lamps near it: at most the two nearest lamps, which are the ones that matter. Lamps and trees in metres in
 * the tile's frame; `trees` rows of [x, z, height, crown radius]. */
export function shades(lamps: { x: number; z: number; kind: number }[], trees: ArrayLike<number>, most = 12000): { from: Float32Array; wide: Float32Array } {
  const C = 40, at = (a: number, b: number) => a * 4096 + b, grid = new Map<number, typeof lamps>(), from: number[] = [], wide: number[] = [];
  for (const l of lamps) { const k = at(Math.floor(l.x / C), Math.floor(l.z / C)); (grid.get(k) ?? grid.set(k, []).get(k)!).push(l); }
  for (let i = 0; i + 3 < trees.length && wide.length / 4 < most; i += 4) {
    const x = trees[i], z = trees[i + 1], h = trees[i + 2], r = trees[i + 3], near: [number, typeof lamps[0]][] = [];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const l of grid.get(at(Math.floor(x / C) + a, Math.floor(z / C) + b)) ?? []) { const d = Math.hypot(x - l.x, z - l.z); if (d > 0.8 && d < LAMPS[l.kind].reach) near.push([d, l]); }
    for (const [d, l] of near.sort((p, q) => p[0] - q[0]).slice(0, 2)) {
      // the tip of a tree lower than the lamp shades as far as the line from the lamp over it reaches; a taller one to the end of the light
      const { height: H, reach } = LAMPS[l.kind], end = Math.min(reach, h >= H * 0.95 ? reach : (d * H) / (H - h)), len = end - d; if (len < 1) continue;
      from.push(x, z, ((x - l.x) / d) * len, ((z - l.z) / d) * len); wide.push(Math.min(r, 4), Math.min(3, len / d), 0, 0);
    }
  }
  return { from: new Float32Array(from), wide: new Float32Array(wide) };
}
/** A tile's shade, as one drawing. It is only ever drawn into the light map. */
export function shadeMesh(s: ReturnType<typeof shades>, at: THREE.Vector3): THREE.Mesh | null {
  const n = s.wide.length / 4; if (!n) return null; const g = new THREE.InstancedBufferGeometry(); g.index = QUAD.index; g.setAttribute('position', QUAD.getAttribute('position'));
  g.setAttribute('iFrom', new THREE.InstancedBufferAttribute(s.from, 4)); g.setAttribute('iWide', new THREE.InstancedBufferAttribute(s.wide, 4)); g.instanceCount = n;
  const o = new THREE.Mesh(g, shade); o.position.copy(at); o.matrixAutoUpdate = false; o.updateMatrix(); o.updateMatrixWorld(true); o.frustumCulled = false; o.visible = false; o.userData.shade = true; return o;
}
export const lampsOf = (l: ArrayLike<number>, scale: number, norm: number) => Array.from({ length: l.length / 4 }, (_, i) => ({ x: (l[i * 4] / norm) * scale, z: (l[i * 4 + 2] / norm) * scale, kind: lampKind(l[i * 4 + 3]) }));

export class LightMap {
  private rt: THREE.WebGLRenderTarget | null = null; /** the same with the holiday lights on top, which change while the lamps do not */ private both: THREE.WebGLRenderTarget | null = null; private strung = ''; private sheet: THREE.Mesh | null = null; private key = ''; private scene = new THREE.Scene(); private cam = new THREE.Camera(); private clear = new THREE.Color();
  constructor(private r: THREE.WebGLRenderer, private size = 2048) { this.scene.matrixWorldAutoUpdate = false; }
  /** Draw it again if anything changed. `list` holds the loaded pools and shades around the view. */
  update(on: boolean, list: THREE.Mesh[], f: { x: number; z: number }, pose: { dist: number; az: number; tilt: number }, built: number, strings: THREE.Points[] = []) {
    const B = U.uLightBox.value; if (!on || !(list.length + strings.length) || pose.dist > 5200) { B.w = 0; this.key = this.strung = ''; return; }
    const w = Math.min(5600, 2 ** (Math.ceil(Math.log2(Math.max(700, pose.dist * 1.9)) * 2) / 2)), step = w / 32;
    const a = (pose.az * Math.PI) / 180, k = Math.cos((pose.tilt * Math.PI) / 180) * w * 0.22, x = Math.round((f.x + Math.sin(a) * k) / step) * step - w / 2, z = Math.round((f.z - Math.cos(a) * k) / step) * step - w / 2;
    const key = `${x},${z},${w},${list.reduce((s, o) => (s * 31 + o.id) % 1e9, 7)},${built},${U.uLeaf.value.toFixed(1)},${U.uHour.value.toFixed(1)}`, target = () => new THREE.WebGLRenderTarget(this.size, this.size, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const near = strings.filter((o) => o.position.x > x - 520 && o.position.x < x + w + 520 && o.position.z > z - 520 && o.position.z < z + w + 520), beat = plays() && pose.dist < SPILL.near ? Math.floor(U.uTime.value * SPILL.rate) : 0, strung = near.length ? `${near.reduce((s, o) => (s * 31 + o.id) % 1e9, 7)},${beat}` : '';
    if (key === this.key && strung === this.strung) return; const fresh = key !== this.key; this.key = key; this.strung = strung; this.rt ??= target();
    B.set(x, z, w, 1); uBox.value.copy(B); if (fresh) this.lamps(list); U.uLightMap.value = this.rt.texture;
    if (near.length) { this.both ??= target(); this.strings(near, w); U.uLightMap.value = this.both.texture; }
  }
  private strings(l: THREE.Points[], w: number) {
    const r = this.r, auto = r.autoClear, was = l.map((o) => [o.material, o.visible, o.frustumCulled, o.geometry.drawRange.count] as const); this.sheet ??= Object.assign(new THREE.Mesh(QUAD, copy), { frustumCulled: false }); copy.uniforms.uFrom.value = this.rt!.texture; spill.uniforms.uTexel.value = w / this.size;
    for (const o of l) { o.material = spill; o.visible = true; o.frustumCulled = false; o.geometry.setDrawRange(0, o.userData.upto[1]); }
    r.autoClear = false; r.setRenderTarget(this.both); this.scene.children = [this.sheet]; r.render(this.scene, this.cam); this.scene.children = l as any; r.render(this.scene, this.cam); r.setRenderTarget(null); r.autoClear = auto; this.scene.children = [];
    l.forEach((o, i) => { const [m, v, f, n] = was[i]; o.material = m; o.visible = v; o.frustumCulled = f; o.geometry.setDrawRange(0, n); });
  }
  private lamps(list: THREE.Mesh[]) {
    const r = this.r, col = r.getClearColor(this.clear), al = r.getClearAlpha(), was = list.map((o) => [o.material, o.visible, o.renderOrder, o.frustumCulled] as const);
    for (const o of list) { o.renderOrder = o.userData.shade ? 1 : 0; o.material = o.userData.flood ? flood : o.userData.shade ? shade : pool; o.visible = true; o.frustumCulled = false; }
    this.scene.children = list as any; r.setClearColor(0x000000, 0); r.setRenderTarget(this.rt); r.clear(); r.render(this.scene, this.cam); r.setRenderTarget(null); r.setClearColor(col, al); this.scene.children = [];
    list.forEach((o, i) => { [o.material, o.visible, o.renderOrder, o.frustumCulled] = was[i] as any; });
  }
}
