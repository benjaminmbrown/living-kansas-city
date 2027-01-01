/**
 * What stands in the fields (tools/bake/farms.py tells them from grass, city.json "farms" names the crops). The plants are drawn as see-through layers above the ground,
 * as high as the crop is on the day: rows with depth close up, and one raised canopy from further off. The card of a field reads the same day.
 */
import { say } from './say.ts';
import * as THREE from 'three';
import { leanPicture } from './lean.ts';
import { CITY } from '../../../shared/city.ts';
import { ACROSS, type Fields } from './crops-cut.ts';
import { GROWN } from './part.ts';
import { COMMON_FRAG, COMMON_VERT, table, U } from './env.ts';

/** The day of the year of a "month-day". */
export const dayOf = (d: string) => { const [m, k] = d.split('-').map(Number); return (Date.UTC(2001, m - 1, k) - Date.UTC(2001, 0, 1)) / 864e5 + 1; };
/** The city's crops for the shader, by their number in the tiles less one: first and last day of planting and of harvest, and the ripe colour with the height. */
const crops = CITY.farms?.crops ?? [], eight = <T,>(f: (i: number) => T) => Array.from({ length: 8 }, (_, i) => f(i));
export const cropDays = eight((i) => (crops[i] ? new THREE.Vector4(...crops[i].plant.map(dayOf), ...crops[i].harvest.map(dayOf)) : new THREE.Vector4()));
export const cropLook = eight((i) => { const k = new THREE.Color(crops[i]?.ripe ?? '#000000'); return new THREE.Vector4(k.r, k.g, k.b, crops[i]?.height ?? 1); });

/** Metres between two rows. They are sown 0.76 m (30 inches) apart; drawn a little wider, so that the dark lane between them shows from above as it does in photographs. */
export const ROW = 1.0;
/** The crop calendar in the shaders. `cropAt` gives the days since a field was sown, those from sowing to harvest, and its two own numbers. stageOf() is the same in script. */
export const CALENDAR = /* glsl */ `
uniform float uFarmDay; uniform vec4 uCropDays[8], uCropLook[8]; uniform vec3 uCropTone[8];
// Plants, rows and the closed canopy are drawn in three ways and have to look alike where one takes over. seen: 0 rows, 1 canopy; up: how steeply one looks down, since from low down one sees sunlit tips and no soil or shade
// how much the plain ground, and the rows drawn on it, still differ from the single plants, measured at tilts of 20 to 88 degrees: the first of each is for a low view, the second what is added straight from above
vec3 cropFrom(bool corn,float seen,float up,bool rows){ float t=clamp((up-.6)/.4,0.,1.); t*=t; return rows?(corn?vec3(.90,.88,.88)*mix(vec3(1.),mix(vec3(.60,.65,.67),vec3(.68,.80,.73),clamp(seen*1.6-.4,0.,1.)),t):vec3(1.25,.95,1.20)*mix(vec3(1.),vec3(1.13,1.08,1.15),t)):(corn?vec3(1.06,.90,.93)*mix(vec3(1.),vec3(.79,.755,.71),t):vec3(.76,.74,.59)*mix(vec3(1.),vec3(1.18,1.12,1.18),t)); }
vec3 cropAlike(bool corn,float seen,float up){ int o=corn?0:1; float low=1.-clamp(up,0.,1.); return mix(mix(uCropTone[o],uCropTone[6+o],min(1.,seen*2.)),uCropTone[2+o],max(0.,seen*2.-1.))*mix(min(1.,1.42-.97*low),.82+low*low,min(1.,seen*2.)); }
vec3 cropOld(vec3 k,vec4 A){ float gone=smoothstep(12.,85.,A.x-A.y); return mix(k,mix(k,vec3(dot(k,vec3(.30,.59,.11)))*vec3(1.10,1.,.82),.72)*.94,gone); } // cut stalks are golden at first; rain and frost turn them a pale greyish tan by winter
float cropRipe(bool rows,float ripe){ return rows?clamp(ripe*1.7-.35,0.,1.):ripe; } // the upper leaves, which one sees, dry last
float own11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
vec4 cropAt(int kind,float num){ vec4 D=uCropDays[kind-1]; float r=own11(num*1.37+float(kind)*3.1), q=own11(num*2.71+7.), sown=mix(D.x,D.y,r); return vec4(mod(uFarmDay-sown+365.,365.),mod(mix(D.z,D.w,q)-sown+365.,365.),r,q); }
// what is sown in autumn stands low all winter and shoots up in spring
float cropCover(vec4 A){ return A.y>200.?max(.38*smoothstep(8.,45.,A.x),smoothstep(A.y-105.,A.y-62.,A.x)):smoothstep(7.,58.,A.x); }
float cropTilled(vec4 A){ float cut=step(A.y,A.x); return max(1.-cut,max(smoothstep(26.+20.*A.z,20.+20.*A.z,365.-A.x),step(.88,A.w)*smoothstep(18.,26.,A.x-A.y))); } // most stubble lies until spring, some is turned under in autumn
float cropTall(vec4 A,float full){ if(A.x>=A.y) return (1.-cropTilled(A))*full*(full>1.6?.19:.12); return full*(A.y>200.?max(.13*smoothstep(8.,45.,A.x),smoothstep(A.y-95.,A.y-45.,A.x)):smoothstep(5.,78.,A.x)); }`;

