import * as THREE from 'three';
import { LAMP_GLSL } from './lamps.ts';
import { COMMON_FRAG, COMMON_VERT, U } from './env.ts';

/** Trees come at three distances: within uNearR of the eye with limbs and clumps of leaves (foliageGeometry), within uMidR with the same
 * boughs and fewer, larger clumps (MID), then as crowns (treeGeometry). They cross over by a dither pattern in which each pixel belongs to exactly
 * one of them. In the shadow pass (CAST) trees within uShadR cast their boughs, and the rest their crowns. `crown` is a measured crown radius in
 * decimetres; a city whose tiles have none gets one guessed from the height. */
/** What share of the trees stands at a distance. The ground takes the colour of leaves for the rest of them, so both follow this one rule. */
export const TREE_KEEP = 'float treeKeep(float d,float R){ return 1.-smoothstep(R*.3,R,d); }';
export const treeKeep = (d: number, R: number) => { const t = Math.min(1, Math.max(0, (d - R * 0.3) / (R * 0.7))); return 1 - t * t * (3 - 2 * t); };
/** A tree grows from nothing to its size over this much of the share, so that none pops up. */
export const TREE_GROW = 0.15;
const V_BODY = /* glsl */ `
attribute float rank; uniform float uTreeR,uBorn; ${TREE_KEEP}
attribute vec4 inst; attribute float crown; /* 0 to 1 for 0 to 25.5 m, see whole.test.ts */ uniform float uNearR,uMidR,uShadR,uPx,uCastR; uniform vec3 uEye; varying float vNear; varying float vFar; varying float vRad; varying vec2 vM; varying vec4 vMid;
#ifdef NEAR
#ifndef MID
attribute vec3 org;
#endif
attribute vec3 off; attribute vec4 leaf; varying vec4 vLeaf; varying vec3 vC;
#endif
varying vec3 vW; varying vec3 vN; varying float vR; varying float vY; varying vec3 vLp; uniform float uKeep,uLeaf,uBlow; uniform vec2 uWind;
float hh(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453);}
void main(){
  vec4 I=inst*32767.; float r=hh(I.xyz*.01); float H=I.w*.1; vec3 p=position; float rad=min(H*(.30+.14*r),6.4); bool con=r>.86;
  if(crown>0.){ rad=crown*25.5; con=r>.93&&rad<H*.3; if(!con&&r>.86) r-=.5; }
  else if(!con) rad*=mix(.84,1.,uLeaf); vR=r; vY=position.y;
  if(con){ float t=clamp((p.y-.12)/.88,0.,1.); p.xz*=mix(1.25,.18,t)*.62; rad*=.85; H*=1.08; }
  else { float w=.82+.36*hh(position*3.1+I.xyz*.01);
#ifndef NEAR
    if(position.y>.17){ float g=atan(position.z,position.x), up=smoothstep(.2,.9,position.y); // a crown bulges where its limbs reach, each tree in its own way
      w=.84+.2*sin(g*3.+r*91.+position.y*4.)+.13*sin(g*5.-r*57.+position.y*9.)+.16*hh(position*3.1+I.xyz*.01); p.xz+=vec2(sin(r*71.),cos(r*37.))*.16*up; p.y-=up*.13*(.5+.5*sin(g*2.+r*43.)); }
#endif
    p.xz*=w; p.y*=.92+.16*hh(position+I.zxy*.013); }
  if(!con&&crown>0.&&position.y>.12) p.y=1.-(1.-p.y)*clamp(rad*3.4/H,.45,1.); // crowded trees are bare below and leafy on top
  vM=vec2(crown>0.?1.:0.,0.);
#ifndef NEAR
  if(crown>0.&&position.y<.28&&length(position.xz)<.12&&(position.y<0.||position.y>.25)){ p.xz*=min(1.,(H*.012+.06)/(.11*rad)); vM.y=1.; } // a trunk is as thick as its tree is tall, however wide the crown
#endif
  float a=r*40.; p.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*p.xz; vec3 q=vec3(p.x*rad,p.y*H,p.z*rad); { float sway=sin(uTime*1.3+I.x*.02+I.z*.013); q.x+=sway*.02*H*p.y*p.y; q.xz+=uWind*(uBlow*uBlow*(.13+.05*sway+.045*sin(uTime*3.7+I.x*.05+r*9.)))*H*p.y*p.y; } /* the wind leans a tree and shakes it */ vLp=position;
  if(hh(I.zyx*.017)>uKeep) q*=0.; vRad=rad;
  vec3 foot=I.xyz*.0625;
#ifdef NEAR
  float thick=H*.2+.4, own=thick;
#ifndef MID
  foot+=org;
#endif
  if(leaf.w<0.) thick=max(thick,min(thick*5.,uPx*distance(uEye,(modelMatrix*vec4(foot,1.)).xyz)*.4/max(length(off),.001))); // a bough never gets thinner than a pixel can show
  float cs=(.42+.105*min(rad,7.))*(con?.8:1.); vec3 o2=off; o2.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*o2.xz; q+=o2*(leaf.w<0.?thick:cs); vLeaf=leaf; if(leaf.w<0.) vLeaf.x=own/thick; /* how much of what is drawn is bough */ vC=(modelMatrix*vec4(foot+vec3(0.,H*.58,0.),1.)).xyz; /* on the map, as vW is: a tile's trees are placed within their tile */
#endif
  float hk=crown>0.?clamp(rad*3.4/H,.45,1.):1.; vMid=vec4((modelMatrix*vec4(foot+vec3(0.,H*(1.-.42*hk),0.),1.)).xyz,H*.44*hk);
  float eye=distance(uEye,(modelMatrix*vec4(foot,1.)).xyz); vNear=uNearR>0.?1.-smoothstep(uNearR*.82,uNearR,eye):0.; vFar=max(vNear,uMidR>0.?1.-smoothstep(uMidR*.8,uMidR,eye):0.);
  if(uCastR>0.) q*=clamp(((1.-smoothstep(uCastR*.5,uCastR,eye))*1.15-rank)/.15,0.,1.); // and its shadow, which does not reach as far
  if(uTreeR>0.) q*=clamp((treeKeep(eye,uTreeR)*uBorn*1.15-rank)/.15,0.,1.); // each tree by its own distance, whatever square of the map it is in
#ifdef CAST
  #ifdef NEAR
  if(eye>=uShadR) q*=0.;
  #else
  if(eye<uShadR) q*=0.;
  #endif
#elif defined(MID)
  if(vFar<=0.||vNear>=1.) q*=0.;
#elif !defined(NEAR)
  if(vFar>=1.) q*=0.;
#endif
  vec4 w=modelMatrix*vec4(foot+q,1.); vW=w.xyz; vN=normalize(vec3(p.x/max(rad*.4,.1),(position.y-.55)*1.6,p.z/max(rad*.4,.1)));
  gl_Position=projectionMatrix*viewMatrix*w; }`;
