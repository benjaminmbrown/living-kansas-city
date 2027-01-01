import * as THREE from 'three';
import { PART_GLSL, partUniforms } from './part.ts';
import { COMMON_FRAG, COMMON_VERT, U } from './env.ts';
import { AWAKE_GLSL } from './lamps.ts';

const VERT = COMMON_VERT + /* glsl */ `
attribute vec4 pos4; attribute vec4 attr; attribute vec4 yr4; uniform float uYear; varying vec3 vW; varying vec3 vP; varying vec3 vR; varying float vH; varying vec4 vA; varying vec2 vL;
// yr4 holds the year a building was built, low byte then high; a tile without it reads as zero, which always shows
void main(){ vec4 w=modelMatrix*vec4(pos4.xyz,1.); vW=w.xyz; vP=pos4.xyz*2047.9375; vR=vP+(modelMatrix[3].xyz-cameraPosition); vL=vP.xz; vH=pos4.w*4095.875; vA=floor(attr*255.+.5); vec4 e=viewMatrix*w; gl_Position=projectionMatrix*e; /* maps have some buildings twice, or lying in one another: each counts as up to 15 cm farther from the eye than it is, by a number of its own, which settles whose roof and wall is seen, or both would flicker; never nearer, as doors and bulbs stand just before the walls */ gl_Position.z-=projectionMatrix[3][2]*(1.-fract(vA.y*.618+vA.x*.37))*.15/max(1.,length(e.xyz));
  if(floor(yr4.x*255.+.5)+floor(yr4.y*255.+.5)*256.>uYear) gl_Position=vec4(2.,2.,2.,1.); }`;

/** What roofs are covered with: the share of the buildings, and the color. From dark to light, so that the flat part of a dark house is dark as well. Spread and shares follow aerial photos of nine parts of the metro. */
export type Cover = [share: number, r: number, g: number, b: number];
export const SHINGLES: Cover[] = [[.08, .165, .165, .172], [.07, .235, .19, .16], [.14, .27, .27, .277], [.18, .33, .292, .262], [.18, .325, .322, .32], [.25, .375, .365, .35], [.10, .415, .41, .395]];
export const FLATS: Cover[] = [[.07, .12, .12, .125], [.04, .20, .155, .125], [.12, .27, .265, .26], [.13, .41, .395, .37], [.34, .475, .47, .46], [.19, .56, .56, .555], [.11, .68, .68, .68]];
const cover = (name: string, list: Cover[]) => { let upTo = 0; return `vec3 ${name}(float q){ ${list.map(([share, ...c], i) => `${i < list.length - 1 ? `if(q<${(upTo += share).toFixed(4)}) ` : ''}return vec3(${c.map((v) => v.toFixed(3)).join(',')});`).join(' ')} }`; };