const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, fr = (x: number) => x - Math.floor(x), own11 = (p: number) => { p = fr(p * 0.1031); p *= p + 33.33; p *= p + p; return fr(p); }, year = (x: number) => ((x % 365) + 365) % 365;
/** How a field's crop stands on a day of the year: its height in metres and what a farmer would call it. `kind` and `num` are as in the tiles. */
export function stageOf(day: number, kind: number, num: number): { tall: number; stage: string } {
  const D = cropDays[kind - 1], full = cropLook[kind - 1].w, r = own11(num * 1.37 + kind * 3.1), q = own11(num * 2.71 + 7), sown = D.x + (D.y - D.x) * r, age = year(day - sown), life = year(D.z + (D.w - D.z) * q - sown);
  if (age >= life) { const tilled = Math.max(1 - sm(20 + 20 * r, 26 + 20 * r, 365 - age), q >= 0.88 ? sm(18, 26, age - life) : 0); return tilled > 0.5 ? { tall: 0, stage: 'Harvested, the ground is tilled' } : { tall: (1 - tilled) * full * (full > 1.6 ? 0.19 : 0.12), stage: 'Harvested, stubble is left' }; }
  const tall = full * (life > 200 ? Math.max(0.13 * sm(8, 45, age), sm(life - 95, life - 45, age)) : sm(5, 78, age));
  return { tall, stage: age < 8 ? 'Just sown' : age > life - 14 ? 'Ripe, ready to harvest' : age > life - 34 ? 'Ripening' : life > 200 && age < life - 95 && age > 45 ? 'Low for the winter' : tall < full * 0.12 ? 'Coming up' : tall < full * 0.9 ? 'Growing' : 'Full height' };
}

