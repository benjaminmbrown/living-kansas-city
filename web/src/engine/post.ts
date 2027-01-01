import * as THREE from 'three';
import { amounts } from './effects.ts';
import { Lens } from './lens.ts';
import { LOOKS, type Look } from './looks.ts';
import type { EdgeLook } from './modes.ts';

const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';

/**
 * HDR pipeline. The scene renders at an internal resolution; grading happens there; a final pass resamples to the
 * display's full resolution with contrast-adaptive sharpening, so a large window costs sharpness gracefully instead of detail.
 *
 *   scene (HDR, MSAA) → AO → [motion] → bloom pyramid → [lens blur, eye] → grade (AO, focus, bloom, AgX, look) → [edges] → [smooth] → sharpen + upscale → canvas
 *
 * What is in brackets belongs to an effect or a display mode and costs nothing until it is switched on; see lens.ts.
 *
 * The edge stage belongs to a display mode. Its shader and target are made the first time a mode asks for it.
 */
export class Post {
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  rt!: THREE.WebGLRenderTarget; refl!: THREE.WebGLRenderTarget; private ao!: THREE.WebGLRenderTarget; private ao2!: THREE.WebGLRenderTarget; private ldr!: THREE.WebGLRenderTarget;
  private mips: THREE.WebGLRenderTarget[] = []; private ups: THREE.WebGLRenderTarget[] = [];
  /** edge stage: the look to draw, how far it is faded in (0..1), and whether it had to be abandoned */
  edges: EdgeLook | null = null; edgeK = 0; edgeFailed = false; private mEdge: THREE.ShaderMaterial | null = null; private ldr2: THREE.WebGLRenderTarget | null = null;
  /** how strong the visitor wants each effect */ fx = amounts({}); /** which color look the effect of that name uses */ look: Look = LOOKS[0]; private lens = new Lens((fs, u) => this.mat(fs, u), (m, to) => this.pass(m, to)); private last = 0; aoOn = true; bloomOn = true; reflOn = true; dof = 1; dofMax = 1; samples = 4; sharp = 0.5; w = 1; h = 1; ow = 1; oh = 1;