/** The light of lamps low in a tree where the picture of lamp light (lampLight) does not reach: as much as the city's own picture of its lamps has there, so none in dark woods; without one, everywhere the same. */
const STRAY = /* glsl */ `uniform sampler2D uCityGlow; uniform vec4 uGlowBox; uniform float uGlowOn;
vec3 stray(vec3 alb, vec3 wp, float low){ float k=uLamps*.10*low*(1.-lightIn(wp.xz)); if(k<=0.) return vec3(0.); if(uGlowOn>.5){ vec3 g=textureLod(uCityGlow,(wp.xz-uGlowBox.xy)/uGlowBox.zw,0.).rgb; k*=smoothstep(.02,.32,max(g.r,g.g)); } return vec3(1.,.72,.42)*mix(vec3(dot(alb,vec3(.33))),alb,.55)*k; }
`;
const FRAG = COMMON_FRAG + STRAY + /* glsl */ `
uniform float uA2C; varying float vNear; varying float vFar; varying float vRad; varying vec2 vM; varying vec4 vMid; varying vec3 vW; varying vec3 vN; varying float vR; varying float vY; varying vec3 vLp;
void main(){
  bool con=vR>.86; float r2=fract(vR*13.7), r3=fract(vR*31.3); vec3 N=normalize(vN); float bare=con?0.:1.-uLeaf;
  float alpha=1.; if(vFar>0.&&fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>=1.-vFar) discard;
  if(bare>.02){
    ${'' /* winter: limbs and twigs up close, a faint haze of branches from afar */}
    float px=length(dFdx(vW)), ang=atan(vLp.x,vLp.z), crown=smoothstep(.14,.36,vLp.y);
    float l1=abs(fract(ang*3.5+vR*9.)-.5), reach=.62+.6*h11(floor(ang*3.5+vR*9.)+vR*31.);
    float limb=smoothstep(.17,.06,l1)*step(vLp.y,reach), l2=abs(fract(ang*9.3+vR*3.+vLp.y*1.7)-.5), twig=smoothstep(.22,.08,l2)*.55*smoothstep(.3,.62,vLp.y);
    float a=mix(max(limb,twig)*.9+.05,.36,smoothstep(.05,.28,px)); if(vM.x>.5){ // twigs thin out toward the rim: how far the line of sight passes from the crown's middle, so that a plain shape far off has no hard edge
      vec3 v=normalize(vW-cameraPosition), d=vW-vMid.xyz; d-=v*dot(d,v); float rim=length(d/vec3(vRad,vMid.w,vRad)), hz=noise(vW.xz*.55+vR*40.)*.6+noise(vW.zy*.9+vR*17.)*.4;
      a=mix(a,(.30+.42*hz)*(1.-smoothstep(.45+.35*hz,1.02,rim)),smoothstep(.05,.28,px)); }
    alpha=mix(1.,a,bare*crown);
    if(alpha<.1||(uA2C<.5&&alpha<fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))))) discard;
    if(uA2C<.5&&vM.x>.5) alpha=1.; // thinned out once already
  }
  float clump=0.;
  if(vRad>0.&&vLp.y>.17){ // where the leaves bunch, and the leaves themselves until they are smaller than a pixel; measured in metres, on all three planes
    vec3 t=N*N; t/=t.x+t.y+t.z; float px=length(dFdx(vW))+length(dFdy(vW)), soft=1.-smoothstep(.5,2.2,px), fine=1.-smoothstep(.12,.7,px);
    #define TRI(k,o) (noise(vW.xz*k+o)*t.y+noise(vW.xy*k+o)*t.z+noise(vW.zy*k+o)*t.x)
    float big=smoothstep(.3,.7,TRI(.06,vR)), leafy=smoothstep(.3,.7,TRI(.24,vR*3.)); clump=mix(.5,big*.6+leafy*.4*fine+.2*(1.-fine),soft);
    N=normalize(N+(vec3(TRI(.08,.1),TRI(.08,.4),TRI(.08,.7))-.5)*2.2*soft+(vec3(TRI(.27,.2),TRI(.27,.5),TRI(.27,.8))-.5)*1.6*fine);
    if(!con||bare<.02){ float edge=abs(dot(normalize(cameraPosition-vW),normalize(vN))); alpha*=mix(1.,smoothstep(.04,.3,edge+(big-.5)*.5+(leafy-.5)*.75*fine),soft); if(alpha<.1||(uA2C<.5&&alpha<.5)) discard; } }
  vec3 g=mix(vec3(.115,.170,.070),vec3(.185,.225,.095),r2); if(con) g=mix(vec3(.060,.112,.072),vec3(.092,.140,.084),r2);
  vec3 fall=r3<.28?vec3(.62,.20,.07):r3<.55?vec3(.70,.40,.08):r3<.78?vec3(.66,.52,.12):vec3(.42,.30,.12); vec3 spr=mix(vec3(.42,.50,.20),vec3(.82,.55,.60),step(.9,r3));
  if(!con){ g=mix(g,fall,uAutumn*smoothstep(0.,.35,uAutumn+.35-r2*.5)); g=mix(g,spr,uSpring*.6); g=mix(g,mix(vec3(.140,.112,.089),vec3(.189,.152,.119),r2),bare); } /* as dark as the boughs that the haze stands for */
  float ao=mix(mix(.42,.8,vM.y),1.,smoothstep(.05,.85,vY)); vec3 alb=mix(g,vec3(.86,.89,.93),uSnow*smoothstep(.1,.8,N.y)*(con?.75:.5)); bool leafed=vRad>0.&&vLp.y>.17; alb*=leafed?mix(.76+.62*clump,.40+.88*clump,bare):1.; /* on average as bright as the clumps of leaves a nearer tree has, so that a wood keeps its color where one kind gives way to the other */
  vec3 c=lit(alb,N,leafed?vW+uSunDir*vRad*.4:vW,ao); g=leafy(g); float back=pow(max(dot(normalize(vW-cameraPosition),uSunDir),0.),3.); c+=g*uSunCol*(back*.35+(leafed?.24*max(dot(-N,uSunDir),0.):0.))*(1.-bare)*(1.-.8*uDusk);
  c+=stray(alb,vW,(1.-vY)*(1.-vM.y));
  if(uXray>.01) c=mix(c,c*.25,uXray);
  gl_FragColor=vec4(fog(c,vW,cameraPosition),alpha);
}`;
/** The twigs on a clump that has let its leaves go, for want of twigs of their own at middle distance: how much of a pixel they cover. */
const TWIGS = /* glsl */ `
float tw(vec2 p,float s){ return fract(sin(dot(p,vec2(12.9898,78.233))+s)*43758.5453); }
float twigs(vec2 uv,float seed,float px){
  float a=0.; for(int j=0;j<4;j++){ float t=seed*6.283+float(j)*.785+tw(vec2(float(j),seed),1.)*.6; vec2 d=vec2(cos(t),sin(t)); float s=dot(uv,d), l=abs(dot(uv,vec2(-d.y,d.x))+(tw(vec2(seed,float(j)),2.)-.5)*.5+.1*sin(s*5.+seed*9.)), w=.035*(1.-.5*abs(s)); a=max(a,clamp((w-l)/max(px,.012)+.5,0.,1.)*min(1.,w/max(px,.001)*2.)); }
  return a*smoothstep(1.02,.75,length(uv)); }`;