/** Layers of plants by quality, the highest first, so that those below it are mostly hidden before they cost anything. */
export const LAYERS_OF_PLANTS = 14;
const layers = new Float32Array(LAYERS_OF_PLANTS).map((_, i) => 1 - (i + 0.35) / LAYERS_OF_PLANTS);
const VERT = COMMON_VERT + GROWN + CALENDAR + /* glsl */ `
attribute vec4 pos4; attribute vec4 attr; attribute float layer; uniform float uLayers; varying vec3 vW; varying float vL; varying vec4 vA; varying vec3 vF; varying float vTall,vGrown,vUnder; varying vec2 vT;
void main(){ vT=pos4.xz*2.0479375+.5; vec4 A=floor(attr*255.+.5); int kind=int(A.z); vec4 w=modelMatrix*vec4(pos4.xyz,1.); vA=vec4(0.); vL=layer; vTall=0.; vF=vec3(A.y,A.z,A.w);
  if(kind<1||kind>8||uFarmDay<.5){ gl_Position=vec4(2.,2.,2.,1.); return; }
  vA=cropAt(kind,A.w); vTall=cropTall(vA,uCropLook[kind-1].w); vGrown=2.-2.*smoothstep(uSmallR.z*.38,uSmallR.z,distance(cameraPosition,w.xyz)); /* over most of the way: a short hand-over shows as a line across the field */ float tallNow=vTall*clamp(vGrown-1.,0.,1.); vL=1.-(1.-layer)*float(${LAYERS_OF_PLANTS})/uLayers; vUnder=layer<${layers[0].toFixed(3)}-.01?1.:0.; if(vTall<.04){ /* only what is the same for a whole field may be thrown away here: one corner of a triangle alone drags it across the sky */ gl_Position=vec4(2.,2.,2.,1.); return; }
  w.y+=tallNow*vL+.03; // first they cover the ground, lying flat, then they rise: half of them standing would look like holes to the shading of corners
  vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
const FRAG = COMMON_FRAG + CALENDAR + /* glsl */ `
uniform float uStandR; uniform vec3 uStandEye; uniform sampler2D uOver; varying vec2 vT; varying vec3 vW; varying float vL; varying vec4 vA; varying vec3 vF; varying float vTall,vGrown,vUnder;
void main(){
  if(vUnder>.5&&vGrown<1.4) discard; // the top one alone until they stand apart
  if(fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>=vGrown) discard; // seen from far they mix with the ground, which has their colour, pixel by pixel
  if(texture2D(uOver,vT).r>.5) discard; int kind=int(vF.y+.5); vec4 K=uCropLook[kind-1]; K.rgb=cropOld(K.rgb,vA); if(vA.y<=200.){ float far=distance(vW,uStandEye)/max(uStandR,1.); if(far<1.&&(far<.22||vL>mix(.30,1.06,smoothstep(.30,.96,far))+.22*(fract(sin(dot(floor(vW.xz*.7),vec2(12.99,78.23)))*43758.5)-.5))) discard; } /* among the plants the layers stand low, and rise as those thin out: neither a gap nor an edge shows */ float px=max(length(dFdx(vW.xz)),length(dFdy(vW.xz))), a=floor(vF.x+.5)*3.14159265/256.; vec2 across=vec2(-sin(a),cos(a)), along=vec2(cos(a),sin(a)); float u=dot(vW.xz,across), v=dot(vW.xz,along);
  bool corn=K.w>1.6, drilled=vA.y>200., cut=vA.x>=vA.y; float wide=drilled?.19:${ROW.toFixed(2)}, rowN=floor(u/wide), d=abs(fract(u/wide)-.5)*wide, step1=corn?.34:.22, cell=floor(v/step1+h11(rowN)*7.), h=h21(vec2(rowN,cell)), on=cropCover(vA), ripe=cropRipe(!drilled,smoothstep(vA.y-34.,vA.y-9.,vA.x));
  // how far from its row a plant reaches at this height: corn is widest at the middle and ends in a tassel, beans are round, stubble is bare stalks
  float reach=cut?.05+.03*h:corn?(vL>.86?.05:.07+.27*sin(3.14*min(1.,vL*.9+.06))):(.04+.38*on)*sqrt(max(0.,1.-vL*vL*.75)); if(corn&&!cut) reach*=(.10+.90*on*on*(3.-2.*on))*(1.-.38*ripe); // a thin green line on bare soil at first; the leaves hang when dry
  reach*=.55+.75*h;
  float dv=(fract(v/step1+h11(rowN)*7.)-.5)*step1, leaf=mix(noise(vW.xz*1.9+vL*3.1),.5,smoothstep(.18,.55,px)); /* finer than a pixel it would make waves */ if(corn&&!cut) reach*=1.-.5*pow(abs(dv)/step1*2.,2.); reach*=corn?.35+1.2*noise(vW.xz*7.3+vL*9.7):.7+.6*leaf; /* leaves stick out here and there, a row is no hedge */ if(vL>.62+.42*h) reach*=.35;
  // an ear on each plant from midsummer, green like the leaves until the husk has dried; cut stalks stand alone, with straw between them
  bool ear=corn&&!cut&&vA.x>72.&&vL>.32&&vL<.54&&length(vec2(d-.14*(.7+.6*h),dv))<.055; if(corn&&cut) reach=vL>.4?(abs(dv)<.05?.045:0.):.05+.12*h*leaf;
  float seen=smoothstep(.12,.36,px); if(!ear&&d*(1.-seen)>reach) discard; if(corn&&!cut&&vL>.86&&length(vec2(d,dv))*(1.-seen)>.055) discard; if(seen>.5&&h21(floor(vW.xz*1.3))>(cut?.4:smoothstep(.45,.9,on))) discard; // too far to tell rows apart, the canopy closes
  float s=noise(vW.xz*.0031)*.6+noise(vW.xz*.0137)*.4; vec3 green=${'cropGreen(corn,drilled,s)'}, c=mix(green,K.rgb,cut?1.:ripe); if(corn&&!cut&&vL>.86&&vA.x>66.) c=mix(c,vec3(.62,.52,.30),mix(.6,.12,seen));
  if(ear) c=mix(c*1.15,vec3(.82,.62,.24),ripe); else if(corn) c=mix(c,vec3(.78,.64,.26),.08*ripe);
  if(cut&&!corn) c*=.72; c*=.78+.42*leaf; c*=1.-.42*(1.-seen)*smoothstep(.04,wide*.5,d); c*=.86+.28*noise(vW.xz*.083); c*=1.-.10*smoothstep(3.,.8,px)*step(.5,fract(u/12.2)); /* dark between the rows, clumps, and the passes of the machine */ c*=mix(.38+.62*vL,.9+.1*vL,seen); if(!cut&&!drilled) c*=mix(vec3(1.),cropAlike(corn,seen,normalize(cameraPosition-vW).y)*mix(cropFrom(corn,seen,normalize(cameraPosition-vW).y,true),vec3(1.),ripe),on); c=mix(c,vec3(.86,.88,.92),clamp(uSnow*smoothstep(.55,1.,vL)*.7,0.,1.)); c*=1.-.25*uWet;
  vec3 N=normalize(vec3(across.x*(fract(u/wide)-.5)*.9*(1.-seen),1.,across.y*(fract(u/wide)-.5)*.9*(1.-seen))); gl_FragColor=vec4(fog(lit(c,N,vW,.55+.45*vL),vW,cameraPosition),1.); }`;
/** The green of a crop, for the ground below and the plants on it: corn dark and bluish, beans light, wheat in between. */
export const GREENS = /* glsl */ `vec3 cropGreen(bool corn,bool drilled,float s){ return corn?mix(vec3(.115,.205,.085),vec3(.15,.245,.10),s):drilled?mix(vec3(.19,.31,.13),vec3(.23,.35,.15),s):mix(vec3(.215,.315,.095),vec3(.255,.355,.12),s); }`;
/** Where plants.ts draws plants one by one instead: within this of the eye, metres. */
export const standing = { uStandR: { value: 0 }, uStandEye: { value: new THREE.Vector3() } };
export /** What each way of drawing a crop is multiplied by so that all come out alike, measured in summer at noon: rows of corn and of beans, their closed canopies, the plants themselves (a little less bright than their leaves), and halfway from rows to canopy. */
const cropTone = [[1.71, 1.58, 1.72], [1.27, 1.28, 1.37], [0.54, 0.57, 0.60], [0.57, 0.57, 0.62], [0.88, 0.84, 0.95], [0.72, 0.74, 0.80], [1.68, 1.61, 1.73], [0.89, 0.90, 0.96]].map((c) => new THREE.Vector3(...c));
export const cropUniforms = { ...standing, uCropTone: { value: table(cropTone) }, uCropDays: { value: table(cropDays) }, uCropLook: { value: table(cropLook) } };
export function cropMaterial() { return new THREE.ShaderMaterial({ uniforms: { ...U, ...cropUniforms, uLayers: { value: LAYERS_OF_PLANTS }, uOver: { value: null } }, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 /* above the ground of the tile, as the field itself is: the two are cut into different triangles */, vertexShader: VERT, fragmentShader: FRAG.replace('void main(){', GREENS + '\nvoid main(){') }); }
export function cropMesh(f: Fields, mat: THREE.Material, reach: number) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('pos4', new THREE.BufferAttribute(f.p, 4, true)); g.setAttribute('attr', new THREE.BufferAttribute(f.a, 4, true)); g.setAttribute('layer', new THREE.InstancedBufferAttribute(layers, 1)); g.setIndex(new THREE.BufferAttribute(f.i, 1)); g.instanceCount = LAYERS_OF_PLANTS; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), reach);
  const o = new THREE.Mesh(g, mat); o.userData.crops = true;
  const over = leanPicture(new THREE.DataTexture(f.over ?? new Uint8Array(ACROSS * ACROSS), ACROSS, ACROSS, THREE.RedFormat)); f.over = undefined; over.needsUpdate = true; o.userData.over = over; o.onBeforeRender = (_r, _s, _c, _g, m) => say(m as THREE.ShaderMaterial, 'uOver', over);
  return o;
}