  private mDown = this.mat(/* glsl */ `uniform sampler2D t; uniform vec2 px; uniform float first; varying vec2 vUv;
    void main(){ vec3 c=vec3(0.); float w=0.;
      for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++){ vec3 s=texture2D(t,vUv+vec2(x,y)*px).rgb; float k=(x==0?2.:1.)*(y==0?2.:1.);
        if(first>.5){ s=min(s,vec3(16.)); k/=1.+dot(s,vec3(.3)); } c+=s*k; w+=k; }
      gl_FragColor=vec4(c/w,1.); }`, { t: null, px: new THREE.Vector2(), first: 0 });
  private mUp = this.mat(/* glsl */ `uniform sampler2D t,b; uniform vec2 px; varying vec2 vUv;
    void main(){ vec3 c=vec3(0.); float w=0.; for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++){ float k=(x==0?2.:1.)*(y==0?2.:1.); c+=texture2D(t,vUv+vec2(x,y)*px).rgb*k; w+=k; }
      gl_FragColor=vec4(texture2D(b,vUv).rgb+c/w,1.); }`, { t: null, b: null, px: new THREE.Vector2() });
  private mAo = this.mat(/* glsl */ `precision highp float; uniform highp sampler2D d; uniform vec2 px; uniform mat4 ip; uniform float rad; varying vec2 vUv;
    vec3 vp(vec2 u){ u=(floor(u/px+.25)+.5)*px; float z=texture2D(d,u).r; vec4 p=ip*vec4(vec3(u,z)*2.-1.,1.); return p.xyz/p.w; }
    void main(){ float z=texture2D(d,vUv).r; if(z>=.99999){ gl_FragColor=vec4(1.); return; }
      vec3 P=vp(vUv), r=vp(vUv+vec2(px.x,0.))-P, l=P-vp(vUv-vec2(px.x,0.)), u=vp(vUv+vec2(0.,px.y))-P, b=P-vp(vUv-vec2(0.,px.y));
      vec3 N=normalize(cross(abs(r.z)<abs(l.z)?r:l, abs(u.z)<abs(b.z)?u:b));
      float a=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.283, occ=0., sr=clamp(rad/(-P.z)*.9/px.y,3.,64.);
      for(int i=0;i<10;i++){ float t=(float(i)+.5)/10., an=a+float(i)*2.39996; vec3 v=vp(vUv+vec2(cos(an),sin(an))*sr*sqrt(t)*px)-P; float L=length(v);
        occ+=max(0.,dot(N,v/max(L,1e-3))-.07)*smoothstep(1.,0.,L/(rad*2.4)); }
      gl_FragColor=vec4(vec3(clamp(1.-occ/10.*2.6,0.,1.)),1.); }`, { d: null, px: new THREE.Vector2(), ip: new THREE.Matrix4(), rad: 20 });
  private mBlur = this.mat(/* glsl */ `uniform sampler2D t; uniform highp sampler2D d; uniform vec2 px; uniform float near,far; varying vec2 vUv;
    float lz(float z){ return near*far/(far-z*(far-near)); }
    void main(){ float w=1e-3,c=texture2D(t,vUv).r*w,z0=lz(texture2D(d,vUv+px*.12).r); /* its own value to fall back on: among bare branches no neighbour may be at this distance, which came out black */
      for(int x=-2;x<=1;x++) for(int y=-2;y<=1;y++){ vec2 u=vUv+(vec2(x,y)+.5)*px; float k=exp(-abs(lz(texture2D(d,u+px*.12).r)-z0)/(z0*.006)); c+=texture2D(t,u).r*k; w+=k; }
      gl_FragColor=vec4(vec3(c/max(w,1e-4)),1.); }`, { t: null, d: null, px: new THREE.Vector2(), near: 1, far: 2 });
  private mGrade = this.mat(/* glsl */ `precision highp float; uniform sampler2D t,a,b,m1,m2,rnd,eyes; uniform highp sampler3D lut; uniform highp sampler2D d; uniform float look,round_,eye,fringe,bloom,aoK,night,soft,dof,time,expo,near,far,foc,flash,lift,corners,color,contrast,warm,grain; varying vec2 vUv;
    float lz(float z){ return near*far/(far-z*(far-near)); }
    vec3 agx(vec3 v){
      const mat3 M=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
      const mat3 I=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);
      v=M*v; v=clamp((log2(max(v,1e-10))+12.47393)/16.5,0.,1.); vec3 x2=v*v,x4=x2*x2; v=15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+.4298*x2+.1191*v-.00232;
      // look: a firmer toe by day for clarity, a gentler one at night so the dark keeps its colour
      float l=dot(v,vec3(.2126,.7152,.0722)); v=pow(max(v,0.),vec3(mix(1.44,1.27,soft))); v=l+(v-l)*mix(1.34,1.42,night); return I*clamp(v,0.,1.); }
    void main(){ vec2 p=vUv-.5; float z=lz(texture2D(d,vUv).r); vec3 c=texture2D(t,vUv).rgb;
      if(fringe>0.){ vec2 o=p*dot(p,p)*.014*fringe; c.r=texture2D(t,vUv-o).r; c.b=texture2D(t,vUv+o).b; }
      float ao=max(mix(1.,texture2D(a,vUv).r,aoK),0.); c*=vec3(ao,ao*.985+.015,ao*.96+.04);
      float df=dof*.55*smoothstep(.5,1.7,abs(z-foc)/foc*1.6-.10);
      if(round_>0.){ if(df>.01) c=mix(c,texture2D(rnd,vUv).rgb*mix(1.,ao,.6),smoothstep(0.,.22,df)); }
      else if(df>.01){ vec3 bl=mix(c,texture2D(m1,vUv).rgb,smoothstep(0.,.55,df)); c=mix(bl,texture2D(m2,vUv).rgb,smoothstep(.55,1.2,df)); }
      c+=texture2D(b,vUv).rgb*bloom; c*=expo; if(eye>0.){ c*=pow(2.,clamp(texture2D(eyes,vec2(.5)).g*.55*eye,-1.1,1.1)); } c+=flash*vec3(.05,.055,.07);
      c*=1.-dot(p*vec2(.9,1.),p*vec2(.9,1.))*.36*corners; c=agx(max(c,0.)); c=mix(c,c*vec3(1.025,1.,.965)+vec3(0.,.002,.005),(1.-night*.6)*(1.-.85*lift));
      if(lift>0.){ float L=texture2D(d,vUv).r>=1.?min(1.,lift*1.8):lift, l=max(dot(c,vec3(.2126,.7152,.0722)),.001), up=mix(l,1.-pow(1.-min(l,1.),1.6),smoothstep(.40,.78,l)*L); c*=up/l; c=mix(c,vec3(up),.35*smoothstep(.85,1.,up)*step(L,lift)); } // what is pale in the sun comes near white, the rest stays
      c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,color); c=(c-.45)*contrast+.45; c*=mix(vec3(1.),vec3(1.10,1.,.76),warm); // the visitor's own
      if(look>0.){ c=clamp(c,0.,1.); c=mix(c,texture(lut,c*(24./25.)+.5/25.).rgb,look); }
      float n=fract(sin(dot(gl_FragCoord.xy+fract(time)*61.,vec2(12.9898,78.233)))*43758.5453); gl_FragColor=vec4(clamp(c,0.,1.)+(n-.5)*(.009+.16*grain),1.); }`,
    { t: null, a: null, b: null, m1: null, m2: null, rnd: null, eyes: null, lut: null, look: 0, round_: 0, eye: 0, fringe: 0, d: null, bloom: 0.05, aoK: 1, night: 0, soft: 0, dof: 1, time: 0, expo: 1, near: 1, far: 2, foc: 1, flash: 0, lift: 0, corners: 1, color: 1, contrast: 1, warm: 0, grain: 0 });
  /** Contrast-adaptive sharpening while resampling to the display. */
  private mFinal = this.mat(/* glsl */ `precision highp float; uniform sampler2D t; uniform vec2 px; uniform float sharp,own; varying vec2 vUv;
    void main(){ vec3 c=texture2D(t,vUv).rgb, n=texture2D(t,vUv+vec2(0.,px.y)).rgb, s=texture2D(t,vUv-vec2(0.,px.y)).rgb, e=texture2D(t,vUv+vec2(px.x,0.)).rgb, w=texture2D(t,vUv-vec2(px.x,0.)).rgb;
      vec3 mn=min(c,min(min(n,s),min(e,w))), mx=max(c,max(max(n,s),max(e,w)));
      vec3 k=sqrt(clamp(min(mn,1.-mx)/max(mx,vec3(1e-4)),0.,1.))*(-1./mix(8.,5.,min(1.,sharp*own)))*min(1.,own);
      gl_FragColor=vec4((c+(n+s+e+w)*k)/(1.+4.*k),1.); }`, { t: null, px: new THREE.Vector2(), sharp: 0.5, own: 1 });

