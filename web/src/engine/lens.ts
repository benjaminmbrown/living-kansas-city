import * as THREE from 'three';
import { CUBE, cube, type Look } from './looks.ts';

type Mat = (fs: string, u: Record<string, any>) => THREE.ShaderMaterial; type Pass = (m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) => void; type RT = THREE.WebGLRenderTarget;
/**
 * How far a picture smears while the view moves: from where a pixel is now to where it was a picture ago. Null when nothing moved, when too long has passed
 * or when the view jumped, as it would smear over things that were never next to each other.
 */
export function moved(now: THREE.Matrix4, was: THREE.Matrix4 | null, dt: number, /** the depth looked at, from -1 to 1 */ at: number): THREE.Matrix4 | null {
  if (!was || dt <= 0 || dt > 0.1) return null; const m = was.clone().multiply(now.clone().invert()), p = new THREE.Vector4(); let d = 0;
  for (const [x, y] of [[0, 0], [-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) { p.set(x, y, at, 1).applyMatrix4(m); if (!(p.w > 0)) return null; d = Math.max(d, Math.abs(p.x / p.w - x), Math.abs(p.y / p.w - y)); }
  return d < 2e-4 || !(d < 0.5) ? null : m;
}
/** The eye follows a change of light in about two seconds: the share of the way it goes in one picture. */
export const eased = (dt: number, seconds: number) => 1 - Math.exp(-Math.max(0, dt) / seconds);

/** What a lens, a shutter and an eye add to a picture. Each pass runs, and has its memory, only while the visitor has it switched on. */
export class Lens {
  private mMove: THREE.ShaderMaterial | null = null; private mRound: THREE.ShaderMaterial | null = null; private mEye: THREE.ShaderMaterial | null = null; private mSmooth: THREE.ShaderMaterial | null = null;
  private full: RT | null = null; private half: RT | null = null; private flat: RT | null = null; private eyes: [RT, RT] | null = null; private w = 1; private h = 1;
  private was: THREE.Matrix4 | null = null; private vp = new THREE.Matrix4(); private seen = false;
  private lut: THREE.Data3DTexture | null = null; private lutOf = '';
  constructor(private mat: Mat, private pass: Pass) {}
  size(w: number, h: number) { this.w = w; this.h = h; this.drop(); }
  private drop() { for (const t of [this.full, this.half, this.flat]) t?.dispose(); this.full = this.half = this.flat = null; }
  private rt(w: number, h: number, type: THREE.TextureDataType = THREE.HalfFloatType) { return new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type, depthBuffer: false }); }

  /** Streaks along the way the view itself moves. Needs each picture's view, also of those it does nothing to. */
  move(src: THREE.Texture, depth: THREE.Texture, cam: THREE.PerspectiveCamera, dt: number, foc: number, k: number): THREE.Texture {
    if (k <= 0) { this.was = null; if (this.full) { this.full.dispose(); this.full = null; } return src; }
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); const m = moved(this.vp, this.was, dt, (cam.far + cam.near - (2 * cam.far * cam.near) / Math.min(cam.far, Math.max(cam.near, foc))) / (cam.far - cam.near)); (this.was ??= new THREE.Matrix4()).copy(this.vp); if (!m) return src;
    this.mMove ??= this.mat(/* glsl */ `precision highp float; uniform sampler2D t; uniform highp sampler2D d; uniform mat4 m; uniform float k,asp; varying vec2 vUv;
      void main(){ vec3 c=texture2D(t,vUv).rgb; vec4 p=m*vec4(vec3(vUv,texture2D(d,vUv).r)*2.-1.,1.); vec2 v=(vUv-(p.xy/max(p.w,1e-4)*.5+.5))*k; float l=length(v*vec2(asp,1.)); if(p.w<=0.||l<.0008){ gl_FragColor=vec4(c,1.); return; }
        v*=min(1.,.045/l); float n=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); vec3 s=c; float w=1.;
        for(int i=0;i<9;i++){ vec2 u=vUv+v*((float(i)+n)/9.-.5); if(u.x<0.||u.y<0.||u.x>1.||u.y>1.) continue; s+=min(texture2D(t,u).rgb,vec3(16.)); w+=1.; } gl_FragColor=vec4(s/w,1.); }`, { t: null, d: null, m: null, k: 1, asp: 1 });
    const u = this.mMove.uniforms; u.t.value = src; u.d.value = depth; u.m.value = m; u.k.value = k * 0.5 * Math.min(2, 1 / 60 / dt); u.asp.value = this.w / this.h; this.full ??= this.rt(this.w, this.h); this.pass(this.mMove, this.full); return this.full.texture;
  }
  /** Blur as a round opening draws it: a light out of focus becomes a disc. */
  round(src: THREE.Texture, depth: THREE.Texture, cam: THREE.PerspectiveCamera, foc: number, dof: number, k: number): THREE.Texture | null {
    if (k <= 0 || dof <= 0) { if (this.half) { this.half.dispose(); this.half = null; } return null; }
    this.mRound ??= this.mat(/* glsl */ `precision highp float; uniform sampler2D t; uniform highp sampler2D d; uniform vec2 px; uniform float near,far,foc,dof,size; varying vec2 vUv;
      float blur(vec2 u){ float z=texture2D(d,u).r; z=near*far/(far-z*(far-near)); return dof*.55*smoothstep(.5,1.7,abs(z-foc)/foc*1.6-.10); }
      void main(){ float own=blur(vUv); vec3 c=min(texture2D(t,vUv).rgb,vec3(24.)); if(own<.01){ gl_FragColor=vec4(c,1.); return; }
        float R=own*size, w=1.; vec3 s=c; float a=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*.6;
        for(int i=0;i<36;i++){ float r=sqrt((float(i)+.5)/36.), an=a+float(i)*2.39996; vec2 u=vUv+vec2(cos(an),sin(an))*r*R*px; vec3 x=min(texture2D(t,u).rgb,vec3(24.)); float q=smoothstep(r*.75,r,blur(u)/own)*(1.+min(max(x.r,max(x.g,x.b)),8.)*.5); s+=x*q; w+=q; }
        gl_FragColor=vec4(s/w,1.); }`, { t: null, d: null, px: new THREE.Vector2(), near: 1, far: 2, foc: 1, dof: 1, size: 1 });
    const u = this.mRound.uniforms, w = this.w / 2, h = this.h / 2; u.t.value = src; u.d.value = depth; u.px.value.set(1 / w, 1 / h); u.near.value = cam.near; u.far.value = cam.far; u.foc.value = foc; u.dof.value = dof; u.size.value = (h / 540) * 16 * k;
    this.half ??= this.rt(w, h); this.pass(this.mRound, this.half); return this.half.texture;
  }
  /** How bright the picture is, now and over the last seconds, kept on the graphics card. Once the eye has got used to a view it looks as the map's makers meant it.
   * What is kept is the brightness now, and how far it is from what the eye is used to: that goes to nothing. Kept as two brightnesses, the last steps toward each other were too small for the card's short numbers, and the picture stayed too dark. */
  eye(tiny: THREE.Texture, dt: number, k: number): THREE.Texture | null {
    if (k <= 0) { this.seen = false; return null; }
    this.mEye ??= this.mat(/* glsl */ `precision highp float; uniform sampler2D t,was; uniform float quick,slow; varying vec2 vUv;
      void main(){ float s=0.; for(int x=0;x<6;x++) for(int y=0;y<6;y++) s+=log2(max(dot(texture2D(t,(vec2(x,y)+.5)/6.).rgb,vec3(.2126,.7152,.0722)),1e-3)); s/=36.; vec2 w=texture2D(was,vec2(.5)).rg; float n=mix(w.x,s,quick), ahead=n-w.x+w.y-(s-w.x+w.y)*slow; gl_FragColor=vec4(n,ahead,0.,1.); }`, { t: null, was: null, quick: 1, slow: 1 });
    this.eyes ??= [this.rt(1, 1), this.rt(1, 1)]; const u = this.mEye.uniforms; u.t.value = tiny; u.was.value = this.eyes[0].texture; u.quick.value = this.seen ? eased(dt, 0.18) : 1; u.slow.value = this.seen ? eased(dt, 2.2) : 1; this.seen = true;
    this.pass(this.mEye, this.eyes[1]); this.eyes.reverse(); return this.eyes[0].texture;
  }
  /** Softens stair steps along edges in the finished picture (FXAA). */
  smooth(src: THREE.Texture, k: number): THREE.Texture {
    if (k <= 0) { if (this.flat) { this.flat.dispose(); this.flat = null; } return src; }
    this.mSmooth ??= this.mat(/* glsl */ `precision highp float; uniform sampler2D t; uniform vec2 px; uniform float k; varying vec2 vUv; const vec3 L=vec3(.299,.587,.114);
      void main(){ vec4 c=texture2D(t,vUv); float m=dot(c.rgb,L), a=dot(texture2D(t,vUv+vec2(-.5,.5)*px).rgb,L), b=dot(texture2D(t,vUv+vec2(.5,.5)*px).rgb,L), e=dot(texture2D(t,vUv+vec2(-.5,-.5)*px).rgb,L), f=dot(texture2D(t,vUv+vec2(.5,-.5)*px).rgb,L);
        float lo=min(m,min(min(a,b),min(e,f))), hi=max(m,max(max(a,b),max(e,f))); if(hi-lo<max(.03,hi*.1)){ gl_FragColor=c; return; }
        vec2 v=vec2((e+f)-(a+b),(b+f)-(a+e)); v=clamp(v/(min(abs(v.x),abs(v.y))+max((a+b+e+f)*.03,.008)),-8.,8.)*px;
        vec3 A=.5*(texture2D(t,vUv-v/6.).rgb+texture2D(t,vUv+v/6.).rgb), B=A*.5+.25*(texture2D(t,vUv-v*.5).rgb+texture2D(t,vUv+v*.5).rgb); float y=dot(B,L); gl_FragColor=vec4(mix(c.rgb,y<lo||y>hi?A:B,min(1.,k)),1.); }`, { t: null, px: new THREE.Vector2(), k: 1 });
    const u = this.mSmooth.uniforms; u.t.value = src; u.px.value.set(1 / this.w, 1 / this.h); u.k.value = k; this.flat ??= this.rt(this.w, this.h, THREE.UnsignedByteType); this.pass(this.mSmooth, this.flat); return this.flat.texture;
  }
  colors(l: Look): THREE.Data3DTexture {
    if (this.lut && this.lutOf === l.id) return this.lut; this.lut?.dispose(); const t = new THREE.Data3DTexture(cube(l), CUBE, CUBE, CUBE); t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; this.lutOf = l.id; return (this.lut = t);
  }
}