const NEAR_FRAG = COMMON_FRAG + STRAY + TWIGS + /* glsl */ `
uniform float uA2C; varying float vNear; varying float vFar; varying float vRad; varying vec3 vW; varying vec3 vN; varying float vR; varying float vY; varying vec3 vLp; varying vec4 vLeaf; varying vec3 vC;
void main(){
  float ign=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); 
#ifdef MID
  if(ign<1.-vFar||ign>=1.-vNear) discard;
#else
  if(ign<1.-vNear) discard;
#endif
  bool con=vR>.86; float r2=fract(vR*13.7), r3=fract(vR*31.3); vec3 N=normalize(vW-vC+vec3(0.,vRad*.25,0.)); float alpha=1.; vec3 alb; float back=0.;
  if(vLeaf.w<0.){ // wood
    alb=mix(vec3(.17,.135,.105),vec3(.25,.215,.18),r2)*(.75+.5*noise(vec2(vW.x+vW.z,vW.y*.25)*.35)); N=normalize(vN); alpha=clamp(vLeaf.x*1.6,.22,1.); if(uA2C<.5&&alpha<ign) discard;
  } else {
    float seed=vLeaf.w+vR*17.; bool shed=!con&&fract(seed*7.13)>uLeaf; // a clump lets go of its leaves at its own time
#ifndef MID
    if(shed) discard;
#else
    if(shed){ float tp=length(fwidth(vLeaf.xy)); alpha=mix(twigs(vLeaf.xy,seed,tp)*.85,.42*smoothstep(1.05,.35,length(vLeaf.xy)),smoothstep(.12,.5,tp)); /* twigs too fine to see one by one are a haze */ if(alpha<.06||(uA2C<.5&&alpha<ign)) discard; alb=mix(vec3(.124,.100,.082),vec3(.167,.136,.110),r2); } else {
#endif
    vec2 uv=vLeaf.xy; float px=length(fwidth(uv)), k=con?6.:5.2, w=max(px*k,.04), d=9.; float tone=0.;
    for(int j=0;j<2;j++){ float jf=float(j), t=seed*6.283+jf*1.1; vec2 g=mat2(cos(t),-sin(t),sin(t),cos(t))*uv*k*(1.+.27*jf)+seed*3.+jf*7.3; vec2 id=floor(g); float h=h21(id+seed+jf*31.), a=h*6.283; vec2 c=fract(g)-.5-(vec2(h21(id+3.7),h21(id+9.1))-.5)*.34; c=mat2(cos(a),-sin(a),sin(a),cos(a))*c; float e=length(c*(con?vec2(.62,2.4):vec2(1.,1.5)))-.46-.1*h; if(e<d){ d=e; tone=h; } }
    float ang=atan(uv.y,uv.x), rim=length(uv)+.13*sin(ang*3.+seed*40.)+.09*sin(ang*7.+seed*90.);
    alpha=clamp(.5-d/w,0.,1.)*step(rim,.94); alpha=mix(alpha,smoothstep(1.,.7,rim)*.92,smoothstep(.12,.4,px));
    if(alpha<.12||(uA2C<.5&&alpha<.5)) discard;
    alb=mix(vec3(.115,.170,.070),vec3(.185,.225,.095),r2); if(con) alb=mix(vec3(.060,.112,.072),vec3(.092,.140,.084),r2);
    vec3 fall=r3<.28?vec3(.62,.20,.07):r3<.55?vec3(.70,.40,.08):r3<.78?vec3(.66,.52,.12):vec3(.42,.30,.12), spr=mix(vec3(.42,.50,.20),vec3(.82,.55,.60),step(.9,r3));
    if(!con){ alb=mix(alb,fall,uAutumn*smoothstep(0.,.35,uAutumn+.35-r2*.5)); alb=mix(alb,spr,uSpring*.6); }
    alb*=.72+.5*mix(tone,.55,smoothstep(.12,.4,px)); back=1.;
#ifdef MID
    }
#endif
  }
  float in_=clamp(length((vW-vC)/vec3(vRad,vRad*1.15,vRad)),0.,1.); float ao=mix(.38,1.,smoothstep(.35,1.,in_))*mix(.6,1.,smoothstep(.1,.8,vY));
  alb=mix(alb,vec3(.86,.89,.93),uSnow*smoothstep(.1,.8,N.y)*(con?.75:.45));
  vec3 c=lit(alb,N,vW+uSunDir*vRad*.8,ao); alb=leafy(alb); float b=pow(max(dot(normalize(vW-cameraPosition),uSunDir),0.),3.); c+=alb*uSunCol*back*(b*.5+.10*max(dot(-N,uSunDir),0.))*ao*(1.-.8*uDusk);
  c+=stray(alb,vW,1.-vY);
  if(uXray>.01) c=mix(c,c*.25,uXray);
  gl_FragColor=vec4(fog(c,vW,cameraPosition),alpha);
}`;
export const treeUniforms = { /** none but for shadows, see castR */ uCastR: { value: 0 }, uKeep: { value: 1 }, uA2C: { value: 1 }, /** metres from the eye within which trees are drawn leaf by leaf; 0 for none */ uNearR: { value: 0 }, /** metres within which they have their boughs */ uMidR: { value: 0 }, /** and within which those cast the shadow */ uShadR: { value: 0 }, uEye: { value: new THREE.Vector3() } };
export const foliageMaterial = new THREE.ShaderMaterial({ uniforms: { ...U, ...treeUniforms, uBorn: { value: 1 } }, vertexShader: '#define NEAR\n' + COMMON_VERT + V_BODY, fragmentShader: NEAR_FRAG, alphaToCoverage: true, side: THREE.DoubleSide });
export const boughMaterial = new THREE.ShaderMaterial({ uniforms: { ...U, ...treeUniforms, uBorn: { value: 1 } }, vertexShader: '#define NEAR\n#define MID\n' + COMMON_VERT + V_BODY, fragmentShader: '#define MID\n' + NEAR_FRAG, alphaToCoverage: true, side: THREE.DoubleSide });
export const treeMaterial = new THREE.ShaderMaterial({ uniforms: { ...U, ...treeUniforms, uBorn: { value: 1 } }, vertexShader: COMMON_VERT + V_BODY, fragmentShader: FRAG, alphaToCoverage: true });
/** metres from the eye at which the last single tree still has a shadow */
export const castR = { value: 0 };
export const boughDepth = new THREE.ShaderMaterial({
  uniforms: { ...U, ...treeUniforms, uBorn: { value: 1 } }, vertexShader: '#define NEAR\n#define MID\n#define CAST\n' + COMMON_VERT + V_BODY, side: THREE.DoubleSide, colorWrite: false,
  fragmentShader: `precision highp float; uniform float uLeaf; varying vec4 vLeaf; varying float vR;${TWIGS}
void main(){ if(vLeaf.w<0.) return; float seed=vLeaf.w+vR*17., ign=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))), r=length(vLeaf.xy); if(vR<=.86&&fract(seed*7.13)>uLeaf){ if(twigs(vLeaf.xy,seed,length(fwidth(vLeaf.xy)))*.8<ign) discard; } else if(r>.95||ign>.86) discard; }`,
});
export const treeDepth = new THREE.ShaderMaterial({
  uniforms: { ...U, ...treeUniforms, uCastR: castR, uBorn: { value: 1 } }, vertexShader: '#define CAST\n' + COMMON_VERT + V_BODY,
  fragmentShader: 'precision highp float; uniform float uLeaf; uniform vec3 uShadowDir; varying vec3 vLp; varying float vR; varying float vRad; varying vec4 vMid; varying vec3 vW; void main(){ if(vR<=.86&&vLp.y>.2){ vec3 d=vW-vMid.xyz; d-=uShadowDir*dot(d,uShadowDir); float rim=length(d/vec3(vRad,vMid.w,vRad)); if(fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))<(1.-uLeaf)*mix(.66,1.,smoothstep(.35,1.,rim))) discard; } }', colorWrite: false,
});
/** One tree in full: trunk, limbs, twigs and clumps of leaves, in a crown one unit wide and high. Every tree is this one, turned and
 * stretched, so it is grown with no plane of symmetry. `off` is a corner of a leaf card or a limb's thickness, scaled apart from the crown
 * so that wide trees get neither giant leaves nor fat twigs. */
