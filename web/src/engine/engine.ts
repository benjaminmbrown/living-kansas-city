import * as THREE from 'three';
import { U, makeNoise } from './env.ts';
import { Arrivals } from './arrivals.ts';
import { City } from './tiles.ts';
import { CameraRig } from './camera.ts';
import { Post } from './post.ts';
import { depthMaterial } from './buildings.ts';
import { SETTINGS, TIERS, guessTier, type Tier } from './device.ts';
import { LightMap, lightMakers } from './lightmap.ts';
import { bulbMaterial } from './decor.ts';
import { glowMaterial } from './glow.ts';
import { poleMaterial } from './poles.ts';
import { doorMaterial, shrubMaterial } from './shrubs.ts';
import { moonShadow } from './sky.ts';
import { boughDepth, boughMaterial, foliageMaterial, lampMaterial, treeDepth, treeMaterial, treeUniforms } from './trees.ts';
import { MODES, MODE_FADE, type ModeId, type RenderMode } from './modes.ts';

export class SoftwareOnly extends Error {}
/** Another window has the keyboard and nobody has touched the map for a while: it is left open beside something else, a game perhaps, and thirty frames a second will do. Quality is not judged then. */
export const resting = (focused: boolean, still: number) => !focused && still > 4000;
/** Renderer, shadow pass and frame loop. Knows nothing about data. */
/** After how many frames the shadows are drawn again while the camera rests. Seen from close by, the shadow of a car on a highway would trail meters behind it: so each frame, or on a weak or busy computer every fourth. */
export const stale = (dist: number, tier: string, fps: number) => (dist > 700 ? 24 : (tier === 'high' || tier === 'ultra') && fps > 45 ? 1 : 4);
export class Engine {
  r: THREE.WebGLRenderer; scene = new THREE.Scene(); city = new City(); rig: CameraRig; post: Post;
  private lightMap!: LightMap;
  private sCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 2); private sRT!: THREE.WebGLRenderTarget; private sScene = new THREE.Scene();
  onFrame: ((dt: number, t: number) => void)[] = []; casters: THREE.Object3D[] = []; /** lit sports grounds, see floodMesh in lightmap.ts */ floods: THREE.Mesh[] = []; fps = 60; frameMs = 16; night = 0; /** 0 full day … 1 sun at or below the horizon: the grade eases its contrast, and firms it below 0 */ soft = 0; /** how far pale things are brought up to white by day */ lift = 0; exposure = 1; time = 0; tier: Tier = 'high'; gpu = ''; scale = 1; private auto = true; private slow = 0; private fast = 0; private ceiling = 3; private settle = 0; private rCam = new THREE.PerspectiveCamera(); get quality() { return this.tier; } flash = 0; paused = false;
  frustum = new THREE.Frustum();
  /** display mode: see modes.ts. Listeners hear every change, including a fall back to the default. */
  mode: ModeId = 'default'; onMode: ((m: RenderMode) => void)[] = []; private modeK = 0;
  private modeTick = this.onFrame.push((dt) => this.fadeMode(dt));
  setMode(id: ModeId): RenderMode {
    try { const m = MODES[id]; if (!m) throw new Error('unknown mode ' + id); if (m.edges) { this.post.edges = m.edges; this.post.edgeFailed = false; } this.mode = id; }
    catch (e) { console.warn('display mode:', e); this.mode = 'default'; }
    const m = MODES[this.mode]; for (const f of this.onMode) { try { f(m); } catch { /* a listener must not break the switch */ } } return m;
  }
  private fadeMode(dt: number) {
    if (this.post.edgeFailed) { this.post.edgeFailed = false; this.modeK = 0; if (this.mode !== 'default') this.setMode('default'); return; }
    const to = MODES[this.mode].edges ? 1 : 0; if (this.modeK === to) return;
    this.modeK = to ? Math.min(1, this.modeK + dt / MODE_FADE.in) : Math.max(0, this.modeK - dt / MODE_FADE.out); this.post.edgeK = this.modeK; if (this.modeK === 0) this.post.dropEdges();
  }
  constructor(public canvas: HTMLCanvasElement, allowSoftware = false, /** the first view is right above a street */ straight = false) {
    this.city.straight = straight;
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false }); this.r.autoClear = false; /* asking the card for each shader's messages waits for it to finish; only a developer reads them */ this.r.debug.checkShaderErrors = !import.meta.env.PROD; this.r.outputColorSpace = THREE.LinearSRGBColorSpace; this.r.toneMapping = THREE.NoToneMapping; this.r.info.autoReset = false; this.r.sortObjects = true;
    const gl = this.r.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info'); this.gpu = String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? ''); if (guessTier(this.gpu) === 'software' && !allowSoftware) { this.r.dispose(); throw new SoftwareOnly(this.gpu); }
    this.post = new Post(this.r); this.lightMap = new LightMap(this.r); U.uNoise.value = makeNoise(); this.rig = new CameraRig(canvas, (ray, o) => this.city.ground(ray, o), (x, z) => this.city.height(x, z)); this.scene.add(this.city.group); this.city.group.matrixAutoUpdate = false; /* it never moves, and as long as it may, three.js works out anew where each of the thousands of things in it stands */ this.scene.matrixAutoUpdate = false;
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { ...U, ip: { value: new THREE.Matrix4() } }, depthTest: false, depthWrite: false, vertexShader: 'varying vec3 vD; uniform mat4 ip; void main(){ vec4 a=ip*vec4(position.xy,1.,1.); vD=a.xyz/a.w-cameraPosition; gl_Position=vec4(position.xy,1.,1.); }', fragmentShader: `precision highp float; varying vec3 vD; uniform vec3 uHorizon,uZenith,uFogCol,uSunDir,uSunCol,uMoonDir,uMoonSun; uniform float uNight,uMoonRad,uMoonUp,uCloud,uDusk; uniform vec3 uSunSee,uSkyCol,uSkySee; uniform vec2 uCloudOff; uniform sampler2D uNoise; float puff(vec2 p){ return textureLod(uNoise,p,0.).r*.54+textureLod(uNoise,p*2.7+.3,0.).r*.27+textureLod(uNoise,p*7.3+.7,0.).r*.13+textureLod(uNoise,p*17.+.2,0.).r*.06; } float h(vec3 p){return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5);} void main(){ vec3 d=normalize(vD); vec3 c=mix(uFogCol,mix(uHorizon,uZenith,1.-exp(-max(d.y,0.)*4.)),smoothstep(-.02,.10,d.y)); vec2 su=normalize(uSunSee.xz+1e-5); float s=max(dot(d,uSunSee),0.), to=pow(.5+.5*dot(normalize(d.xz+1e-5),su),3.);
  /* toward a low sun the air near the ground glows, and less all around */ c=mix(c,vec3(1.02,.56,.27),uDusk*exp(-max(d.y,0.)*8.)*(.18+.72*to));
  c*=uSkySee; c+=uSunCol*(pow(s,1800.)*8.*smoothstep(-.012,.004,d.y)+pow(s,24.)*.12)*(1.-uCloud*.8);
  if(d.y>.004&&uCloud>.02){ /* clouds as they are seen from below: heaps at one height and thin streaks far above, lit on the side of the sun, from beneath when it is low */
    vec2 t=d.xz/(d.y+.07), p=t*.052+uCloudOff+cameraPosition.xz*.00002, w=vec2(dot(t,vec2(.8,.6)),dot(t,vec2(-.6,.8))); float far=smoothstep(.004,.05,d.y);
    float n=puff(p), n2=puff(p+su*.012), a=smoothstep(.61-uCloud*.42,.77-uCloud*.36,n)*far, edge=clamp((n-n2)*7.+.5,0.,1.);
    float thin=smoothstep(.40,.85,puff(vec2(w.x*.010,w.y*.045)+uCloudOff*.5+.37))*.6*far*smoothstep(.02,.2,uCloud);
    vec3 sunlit=uSkyCol*1.1+uSunCol*mix(.36,.30+.22*to,uDusk), under=mix(mix(uHorizon,uZenith,.35)*.80,mix(vec3(.46,.40,.50),vec3(.78,.44,.32),to)*(uSkyCol.b*2.6),uDusk);
    under*=uSkySee; sunlit*=uSkySee.g*1.15; c=mix(c,mix(under,sunlit,.75),thin*(1.-a)); c=mix(c,mix(under,sunlit,edge*mix(1.,.75,a)),a*.93); }
  s=max(dot(d,uSunDir),0.); vec3 q=floor(d*420.); float st=step(.9975,h(q)); c+=st*uNight*(1.-uCloud)*.5*smoothstep(0.,.2,d.y); float ca=dot(d,uMoonDir); vec3 mo=(d-uMoonDir*ca)/uMoonRad; float mr=length(mo); if(ca>0.&&mr<1.){ vec3 mn=normalize(mo-uMoonDir*sqrt(1.-mr*mr)); float ml=smoothstep(-.03,.12,dot(mn,uMoonSun)); c+=mix(vec3(1.,.66,.38),vec3(.93,.95,1.),smoothstep(0.,.3,uMoonDir.y))*(ml*1.6+.02)*smoothstep(1.,.9,mr)*uMoonUp*smoothstep(-.004,.004,d.y); } gl_FragColor=vec4(c,1.); }` }));
    bg.frustumCulled = false; bg.renderOrder = -100; bg.onBeforeRender = (_r, _s, cam) => { (bg.material as THREE.ShaderMaterial).uniforms.ip.value.multiplyMatrices(cam.matrixWorld, (cam as THREE.PerspectiveCamera).projectionMatrixInverse); }; this.scene.add(bg);
    addEventListener('resize', () => this.resize()); new ResizeObserver(() => { this.extent = [0, 0]; }).observe(canvas); new ResizeObserver(() => this.resize()).observe(canvas.parentElement!); this.city.ahead = () => { this.look(0); }; this.warmCity();
  }
  /**
   * Ask the graphics card to build shaders now, all at once and without waiting. Left to the first frames, each is built while the
   * page stands still, one after the other, and together that is seconds. The city's own can start before its files have arrived.
   */
  private warming: Promise<unknown>[] = [];
  warm(scene: THREE.Scene = this.scene) { const had: THREE.Object3D[] = []; scene.traverse((o) => had.push(o)); /* now: what joins the scene meanwhile has no program yet */ try { this.warming.push(this.r.compileAsync(scene, this.rig.cam).then(() => this.arrivals.learn(had)).catch(() => {})); } catch { /* then the first frames build them, as before */ } }
  /** what is new waits for its program, see arrivals.ts */ private arrivals = new Arrivals((o) => this.r.compileAsync(o, this.rig.cam, this.scene), () => { this.sDirty = true; });
  /** builds the whole ground shader, then draws with it */ private floors?: () => Promise<void>; private standIns?: THREE.Scene;
  /** small things that are only seen from near by: their programs are built once the map is open, one after the other, before someone flies there */ private soon: THREE.Object3D[] = [];
  private async warmSoon() { for (const o of this.soon.splice(0)) { await this.r.compileAsync(o, this.rig.cam, this.scene).then(() => this.arrivals.learn([o])).catch(() => {}); } }
  private warmCity() {
    // three.js builds a shader again for a shape with other attributes (normals, position), so each stand-in has just what the real shape has
    const s = new THREE.Scene(), one = (name: string) => new THREE.BufferGeometry().setAttribute(name, new THREE.Float32BufferAttribute(new Float32Array(12), 4)), sheet = new THREE.PlaneGeometry(2, 2), tile = one('pos4'), plant = one('position');
    // without this the browser builds shaders while the page waits, and a second round would stop a city that already moves
    if (!this.city.straight /* right above a street the plain ground would show, and to build both takes longer */ && this.r.extensions.has('KHR_parallel_shader_compile')) { this.city.plain(true); this.floors = () => { const f = new THREE.Scene(); for (const m of this.city.wholeFloors()) f.add(new THREE.Mesh(tile, m)); this.floors = undefined; this.standIns = f; /* kept, for a program nobody uses is thrown away */ return this.r.compileAsync(f, this.rig.cam).catch(() => {}).then(() => this.city.plain(false)); }; }
    const city = this.city.materials();
    for (const [g, mats] of [[sheet, [...this.post.materials(), ...city.sheet]], [tile, [...city.tiles, depthMaterial]], [plant, [treeMaterial, foliageMaterial, boughMaterial, treeDepth, boughDepth]]] as const) for (const m of mats) s.add(new THREE.Mesh(g, m));
    s.add(new THREE.Points(plant, lampMaterial)); const light = lightMakers(); for (const m of light.plain) s.add(new THREE.Mesh(plant, m)); for (const m of light.sheet) s.add(new THREE.Mesh(sheet, m)); for (const m of light.points) s.add(new THREE.Points(plant, m)); this.warm(s);
    this.soon = [poleMaterial, shrubMaterial, doorMaterial, glowMaterial].map((m): THREE.Object3D => new THREE.Mesh(plant, m)).concat(new THREE.Points(plant, bulbMaterial));
  }
  private setShadow(n: number) { this.sRT?.dispose(); this.sRT = new THREE.WebGLRenderTarget(n, n, { depthBuffer: true }); const d = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; this.sRT.depthTexture = d; U.uShadowMap.value = d; U.uShadowTexel.value = 1 / n; /* allocate now: at night the shadow pass may never run, and an unallocated depth texture makes every draw invalid */ this.r.setRenderTarget(this.sRT); this.r.clear(); this.r.setRenderTarget(null); }
  setQuality(q: Tier | 'auto') { this.auto = q === 'auto'; const g = q === 'auto' ? guessTier(this.gpu) : q; this.ceiling = 3; this.apply(g === 'software' ? 'mini' : g); }
  private apply(t: Tier) { const c = SETTINGS[t]; this.tier = t; this.post.aoOn = c.ao; this.post.reflOn = c.refl; this.post.dofMax = c.dof; this.city.quality = c.city; this.city.budget = c.budget; this.city.hands = c.hands; this.city.least = c.reach ?? 1; this.city.more = c.more ?? 1; const shadow = Math.min(c.shadow, this.r.capabilities.maxTextureSize); treeUniforms.uA2C.value = c.samples ? 1 : 0; if (this.sRT?.width !== shadow) this.setShadow(shadow); this.scale = 1; this.slow = this.fast = 0; this.settle = performance.now() + 2500; this.sDirty = true; this.resize(); }
  /** overrides the tier's pixel budget, for stills */ pxBudget: number | null = null;
  /** The canvas always matches the display. The scene renders inside a pixel budget and is sharpened up to it. */
  resize() {
    this.extent = [0, 0];
    const p = this.canvas.parentElement!, w = Math.max(1, p.clientWidth), h = Math.max(1, p.clientHeight), c = SETTINGS[this.tier], dpr = Math.min(devicePixelRatio, c.dpr);
    const ow = Math.round(w * dpr), oh = Math.round(h * dpr), s = Math.min(1, Math.sqrt((this.pxBudget ?? c.maxPx) / (ow * oh))) * this.scale, iw = Math.max(2, Math.round(ow * s)), ih = Math.max(2, Math.round(oh * s));
    this.post.samples = c.samples > 2 && iw * ih > 3.3e6 && this.tier !== 'ultra' ? 2 : c.samples; /* dense displays need less multisampling */ this.r.setPixelRatio(dpr); this.r.setSize(w, h, false); this.post.sharp = s < 0.99 ? 0.75 : 0.4; this.post.size(iw, ih, ow, oh); this.rig.resize(w, h);
    U.uPx.value = (2 * Math.tan((this.rig.cam.fov * Math.PI) / 360)) / ih; U.uRes.value.set(iw, ih); U.uReflTex.value = this.post.refl.texture;
  }
  /** One line for the settings panel and bug reports. */
  diag() { return `${this.gpu.replace(/^ANGLE \((.*)\)$/, '$1').replace(/ \(0x[0-9A-Fa-f]+\)/g, '').replace(/Direct3D11 vs_\S+ ps_\S+,?\s*/, 'D3D11 ').slice(0, 90)} · ${this.tier}${this.auto ? ' (auto)' : ''} · ${this.post.w}×${this.post.h} → ${this.post.ow}×${this.post.oh} · ${Math.round(this.fps)} fps`; }
  /** metres per CSS pixel at the focus */
  get mpp() { const d = this.rig.pose.dist, f = this.rig.cam.fov, h = this.high, l = this.scaled; if (d === l.d && f === l.f && h === l.h) return l.v; l.d = d; l.f = f; l.h = h; return (l.v = (d * 2 * Math.tan((f * Math.PI) / 360)) / h); }
  /** it is asked for some thousand times a frame */ private scaled = { d: NaN, f: 0, h: 0, v: 0 };
  /** The map's size on the page. Kept until it changes: to ask the page after something was written to it has the whole page laid out first. */
  get wide() { return this.measured()[0]; } get high() { return this.measured()[1]; }
  private extent: [number, number] = [0, 0]; private measured() { return this.extent[1] ? this.extent : (this.extent = [this.canvas.clientWidth, this.canvas.clientHeight]); }
  sDirty = true; private sKey = ''; private sAge = 0; private sAt = { x: 1e9, z: 0, dist: 1 }; private rTick = 0;
  private shadow() {
    const bySun = (U.uSunCol.value.x + U.uSunCol.value.y) * 0.5 > 0.06, on = bySun || (U.uMoonSh.value > 0 && U.uMoon.value > 0.03); U.uShadowOn.value = on ? 1 : 0; U.uShadowMoon.value = on && !bySun ? 1 : 0; if (!on) return; U.uShadowDir.value.copy(bySun ? U.uSunDir.value : moonShadow);
    // The map is fixed in the world, so it is redrawn only when the view, the sun or moon, or the loaded city changes, and for what moves: see stale().
    const p = this.rig.pose, L = U.uShadowDir.value, key = `${Math.round(p.x / (p.dist * 0.02))},${Math.round(p.z / (p.dist * 0.02))},${Math.round(Math.log(p.dist) * 30)},${Math.round(p.az / 3)},${Math.round(p.tilt / 3)},${L.x.toFixed(3)},${L.y.toFixed(3)},${this.city.casters.length},${this.city.built}`;
    const wait = stale(this.rig.free ? 0 : p.dist, this.tier, this.fps), w = this.sAt; /* the shadows lie on the ground, not on the screen: while the view glides on, those of a moment ago still fit, as long as it has not come near their edge */ this.sAge++; if (!this.sDirty && (key === this.sKey ? this.sAge < wait : this.sAge < Math.min(4, wait) && Math.hypot(p.x - w.x, p.z - w.z) < p.dist * 0.1 && Math.abs(p.dist / w.dist - 1) < 0.08)) return; this.sKey = key; this.sDirty = false; this.sAge = 0; this.sAt = { x: p.x, z: p.z, dist: p.dist };
    const R = Math.min(Math.max(this.rig.free ? 420 : Math.min(420, p.dist * 1.9), p.dist * 0.44), 14000) * Math.max(1, this.rig.cam.aspect * 0.62), c = this.sCam, f = this.rig.focus;
    // bias coverage away from the camera, where a tilted view sees more ground
    const a = (p.az * Math.PI) / 180, k = Math.cos((p.tilt * Math.PI) / 180) * R * 0.3, cx = f.x + Math.sin(a) * k, cz = f.z - Math.cos(a) * k, cy = Math.max(0, this.city.height(f.x, f.z)); /* the ground there, not the sea: a slanting light would miss what is up close in a city that lies high */ c.left = c.bottom = -R; c.right = c.top = R; c.near = 10; c.far = R * 6 + 4000; c.position.set(cx + L.x * (R * 3 + 1000), cy + L.y * (R * 3 + 1000), cz + L.z * (R * 3 + 1000)); c.up.set(0, 1, 0); c.lookAt(cx, cy, cz); c.updateMatrixWorld(true); c.updateProjectionMatrix();
    const tx = (2 * R) / this.sRT.width, o = new THREE.Vector3(0, 0, 0).applyMatrix4(c.matrixWorldInverse), dx = o.x - Math.round(o.x / tx) * tx, dy = o.y - Math.round(o.y / tx) * tx, right = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 1); c.position.addScaledVector(right, dx).addScaledVector(up, dy); c.updateMatrixWorld(true); U.uShadowMat.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); U.uShadowWorld.value = tx; U.uShadowFine.value = Math.min(0.0006, (0.12 + tx * 2) / (c.far - c.near)); /* people, cars and benches are lower than what the usual margin lets through */
    this.drawList([...this.city.casters, ...this.casters.filter((o) => o.visible)], c, this.sRT, true);
  }
  /** Render a hand-picked list of objects, whatever their current visibility. */
  private drawList(list: THREE.Object3D[], cam: THREE.Camera, rt: THREE.WebGLRenderTarget, depthOnly: boolean) {
    const saved: [any, any, boolean][] = []; for (const o of list as any[]) { saved.push([o, o.material, o.visible]); if (depthOnly) { o.material = o.userData.depth ?? depthMaterial; /* what hangs on it, such as the net of a goal, would be drawn in its colours and read the shadows that are being written: it throws none */ for (const c of o.children) { saved.push([c, c.material, c.visible]); c.visible = false; } } o.visible = true; }
    this.sScene.children = list as any; this.sScene.matrixWorldAutoUpdate = false; this.r.setRenderTarget(rt); this.r.clear(); this.r.render(this.sScene, cam); this.sScene.children = []; for (const [o, m, v] of saved) { o.material = m; o.visible = v; }
  }
  /** The city mirrored about the waterline, for the water to reflect. Vertical flip in clip space keeps triangle winding. */
  private reflect() {
    const on = this.post.reflOn && this.rig.pose.dist < 30000 && this.city.waterInView; U.uReflOn.value = on ? 1 : 0; if (!on || ++this.rTick % 2) return; /* every other frame: a frame of lag is invisible on moving water */
    const cam = this.rig.cam, rc = this.rCam, h = U.uTide.value; rc.matrixAutoUpdate = false; rc.matrixWorldAutoUpdate = false;
    rc.matrixWorld.set(1, 0, 0, 0, 0, -1, 0, 2 * h, 0, 0, 1, 0, 0, 0, 0, 1).multiply(cam.matrixWorld); rc.matrixWorldInverse.copy(rc.matrixWorld).invert();
    rc.projectionMatrix.set(1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1).multiply(cam.projectionMatrix); rc.projectionMatrixInverse.copy(rc.projectionMatrix).invert();
    const seen = new Set<THREE.Object3D>(), list = [...this.city.casters, ...this.city.lights, ...this.casters.filter((o) => o.visible)].filter((o) => !o.userData.n && !seen.has(o) && seen.add(o));
    const col = this.r.getClearColor(new THREE.Color()), al = this.r.getClearAlpha(); this.r.setClearColor(0x000000, 0); U.uRefl.value = 1; this.drawList(list, rc, this.post.refl, false); U.uRefl.value = 0; this.r.setClearColor(col, al);
  }
  /** Move the camera and choose what the city shows from there, asking for what is not here yet. */
  private look(dt: number) { this.rig.update(dt); const cam = this.rig.cam; this.frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); U.uFocusDist.value = Math.max(this.rig.free ? 1500 : 0, this.rig.pose.dist); /* haze begins past what is looked at; looking around, past the street one is in */ U.uPx.value = (2 * Math.tan((cam.fov * Math.PI) / 360)) / U.uRes.value.y; this.city.update(cam, this.frustum, this.rig.reach); return cam; }
  private taken = false;

  /** Large shapes are built one a frame: several in the same one add up to a page that stands still. True for the first to ask. */
  turn(): boolean { return !this.taken && (this.taken = true); }
  private building = 0;
  /** How many squares a layer keeps after they went out of view: few on a phone, where they add up to more than it has room for. */
  keeps(many: number) { return this.tier === 'mini' || this.tier === 'low' ? Math.min(many, 24) : many; }
  /** Small things near the eye, of many kinds, share a part of each frame; more of it where frames come slowly, or they would come much too late there. Null when it is used up. */
  build<T>(make: () => T): T | null { if (this.building > Math.max(2, Math.min(250, this.frameMs) * 0.12)) return null; const t = performance.now(), r = make(); this.building += performance.now() - t; return r; }
  /** Advance and draw one frame. `manual` is used by the media recorder for deterministic capture. */
  frame(dt: number, now: number) { this.taken = false; this.building = 0; this.time += dt; U.uTime.value = this.time % 3600; this.r.info.reset(); const cam = this.look(dt); for (const f of this.onFrame) f(dt, now); if (!this.manual) this.arrivals.look(this.scene); this.lightMap.update(U.uLamps.value > 0.02 && U.uGlow.value > 0 && U.uLampKinds.value > 0 && this.tier !== 'mini' && this.tier !== 'low', this.floods.length ? [...this.city.pools, ...this.floods] : this.city.pools, this.rig.focus, this.rig.pose, this.city.built, this.city.strings); this.shadow(); this.reflect(); this.post.render(this.scene, cam, { night: this.night, soft: this.soft, dist: this.rig.pose.dist, sharp: this.rig.free, along: !!this.rig.follow, time: now / 1000, expo: this.exposure, flash: this.flash, lift: this.lift }); }
  manual = false;
  start() {
    let last = performance.now(), acc = 0, n = 0, moved = last; for (const e of ['pointermove', 'pointerdown', 'wheel', 'keydown'] as const) addEventListener(e, () => { moved = performance.now(); }, { passive: true, capture: true }); const loop = () => {
      requestAnimationFrame(loop); if (document.hidden || this.manual) { last = performance.now(); acc = n = 0; return; } const now = performance.now(), raw = now - last, behind = resting(document.hasFocus(), now - moved); if (behind && raw < 30) return; last = now; const dt = Math.min(0.1, raw / 1000); if (behind) acc = n = 0; else { acc += raw; n++; } if (acc > 500) { this.fps = (n * 1000) / acc; this.frameMs = acc / n; acc = 0; n = 0; this.adapt(now); } this.frame(dt, now);
    };
    this.look(0); /* the city's files are asked for now, and arrive while the shaders are built */
    void Promise.race([Promise.all(this.warming), new Promise((r) => setTimeout(r, 6000))]).then(() => { last = performance.now(); loop(); void Promise.resolve(this.floors?.()).then(() => this.warmSoon()); });
  }
  /**
   * Every half second. The target is the display's own rhythm: below ~50 fps a frame straddles two refreshes and motion judders,
   * so resolution gives way first, in small steps, and the sharpening pass hides most of it. A whole tier goes only when that is
   * not enough. After a calm spell it tries one step back up, and remembers for a while if that did not hold.
   */
  private cap = 1; private capUntil = 0; private raisedAt = 0; private dire = 0;
  /** Ultra was too much for this computer: it has gone back to high. */ onTooSlow = () => {};
  private adapt(now: number) {
    if (this.tier === 'ultra' && now > this.settle && this.city.pending <= 6) { this.slow = this.frameMs > 66 ? this.slow + 1 : Math.max(0, this.slow - 2); if (this.slow >= 16) { this.apply('high'); this.onTooSlow(); } return; }
    if (!this.auto || now < this.settle || this.city.pending > 6) return; const c = SETTINGS[this.tier], i = TIERS.indexOf(this.tier);
    if (this.frameMs > 20) { this.slow += this.frameMs > 45 ? 2 : 1; this.fast = 0; } else if (this.frameMs < 17.6) { this.fast++; this.slow = Math.max(0, this.slow - 1); } else { this.slow = Math.max(0, this.slow - 1); this.fast = 0; }
    if (now > this.capUntil) this.cap = 1;
    if (this.slow >= 5) {
      this.slow = 0; if (now - this.raisedAt < 9000) { this.cap = this.scale - 0.1; this.capUntil = now + 180e3; }
      if (this.scale > c.minScale + 0.01) { this.scale = Math.max(c.minScale, this.scale - 0.1); this.settle = now + 1500; this.resize(); }
      else if (i > 0 && this.frameMs > 36 && ++this.dire >= 3) { this.dire = 0; this.ceiling = i - 1; this.apply(TIERS[i - 1]); }
    } else if (this.fast >= 24) {
      this.fast = 0; this.dire = 0; if (this.scale < Math.min(1, this.cap) - 0.01) { this.scale = Math.min(1, this.scale + 0.1); this.raisedAt = now; this.settle = now + 1500; this.resize(); } else if (this.scale >= 0.99 && i < this.ceiling) this.apply(TIERS[i + 1]);
    }
  }
}