// styles: 0 wood 1 brick 2 brownstone 3 stone 4 concrete 5 glass 6 industrial 7 civic 8 structure 9 modern
// tints, for named landmarks: 1 gilded dome 2 mirror glass 3 white steeple 4 white shells, glass south front 5 ballpark green 6 lit sign 7 no windows 8 tall arched windows 9 white structure 10 a barn: red boards, a metal roof, few windows
const FRAG = COMMON_FRAG + AWAKE_GLSL + /* glsl */ `
varying vec3 vW; varying vec3 vP; varying vec3 vR; varying float vH; varying vec4 vA; varying vec2 vL; uniform float uMode; ${PART_GLSL}
vec3 pick(vec3 a,vec3 b,vec3 c,vec3 d,float r){return r<.25?a:r<.5?b:r<.75?c:d;}
${cover('shingles', SHINGLES)}
${cover('flats', FLATS)}
void main(){
  REFLCLIP
  if(notHere(vW,vL,uMode>1.5)) discard;
  ${'' /* the way a wall faces, from the change between pixels: of the place seen from the camera, whose numbers are small close up, so that little is lost in rounding and windows do not speckle */}
  vec3 N=normalize(cross(dFdx(vR),dFdy(vR))); vec3 V=normalize(cameraPosition-vW); if(dot(N,V)<0.) N=-N;
  int st=int(vA.x+.5); float r=floor(vA.y+.5)/255., H=floor(vA.z+.5); int tint=int(vA.w+.5); float r2=fract(r*7.31+.13), r3=fract(r*17.7+.41); float px=max(length(dFdx(vP)),length(dFdy(vP)));
  vec3 wall,roof; float fh=3.3, ww=2.6, wf=.46, wfh=.5; float glass=0.;
  if(st==0){ wall=pick(vec3(.72,.69,.60),vec3(.62,.64,.60),vec3(.76,.72,.65),vec3(.50,.55,.57),r); wall=mix(wall,pick(vec3(.62,.47,.36),vec3(.66,.60,.42),vec3(.44,.50,.43),vec3(.80,.79,.75),r2),step(.55,r3)); roof=pick(vec3(.30,.28,.27),vec3(.37,.33,.30),vec3(.34,.35,.36),vec3(.42,.34,.29),r2); fh=2.9; ww=2.9; wf=.3; wfh=.42; }
  else if(st==1){ wall=pick(vec3(.43,.235,.18),vec3(.50,.295,.225),vec3(.39,.225,.18),vec3(.54,.37,.29),r); roof=pick(vec3(.34,.32,.31),vec3(.46,.44,.42),vec3(.28,.27,.27),vec3(.52,.50,.47),r2); fh=3.2; ww=2.3; wf=.38; wfh=.52; }
  else if(st==2){ wall=pick(vec3(.40,.25,.20),vec3(.46,.30,.23),vec3(.52,.36,.28),vec3(.42,.22,.17),r); roof=pick(vec3(.30,.29,.29),vec3(.36,.36,.38),vec3(.41,.38,.35),vec3(.27,.26,.27),r2); fh=3.4; ww=2.2; wf=.42; wfh=.56; }
  else if(st==3){ wall=pick(vec3(.72,.67,.58),vec3(.66,.61,.53),vec3(.76,.72,.65),vec3(.60,.56,.50),r); roof=vec3(.48,.47,.45); fh=3.6; ww=2.4; wf=.42; wfh=.55; }
  else if(st==4){ wall=pick(vec3(.60,.58,.54),vec3(.66,.63,.57),vec3(.54,.53,.51),vec3(.58,.52,.46),r); roof=vec3(.50,.49,.47); fh=3.5; ww=2.2; wf=.62; wfh=.5; }
  else if(st==5){ wall=pick(vec3(.22,.30,.36),vec3(.28,.36,.40),vec3(.18,.24,.30),vec3(.34,.38,.40),r); roof=vec3(.42,.43,.44); fh=3.9; ww=1.6; wf=.88; wfh=.84; glass=1.; }
  else if(st==6){ wall=pick(vec3(.60,.59,.56),vec3(.52,.42,.35),vec3(.66,.64,.60),vec3(.48,.50,.52),r); roof=pick(vec3(.60,.60,.59),vec3(.70,.70,.69),vec3(.50,.50,.50),vec3(.44,.43,.42),r2); fh=4.6; ww=5.5; wf=.4; wfh=.28; }
  else if(st==7){ wall=pick(vec3(.70,.66,.58),vec3(.55,.31,.24),vec3(.64,.62,.58),vec3(.73,.70,.64),r); roof=pick(vec3(.40,.39,.38),vec3(.38,.46,.42),vec3(.45,.43,.41),vec3(.32,.33,.35),r2); fh=3.9; ww=3.; wf=.4; wfh=.56; }
  else if(st==8){ wall=vec3(.62,.60,.57); roof=vec3(.60,.585,.56); wf=0.; }
  else { wall=pick(vec3(.56,.55,.53),vec3(.64,.60,.55),vec3(.40,.38,.37),vec3(.58,.40,.31),r); roof=vec3(.52,.51,.49); fh=3.4; ww=2.1; wf=.6; wfh=.62; glass=.35; }
  if(tint==2){ wall=vec3(.13,.21,.30); fh=3.8; ww=1.5; wf=.97; wfh=.9; glass=1.; }
  if(tint==9||tint==4){ wall=vec3(.84,.84,.82); roof=vec3(.80,.80,.78); }
  if(tint==10){ wall=mix(vec3(.19,.05,.04),vec3(.235,.075,.055),r2); roof=mix(vec3(.46,.46,.45),vec3(.33,.32,.31),step(.6,r3)); fh=3.6; ww=5.2; wf=.15; wfh=.24; }
  if(tint==7||tint==11) wf=0.;
  if(tint==8){ fh=13.; ww=6.5; wf=.46; wfh=.7; }
  wall=mix(vec3(dot(wall,vec3(.333))),wall,.92); wall*=.92+.18*r3;
  float up=N.y, spec=0.; vec3 alb; vec3 emit=vec3(0.); float ao=1.;
  if(up>.32){ float pitched=1.-smoothstep(.93,.985,up); if((tint==0||tint==7)&&st!=8){ float q=fract(r*23.7+.19); if(st==6) q=.07+.93*q; /* few warehouses are dark */ roof=mix(flats(q),st<5||st==9?shingles(q):roof,pitched); } /* landmarks keep a roof of their own; so do pitched roofs of glass, metal and civic buildings */ alb=roof*(.9+.2*r3); alb*=.94+.1*noise(vP.xz*.07+r);
    if(pitched>.5&&px<.5) alb*=.93+.09*step(.5,fract(vP.y*3.2));
    if(up>.995&&st!=0&&st!=8){ float g=h21(floor(vP.xz/5.)+r*91.); alb=mix(alb,roof.g<.2?alb*1.6:alb*.72,step(.94,g)*smoothstep(3.,.8,px)); } ao=1.;
  } else {
    ${'' /* the facade tangent comes from a quantized bearing, so windows hold still however noisy the derivative normal is */}
    float th=floor(atan(N.x,-N.z)*162.97466+.5)/162.97466; vec2 tq=vec2(cos(th),sin(th)); float u=dot(vP.xz,tq); float v=vH; alb=wall;
    float win=0., lum=0., id=0.; float top=step(v,H-.5);
    if(wf>.01&&v>0.){
      float fu=u/ww, fv=v/fh; vec2 ce=floor(vec2(fu,fv)); vec2 fr=fract(vec2(fu,fv))-.5; float ax=px/ww, ay=px/fh; float lod=smoothstep(.95,.34,max(ax,ay*.8)), lodF=smoothstep(1.25,.5,ay);
      float wx=smoothstep(wf*.5+ax*.5,wf*.5-ax*.5,abs(fr.x)), wy=smoothstep(wfh*.5+ay*.5,wfh*.5-ay*.5,abs(fr.y-.04)); if(st==5&&r2<.4) wx=1.; if(st==4&&r2>.6) wx=1.;
      if(tint==8){ float ar=wf*ww*.5; wx=smoothstep(ar+px*.5,ar-px*.5,length(vec2(fr.x*ww,max(0.,(fr.y-.04-wfh*.5)*fh+ar)))); }
      ${'' /* too far to resolve windows, a facade still shows its floors as bands of glazing */}
      win=mix(mix(wf*wfh*.92,wy*wf*.96,lodF),wx*wy,lod)*top; id=h21(ce+vec2(r*311.,floor(th*20.)));
      ${'' /* people come and go: every few minutes, each window in its own time, whoever is behind it decides anew. The hour still says how many are lit. uTime starts over after 3600 s, so every rhythm fits into that a whole number of times */}
      if(uLamps>.01){ float beat=floor(12.+18.*fract(id*57.3)), turn=mod(floor(uTime*beat/3600.+id*91.7),beat); id=h21(vec2(id*719.3+turn*3.7,turn*1.31+id*83.)); }
      vec3 gl=mix(vec3(.13,.15,.17),vec3(.26,.31,.35),r3); alb=mix(alb,mix(gl,wall*.55,glass*.35),win*(.86));
      if(st!=5&&px<.45&&lod>.5) alb*=1.-.18*smoothstep(wf*.5+.06,wf*.5,abs(fr.x))*smoothstep(wfh*.5+.02,wfh*.5+.10,-(fr.y-.04)+.02)*(1.-win);
      ${'' /* who is awake: homes peak in the evening, offices in the day with a sparse late floor */}
      float hr=uHour, late=hr<12.?hr+24.:hr, bed=21.5+3.5*fract(r*17.3)+4.*step(.96,fract(r*41.7));
      ${'' /* a house is one home; a taller building holds many, each with hours of its own */}
      float own=H>10.?h21(vec2(floor(u/9.)+r*83.,ce.y+r*29.)):r;
      float home=homeAwake(own,hr), off=smoothstep(6.,8.5,hr)*(1.-smoothstep(17.5,21.5,hr))+.11;
      bool office=H>42.||st==5||st==4||st==7||st==6; float occ=office?off*.56+.06:home*.45; if(st==6) occ*=.35; if(st==3) occ*=.8;
      occ*=mix(.12,1.15,smoothstep(.12,.55,fract(r*29.3))); ${'' /* some buildings are simply dark tonight */}
      float fl=h21(vec2(ce.y,r*97.)); float oc=office?occ*(.25+1.15*step(.45,fl)*fl)*(.45+.75*r3):occ*(.5+r3); float on=step(id,oc); float flick=h21(ce+r*13.);
      vec3 lc=office?mix(vec3(1.,.83,.60),vec3(.80,.89,1.),step(.62,h21(vec2(ce.y*.37,r*71.)))*.85):mix(vec3(1.,.58,.26),vec3(1.,.77,.50),flick); if(flick>.965&&!office) lc=vec3(.45,.6,1.);
      if(tint==10){ oc=0.; on=0.; }
      float blk=h21(floor(vec2(u/11.,v/(fh*3.)))+r*53.); float Lf=office?step(h21(vec2(ce.y,r*191.)),oc*1.15)*(.3+.6*blk):oc*(.3+1.2*blk*blk);
      float L=mix(mix(oc*(.25+1.3*blk*blk),Lf,lodF),on*(.35+1.1*flick*flick),lod); lum=win*L*uLamps*(tint==2?.4:1.); emit+=lc*lum*(office?.95:1.05);
      float floorLine=smoothstep(.06,.0,abs(fract(fv)-.02))*lod; if(st==4||st==3||st==9) alb*=1.-.1*floorLine;
      ${'' /* ground-floor glow for shops; a low building is more likely a house: few have it, and it goes off at bedtime */}
      if((st==1||st==3||st==9||st==5)&&v<4.&&r3>(H<10.&&st!=5?.85:.45)) emit+=vec3(1.,.78,.5)*uLamps*.3*(H<10.&&st!=5?1.-smoothstep(bed-.1,bed+.1,late):1.)*smoothstep(.2,1.,v)*(h21(vec2(floor(u/7.),r*31.))>.45?1.:.1)*(1.-smoothstep(1.5,6.,px)*.6);
      spec=win*(.35+glass*.5);
    }
    if(st==0&&px<.25) alb*=.95+.07*step(.5,fract(v*4.));
    if(st==2&&v<1.4) alb*=.85; if(v>H-.7&&st!=0&&st!=8&&H>6.) alb*=1.1;
    ao=mix(.52,1.,smoothstep(-1.,9.,v)); if(glass>.5) ao=mix(ao,1.,.3);
  }
  if(tint==1&&H>40.&&up>.12&&up<.93&&vH>H*.72){ alb=vec3(.93,.66,.17); spec=.6; emit+=vec3(1.,.72,.28)*uLamps*.3; } ${'' /* only the curved dome is gilded */}
  if(tint==3&&vH>H*.6){ alb=vec3(.88,.87,.83); emit*=0.; spec=0.; }
  if(tint==4&&N.z>.6&&up<.5&&vH>0.&&vH<H*.42){ float bar=smoothstep(.05,.02,min(abs(fract(vP.x/3.)-.5),abs(fract(vP.y/3.)-.5)))*smoothstep(.8,.2,px); alb=mix(vec3(.20,.27,.31),vec3(.62,.64,.64),bar); spec=.85*(1.-bar); emit+=vec3(1.,.78,.5)*uLamps*.3*(1.-bar); }
  if(tint==5&&up<=.32) alb=mix(alb,vec3(.09,.23,.16),.85);
  if(tint==6){ alb=vec3(.92,.92,.94); emit=mix(vec3(1.,.96,.92),vec3(1.,.12,.08),smoothstep(.22,.3,abs(vH/max(H,1.)-.55)))*uLamps*1.4; }
  if(tint==11&&up<-.5){ alb=vec3(.86); emit+=vec3(.94,.97,1.)*uLamps*.85; } ${'' /* the underside of a filling station's canopy */}
  if(st==8){ ao=.95; if(up>.93&&tint!=4){ alb=mix(alb,vec3(.235,.235,.24),.72); emit+=vec3(1.,.72,.42)*uLamps*step(4.5,H)*.12*(.6+.8*noise(vP.xz*.02)); } else emit+=vec3(1.,.8,.55)*uLamps*step(4.5,H)*(tint==9||tint==4?.09:.03); } ${'' /* a garage has lamps on its decks; a shelter or a carport, which is lower, has none */}
  if(uPlain>0.){ vec3 pc=up>.32?vec3(.80,.78,.73):vec3(.72,.70,.65); alb=mix(alb,pc,uPlain); spec*=1.-uPlain; }
  float sn=uSnow*smoothstep(.45,.8,up)*(st==8?.3:.94); alb=mix(alb,vec3(.88,.90,.94),sn); alb*=1.-.2*uWet*(1.-sn);
  vec3 c=lit(alb,N,vW,ao); if(tint==11&&up>.2) c-=mix(vec3(dot(alb,vec3(.33))),alb,.55)*lampLight(vW,N)*ao*.95; ${'' /* its lamps are under the roof */}
  if(spec>.01){ vec3 R=reflect(-V,N); float fr=.06+.82*pow(1.-max(dot(N,V),0.),4.); vec3 s=sky(vec3(R.x,max(R.y,.02),R.z)); float skyK=mix(.55,1.,smoothstep(-.1,.4,R.y)); s=mix(uGndCol*1.2,s,skyK);
    c=mix(c,s*(.75+.25*r3),spec*fr*(st==5?.95:.6)); c+=uSunCol*pow(max(dot(R,uSunDir),0.),90.)*spec*.55*(1.-uCloud); }
  c+=emit*1.15;
  ${'' /* aviation beacons on the tallest roofs */}
  if(H>120.&&vH>H-7.&&up<.5){ float th=floor(atan(N.x,-N.z)*162.97466+.5)/162.97466, w=clamp(px*1.3,.4,3.); vec2 q=vec2(mod(dot(vP.xz,vec2(cos(th),sin(th))),16.)-8.,vH-H+w+.3); c+=vec3(1.,.05,.02)*uLamps*1.1*(.35+.65*smoothstep(-.2,.8,sin(uTime*1.6+r*20.)))*smoothstep(w,w*.35,length(q)); } ${'' /* warning lights for aircraft: small lamps along the edge of the roof */}
  if(uXray>.01){ c=mix(c,c*.28+vec3(.012,.018,.026),uXray); }
  gl_FragColor=vec4(fog(c,vW,cameraPosition),1.);
}`;
export function buildingMaterial(far: boolean) {
  return new THREE.ShaderMaterial({ uniforms: { ...U, uMode: { value: far ? 2 : 0 }, ...partUniforms() }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide });
}

/** Depth-only material used by the shadow pass for static meshes. */
export const depthMaterial = new THREE.ShaderMaterial({
  uniforms: { uYear: U.uYear }, vertexShader: 'attribute vec4 pos4; attribute vec4 yr4; uniform float uYear; void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(pos4.xyz,1.); if(floor(yr4.x*255.+.5)+floor(yr4.y*255.+.5)*256.>uYear) gl_Position=vec4(2.,2.,2.,1.); }', fragmentShader: 'void main(){}', side: THREE.DoubleSide, colorWrite: false,
  polygonOffset: true, polygonOffsetFactor: 1.6, polygonOffsetUnits: 2,
});