/** With `plain` it is the same tree, bough for bough, with a quarter of the twigs and of the clumps, which are larger. */
export function foliageGeometry(plain = false, lobes = 12, each = 20): THREE.BufferGeometry {
  let seed = 20261225; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const pos: number[] = [], off: number[] = [], leaf: number[] = []; const put = (p: THREE.Vector3, o: THREE.Vector3, u: number, v: number, w: number) => { pos.push(p.x, p.y, p.z); off.push(o.x, o.y, o.z); leaf.push(u, v, 0, w); };
  const limb = (a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number, n: number) => {
    if (plain) n = n > 4 ? 3 : 2;
    const d = b.clone().sub(a).normalize(), s = Math.abs(d.y) > 0.95 ? V(1, 0, 0) : V(0, 1, 0), u = s.cross(d).normalize(), w = d.clone().cross(u);
    const at = (r: number, k: number) => { const t = (k / n) * Math.PI * 2; return V(0, 0, 0).addScaledVector(u, Math.cos(t) * r).addScaledVector(w, Math.sin(t) * r); };
    for (let k = 0; k < (n === 2 ? 1 : n); k++) for (const [c, r, j] of [[a, ra, k], [b, rb, k], [b, rb, k + 1], [a, ra, k], [b, rb, k + 1], [a, ra, k + 1]] as [THREE.Vector3, number, number][]) put(c, at(r, j), 0, 0, -1);
  };
  const fork = V(0.03, 0.3, -0.02); limb(V(0, -0.03, 0), fork, 0.085, 0.055, 6); limb(fork, V(-0.05, 0.72, 0.06), 0.055, 0.016, 5);
  for (let i = 0; i < lobes; i++) {
    const t = (i + 0.5) / lobes, y = 0.36 + 0.5 * t, a = i * 2.39996 + rnd() * 0.7, ring = 0.62 * Math.sqrt(Math.max(0.04, 1 - ((y - 0.56) / 0.4) ** 2)) * (0.8 + 0.35 * rnd()), c = V(Math.cos(a) * ring, y, Math.sin(a) * ring);
    const from = V(0.01, 0.27 + 0.32 * t, 0.01), mid = from.clone().lerp(c, 0.55).add(V(0, 0.03, 0)); limb(from, mid, 0.028, 0.016, 4); limb(mid, c, 0.016, 0.007, 3);
    for (let k = 0; k < 7; k++) {
      const e = V(rnd() - 0.5, rnd() * 0.6 - 0.05, rnd() - 0.5).normalize().multiplyScalar(0.26 + 0.14 * rnd()); e.y *= 0.5; const m = mid.clone().lerp(c, 0.1 + 0.15 * k), tip = m.clone().add(e); if (!plain || k % 2 === 0) limb(m, tip, 0.011, 0.004, 2);
      for (let j = 0; j < 2; j++) { const s = m.clone().lerp(tip, 0.45 + 0.4 * j), z = V(rnd() - 0.5, rnd() * 0.5, rnd() - 0.5).normalize().multiplyScalar(0.15); z.y *= 0.5; if (!plain) limb(s, s.clone().add(z), 0.005, 0.002, 2); }
    }
    for (let k = 0; k < each; k++) {
      const q = 1 - (2 * (k + 0.5)) / each, h = k * 2.39996 + rnd(), m = Math.sqrt(1 - q * q), dir = V(Math.cos(h) * m, q, Math.sin(h) * m), p = c.clone().add(V(dir.x * 0.4, dir.y * 0.17, dir.z * 0.4).multiplyScalar(0.72 + 0.34 * rnd()));
      const face = dir.clone().multiplyScalar(0.6).add(V(rnd() - 0.5, rnd() - 0.2, rnd() - 0.5)).normalize(), u = face.clone().cross(V(rnd(), rnd() + 0.2, rnd())).normalize(), v = face.clone().cross(u), id = Math.floor(rnd() * 997) / 997;
      if (plain && k % 6 !== 1) continue; const big = plain ? 2 : 1, at = (x: number, z: number) => u.clone().multiplyScalar(x * big).addScaledVector(v, z * big); for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) put(p, at(x, z), x, z, id);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('off', new THREE.BufferAttribute(new Float32Array(off), 3)); g.setAttribute('leaf', new THREE.BufferAttribute(new Float32Array(leaf), 4)); return g;
}
export function treeGeometry(detail: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(detail ? 0.62 : 0.68, detail), p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setXYZ(i, p.getX(i) * 1.55, 0.58 + y * 0.68, p.getZ(i) * 1.55); }
  const t = new THREE.CylinderGeometry(0.07, 0.11, 0.34, 5, 1, true).toNonIndexed(); t.translate(0, 0.1, 0);
  if (!detail) return new THREE.BufferGeometry().setAttribute('position', p);
  const a = p.array as Float32Array, b = t.getAttribute('position').array as Float32Array, out = new Float32Array(a.length + b.length); out.set(a); out.set(b, a.length);
  const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.BufferAttribute(out, 3)); return r;
}