  /** every pass's material, for building the shaders early */
  materials() { return Object.values(this).filter((m): m is THREE.ShaderMaterial => m instanceof THREE.ShaderMaterial); }
  constructor(private r: THREE.WebGLRenderer) { this.quad.frustumCulled = false; this.scene.add(this.quad); }
  private mat(fs: string, u: Record<string, any>) { return new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: Object.fromEntries(Object.entries(u).map(([k, v]) => [k, { value: v }])), depthTest: false, depthWrite: false, toneMapped: false }); }

  /** w,h: internal render size · ow,oh: canvas size */
  size(w: number, h: number, ow: number, oh: number) {
    this.w = w; this.h = h; this.ow = ow; this.oh = oh; this.lens.size(w, h); for (const x of [this.rt, this.refl, this.ao, this.ao2, this.ldr, this.ldr2, ...this.mips, ...this.ups]) x?.dispose(); this.ldr2 = null;
    const mk = (a: number, b: number, extra: any = {}) => new THREE.WebGLRenderTarget(Math.max(1, a | 0), Math.max(1, b | 0), { type: THREE.HalfFloatType, depthBuffer: false, ...extra });
    this.rt = mk(w, h, { depthBuffer: true, samples: this.samples }); this.rt.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.refl = mk(w / 2, h / 2, { depthBuffer: true }); this.refl.texture.minFilter = this.refl.texture.magFilter = THREE.LinearFilter;
    this.ao = mk(w / 2, h / 2, { type: THREE.UnsignedByteType }); this.ao2 = mk(w / 2, h / 2, { type: THREE.UnsignedByteType }); this.ldr = mk(w, h, { type: THREE.UnsignedByteType });
    this.mips = []; this.ups = []; let a = w / 2, b = h / 2; for (let i = 0; i < 6 && a > 8 && b > 8; i++, a /= 2, b /= 2) { this.mips.push(mk(a, b)); this.ups.push(mk(a, b)); }
  }
  /** Give the edge stage's target back once its mode has faded out. */
  dropEdges() { this.ldr2?.dispose(); this.ldr2 = null; }
  /** Surface edges from depth alone: a pixel is on an edge where the slope to its left and right (or above and below) disagree. */
  private drawEdges(cam: THREE.PerspectiveCamera, look: EdgeLook, time: number, dist: number) {
    const fresh = !this.mEdge;
    this.mEdge ??= this.mat(/* glsl */ `precision highp float; uniform sampler2D t; uniform highp sampler2D d; uniform vec2 px,tf; uniform vec3 line,back; uniform float near,far,foc,k,keep,time; varying vec2 vUv;
      float lz(float z){ return near*far/(far-z*(far-near)); }
      vec3 vp(vec2 u){ float z=lz(texture2D(d,u).r); return vec3((u*2.-1.)*tf*z,-z); }
      float bend(vec3 a,vec3 b){ return 1.-abs(dot(normalize(a),normalize(b))); }
      ${'' /* a fold in a surface is a weak edge, a jump in depth a strong one; the wider the view, the less the weak ones count */}
      float edge(vec2 u,vec2 o){ vec3 P=vp(u); float m=-P.z*tf.y*2.*o.y; vec3 r=vp(u+vec2(o.x,0.))-P, l=P-vp(u-vec2(o.x,0.)), a=vp(u+vec2(0.,o.y))-P, b=P-vp(u-vec2(0.,o.y));
        float weak=mix(.7,.07,smoothstep(.4,2.4,m)); return smoothstep(.012,.09,max(bend(r,l),bend(a,b)))*mix(weak,1.,smoothstep(1.5,9.,max(length(r-l),length(a-b))/m)); }
      void main(){ vec3 c=texture2D(t,vUv).rgb; float z=lz(texture2D(d,vUv).r);
        float e=edge(vUv,px), halo=edge(vUv,px*2.6);
        ${'' /* lines thin out behind the point of focus, where buildings shrink to a few pixels and everything would be an edge */}
        float reach=1.-.93*smoothstep(foc*1.05,foc*2.6,z), close=1.-smoothstep(foc*.7,foc*1.5,z), lum=dot(c,vec3(.2126,.7152,.0722));
        vec3 w=back+line*((e+halo*.3*close)*reach+pow(lum,2.)*keep); w+=vec3(.5,.18,.45)*e*reach*close*.5;
        ${'' /* fading in: rows of the picture switch over a few at a time */}
        float n=fract(sin(dot(vec2(floor(vUv.y*140.),floor(time*26.)),vec2(12.9898,78.233)))*43758.5453);
        gl_FragColor=vec4(mix(c,min(w,vec3(1.)),clamp(k*1.7-n*.7,0.,1.)),1.); }`, { t: null, d: null, px: new THREE.Vector2(), tf: new THREE.Vector2(), line: new THREE.Vector3(), back: new THREE.Vector3(), near: 1, far: 2, foc: 1, k: 0, keep: 0, time: 0 });
    this.ldr2 ??= new THREE.WebGLRenderTarget(this.w, this.h, { type: THREE.UnsignedByteType, depthBuffer: false });
    const u = this.mEdge.uniforms, th = Math.tan((cam.fov * Math.PI) / 360); u.t.value = this.ldr.texture; u.d.value = this.rt.depthTexture; u.px.value.set(1 / this.w, 1 / this.h); u.tf.value.set(th * cam.aspect, th);
    u.line.value.fromArray(look.line); u.back.value.fromArray(look.back); u.keep.value = look.keep; u.near.value = cam.near; u.far.value = cam.far; u.foc.value = dist; u.k.value = this.edgeK; u.time.value = time % 1000;
    this.pass(this.mEdge, this.ldr2);
    if (fresh) { const d = (this.r.properties.get(this.mEdge) as any)?.currentProgram?.diagnostics; if (d && !d.runnable) throw new Error('shader did not compile'); }
    return this.ldr2;
  }
  private mProbe: THREE.ShaderMaterial | null = null; private probe: THREE.WebGLRenderTarget | null = null;
  /** How far off what the last picture shows at a point is, in metres along the view; `u` and `v` from 0 to 1, from the lower left. It makes the page wait for the graphics card, so it is for clicks and not for every picture. */
  depthAt(u: number, v: number, cam: THREE.PerspectiveCamera): number {
    if (!this.rt?.depthTexture) return Infinity; this.mProbe ??= this.mat(/* glsl */ `precision highp float; uniform highp sampler2D d; uniform vec2 at; uniform float near,far;
      void main(){ float z=texture2D(d,at).r, m=min(near*far/(far-z*(far-near))*16.,16777215.); gl_FragColor=vec4(floor(m/65536.),mod(floor(m/256.),256.),mod(floor(m),256.),255.)/255.; }`, { d: null, at: new THREE.Vector2(), near: 1, far: 2 });
    this.probe ??= new THREE.WebGLRenderTarget(1, 1, { type: THREE.UnsignedByteType, depthBuffer: false }); const q = this.mProbe.uniforms, out = new Uint8Array(4); q.d.value = this.rt.depthTexture; q.at.value.set(u, v); q.near.value = cam.near; q.far.value = cam.far;
    this.pass(this.mProbe, this.probe); this.r.readRenderTargetPixels(this.probe, 0, 0, 1, 1, out); this.r.setRenderTarget(null); return (out[0] * 65536 + out[1] * 256 + out[2]) / 16;
  }
  private pass(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) { this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.scene, this.cam); }
  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, o: { night: number; soft: number; dist: number; /** no blur near or far */ sharp?: boolean; /** the view goes along with something, which must not smear */ along?: boolean; time: number; expo: number; flash: number; /** how far pale things are brought up to white, 0 to 1 */ lift?: number }) {
    const r = this.r; r.setRenderTarget(this.rt); r.clear(); r.render(scene, cam); const D = this.rt.depthTexture;
    if (this.aoOn) {
      let u = this.mAo.uniforms; u.d.value = D; u.px.value.set(1 / this.w, 1 / this.h); u.ip.value.copy(cam.projectionMatrixInverse); u.rad.value = Math.min(90, 10 + o.dist * 0.0035); this.pass(this.mAo, this.ao);
      u = this.mBlur.uniforms; u.t.value = this.ao.texture; u.d.value = D; u.px.value.set(2 / this.w, 2 / this.h); u.near.value = cam.near; u.far.value = cam.far; this.pass(this.mBlur, this.ao2);
    }
    const X = this.fx, dt = o.time - this.last, blur = o.sharp ? 0 : this.dof * this.dofMax * X.focus; this.last = o.time;
    const shot = this.lens.move(this.rt.texture, D!, cam, dt, o.dist, o.along ? 0 : X.move); let src = { texture: shot, width: this.rt.width, height: this.rt.height };
    this.mips.forEach((m, i) => { const u = this.mDown.uniforms; u.t.value = src.texture; u.px.value.set(1 / src.width, 1 / src.height); u.first.value = i === 0 ? 1 : 0; this.pass(this.mDown, m); src = m; });
    const discs = this.lens.round(shot, D!, cam, o.dist, blur, X.round), eyes = this.lens.eye(this.mips[this.mips.length - 1].texture, dt, X.eye);
    let up = this.mips[this.mips.length - 1];
    for (let i = this.mips.length - 2; i >= 0; i--) { const u = this.mUp.uniforms; u.t.value = up.texture; u.b.value = this.mips[i].texture; u.px.value.set(1 / up.width, 1 / up.height); this.pass(this.mUp, this.ups[i]); up = this.ups[i]; }
    const u = this.mGrade.uniforms; u.t.value = shot; u.rnd.value = discs; u.round_.value = discs ? 1 : 0; u.eyes.value = eyes; u.eye.value = eyes ? X.eye : 0; u.fringe.value = X.fringe; u.look.value = X.look; u.lut.value = X.look > 0 ? this.lens.colors(this.look) : null; u.d.value = D; u.a.value = this.ao2.texture; u.b.value = up.texture; u.m1.value = this.mips[0].texture; u.m2.value = (this.mips[1] ?? this.mips[0]).texture;
    u.corners.value = X.corners; u.color.value = X.color; u.contrast.value = X.contrast; u.warm.value = X.warm; u.grain.value = X.grain;
    u.bloom.value = this.bloomOn ? (0.012 + 0.03 * o.night) * X.glow : 0; u.aoK.value = this.aoOn ? (1 - 0.4 * o.night) * X.shade : 0; u.night.value = o.night; u.soft.value = o.night > 0 ? Math.max(o.night, o.soft) : o.soft; u.dof.value = blur; u.time.value = o.time; u.expo.value = o.expo * X.light; u.near.value = cam.near; u.far.value = cam.far; u.foc.value = o.dist; u.flash.value = o.flash; u.lift.value = o.lift ?? 0;
    this.pass(this.mGrade, this.ldr);
    let out = this.ldr; if (this.edgeK > 0 && this.edges) { try { out = this.drawEdges(cam, this.edges, o.time, o.dist); } catch (e) { console.warn('edge stage off:', e); this.edges = null; this.edgeK = 0; this.edgeFailed = true; } }
    const f = this.mFinal.uniforms; f.t.value = this.lens.smooth(out.texture, X.smooth); f.px.value.set(1 / this.w, 1 / this.h); f.sharp.value = this.sharp; f.own.value = X.sharp; this.pass(this.mFinal, null);
  }
}