export const lampMaterial = new THREE.ShaderMaterial({
  uniforms: { ...U }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: COMMON_VERT + LAMP_GLSL + `attribute float lamp; uniform float uPx; uniform vec4 uLightBox; uniform float uLampR,uGlowOn; varying float vA; varying vec3 vC; void main(){ int k=int(lamp*255.+.5); vec4 L=LAMP[k]; vec4 w=modelMatrix*vec4(position.xyz,1.); w.y+=LAMP_H[k].x; vec4 mv=viewMatrix*w; gl_Position=projectionMatrix*mv; float s=2.4*sqrt(L.w)/(uPx*-mv.z); gl_PointSize=clamp(s,1.6,22.); vA=min(1.,s/1.6)*min(1.4,L.w); vC=L.rgb; /* a cap hides the bulb from above; from far off a lamp and its lit ground are one speck, so there it stays */ if(LAMP_OPEN[k]<.5&&uLightBox.w>.5){ float d=length(mv.xyz), up=(cameraPosition.y-w.y)/d; vA*=mix(1.,.04,smoothstep(.04,.3,up)*(1.-smoothstep(1500.,4500.,d))); } if(uGlowOn>.5&&uLampR>0.) vA*=1.-smoothstep(uLampR*.4,uLampR*.97,length(mv.xyz)); /* the glow of the ground takes over */ }`,
  fragmentShader: `precision highp float; uniform float uLamps; varying float vA; varying vec3 vC; void main(){ vec2 p=gl_PointCoord*2.-1.; float d=dot(p,p); if(d>1.) discard; gl_FragColor=vec4(vC*(exp(-d*5.)*1.2+exp(-d*28.)*3.2)*uLamps*vA,1.); }`,
});
