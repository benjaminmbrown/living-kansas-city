import * as THREE from 'three';
import { U } from './env.ts';
import type { Strings } from './strings.ts';
import type { City } from '../../../shared/city.ts';

/**
 * Strings of holiday lights along the roof edges of some of the houses, in the seasons a city names (city.json "decorations"). Nobody
 * publishes which homes put lights up, so which ones do here is drawn by lot, and the layer says it is simulated; in the places a city
 * lists, every building is lit. A string follows the edges where a roof meets a wall. Only the bulbs shine, after dark; by day there is
 * nothing to see of them from the air.
 */
export type Season = NonNullable<City['decorations']>[number];
const DAY = 864e5;
/** the day a season starts or ends in a year: "MM-DD", or "thanksgiving", the fourth Thursday of November */
export function dayIn(year: number, when: string): number {
  if (when === 'thanksgiving') { const first = new Date(Date.UTC(year, 10, 1)).getUTCDay(); return Date.UTC(year, 10, 1 + ((4 - first + 7) % 7) + 21); }
  const [m, d] = when.split('-').map(Number); return Date.UTC(year, m - 1, d);
}
/** The season on a calendar day, both ends included; one that ends before it starts runs over the new year. */
export function seasonOn(seasons: Season[] | undefined, year: number, month: number, day: number): Season | null {
  const t = Date.UTC(year, month - 1, day);
  return seasons?.find((s) => [year - 1, year].some((y) => { const a = dayIn(y, s.from); let b = dayIn(y, s.to); if (b < a) b = dayIn(y + 1, s.to); return t >= a && t < b + DAY; })) ?? null;
}

/** The season on a day, with only those of its fully lit places whose own dates take the day in. */
export function decorOn(seasons: Season[] | undefined, year: number, month: number, day: number): Season | null {
  const s = seasonOn(seasons, year, month, day); return s && { ...s, all: s.all?.filter((p) => seasonOn([{ ...s, from: p.from ?? s.from, to: p.to ?? s.to }], year, month, day)) };
}

const SETS = 5, ALONE = 6;
export const decorUniforms = { /** the colours of a string, four to a set; a house keeps to one set */ uBulb: { value: Array.from({ length: SETS * 4 }, () => new THREE.Vector3(1, 0.75, 0.4)) }, /** where every building is lit: mixed along the low ones, one to a tower */ uAlone: { value: Array.from({ length: ALONE }, () => new THREE.Vector3(1, 0.75, 0.4)) } };
/** Sets of up to four colours each, repeated to fill. */
export function paintBulbs(sets: string[][], alone: string[] = [...new Set(sets.flat())]) { for (let k = 0; k < ALONE; k++) { const c = new THREE.Color().setStyle(alone[k % alone.length], THREE.LinearSRGBColorSpace); decorUniforms.uAlone.value[k].set(c.r, c.g, c.b); } for (let s = 0; s < SETS; s++) for (let k = 0; k < 4; k++) { const set = sets[s % sets.length], c = new THREE.Color().setStyle(set[k % set.length], THREE.LinearSRGBColorSpace); decorUniforms.uBulb.value[s * 4 + k].set(c.r, c.g, c.b); } }
/** What the strings do, and which part of the houses does each (`to`, rising to 1). The first is steady; PLAY_GLSL below goes by the order. */
export const SHOWS = [['steady', 0.36], ['swell', 0.43], ['twinkle', 0.5], ['alternate', 0.56], ['chase', 0.62], ['blink', 0.66], ['colour change', 0.74], ['rainbow', 0.82], ['fade to a new colour', 0.89], ['sparkle', 0.95], ['fill up', 1]] as const;
const upTo = (n: (typeof SHOWS)[number][0]) => SHOWS.find((s) => s[0] === n)![1].toFixed(3);
/** The number of a house from 0 to 1 that SHOWS goes by, from the one its bulbs carry (0 to 255, see strings.ts). */
export const showOf = (h: number) => (h * 0.7548777) % 1;
/** How a string plays, by a number for the house (0 to 1), the bulb's place along it and its colour's place in the set: some do what the controllers
 * sold with such strings do; the rest are steady. `c` is the bulb's own colour, and may change to others of the season's (uAlone). No whole string goes on and off faster
 * than once a second, and all are steady for whoever asks their computer for less motion. They go nearly dark in between: a bulb at a third of its strength still looks full
 * on against the night. uTime starts over after an hour, so every rhythm fits into that a whole number of times. */
export const PLAY_GLSL = `uniform vec3 uAlone[${ALONE}];
  vec3 season(float x){ x=mod(x,${ALONE}.); float i=floor(x), f=smoothstep(.45,1.,x-i), n=mod(i+1.,${ALONE}.); vec3 a=vec3(0.), b=vec3(0.); for(int j=0;j<${ALONE};j++){ if(j==int(i)) a=uAlone[j]; if(j==int(n)) b=uAlone[j]; } return mix(a,b,f); }
  float play(float house,float k,float slot,float t,inout vec3 c){ const float T=6.2831853; float p=fract(sin(house*917.31)*43758.5453), q0=fract(sin(house*533.17)*24634.6345);
  // every house has a start and a pace of its own, half to one and a half times the usual, and runs now ahead and now behind, so that no two keep step
  t=t*(floor(mix(9.,28.,q0))/18.)+1.3*sin(T*(t/45.+q0))+.7*sin(T*(t/18.+p*3.)); float a=T*(t*.25+p);
  if(house<${upTo('steady')}) return .95+.05*sin(T*t*.3+k*2.4);
  if(house<${upTo('swell')}){ float x=.5+.5*sin(a); return .02+1.13*x*x; } // the whole string swells and fades
  if(house<${upTo('twinkle')}){ float n=fract(sin(k*12.9898+p*78.233)*43758.5453); return 1.1-1.08*smoothstep(.35,.85,.5+.5*sin(T*(t*(n<.33?.2:n<.66?.35:.5)+n*9.))); } // bulbs dip out one by one
  if(house<${upTo('alternate')}){ float x=smoothstep(-.35,.35,sin(a)); return mix(.01,1.2,mod(slot,2.)<.5?x:1.-x); } // every other colour in turn
  if(house<${upTo('chase')}){ float x=.5+.5*sin(T*(k/16.-t*.5)); return .03+1.2*x*x*x; } // light runs along the string
  if(house<${upTo('blink')}) return mix(.01,1.15,smoothstep(-.2,.2,sin(a*2.))); // all on, all off
  if(house<${upTo('colour change')}){ c=season(t*.4+p*${ALONE}.); return 1.; } // the whole string goes from one colour to the next
  if(house<${upTo('rainbow')}){ c=season(t*.8-k/6.); return 1.05; } // the colours flow along it
  if(house<${upTo('fade to a new colour')}){ float x=t*.25+p*${ALONE}., q=sin(3.14159265*fract(x)); c=season(floor(x)); return 1.2*q*q; } // it fades out and comes back in the next colour
  if(house<${upTo('sparkle')}){ float x=t*2.5+fract(k*.618034), n=fract(sin(k*12.9898+floor(x)*4.1414+p*78.233)*43758.5453); if(n<.86) return .22; c=vec3(1.,.97,.9); return 1.7*(1.-.75*fract(x)); } // dim, with white sparks here and there
  float x=abs(fract(t*.125+p)*2.-1.)*1.2-.1; return smoothstep(-.03,.03,x-mod(k,24.)/24.)*1.08+.02; }`; // it fills up bulb by bulb and empties again
/** 1 for a visitor whose computer asks for less motion, until they choose for themselves */
const still = { value: typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0 };
export const bulbUniforms = { uHour: U.uHour, uTime: U.uTime, uStill: still, ...decorUniforms };
/** The light of a bulb at this moment from the number it carries (strings.ts), and in `a` 0 when it is off, 1 when on, 2 when on a tower. With only each `every`th bulb drawn, those still take all the colours in turn. Most go off toward midnight. */
export const BULB_GLSL = PLAY_GLSL + `vec4 whole(vec4 b){ return vec4(b.xyz*32767.,floor(b.w*32767.+.5)); } /* the numbers of strings.ts, which arrive as fractions: see tests/whole.test.ts */ uniform float uStill,uHour,uTime; uniform vec3 uBulb[${SETS * 4}];
  vec4 bulbLight(float n,float every){ bool one=n<0.; float w=one?n+32768.:n, h=floor(w/128.), k=w-h*128., lot=fract(h*.618034), turn=every>1.?floor(k/every):k+floor(k/8.), slot=mod(turn,4.), late=smoothstep(22.5,25.,uHour<12.?uHour+24.:uHour)*(1.-smoothstep(5.,6.,uHour<12.?uHour:0.)); bool tower=one&&mod(h,2.)>.5;
    int c=int(floor(lot*${SETS}.))*4+int(slot); vec3 col=vec3(0.); for(int j=0;j<${SETS * 4};j++) if(j==c) col=uBulb[j]; if(one) for(int j=0;j<${ALONE};j++) if(j==(tower?int(floor(lot*${ALONE}.)):int(mod(turn,${ALONE}.)))) col=uAlone[j]*1.25;
    float now=uStill>.5?1.:play(one?0.:fract(h*.7548777),k,slot,uTime,col); return vec4(col*now,(one?uHour>3.&&uHour<12.:fract(h*.37)<late*.7)?0.:tower?2.:1.); }`;
/** whether strings that play are to be seen playing */
export const plays = () => still.value < 0.5;
export const setPlays = (on: boolean) => { still.value = on ? 0 : 1; };
export const bulbMaterial = new THREE.ShaderMaterial({
  uniforms: { uLamps: U.uLamps, uPx: U.uPx, uLampR: U.uLampR, ...bulbUniforms }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: BULB_GLSL + `attribute vec4 bulb; uniform float uPx,uLamps,uLampR; varying vec3 vC;
    void main(){ vec4 n=whole(bulb), mv=viewMatrix*modelMatrix*vec4(n.xyz/16.,1.); float away=length(mv.xyz); mv.xyz*=1.-.6/max(1.,-mv.z); // a hand's breadth clear of the wall
      gl_Position=projectionMatrix*mv; float s=.75/(uPx*-mv.z); gl_PointSize=clamp(s,2.2,20.);
      vec4 b=bulbLight(n.w,1.); vC=b.rgb*uLamps*mix(1.1,1.5,clamp(s/2.2,0.,1.)); if(uLampR>0.) vC*=1.-smoothstep(uLampR*.22,uLampR*.7,away); /* none smaller than a pixel: without this they add up to a band of light far off */ if(b.a<.5) gl_Position=vec4(2.,2.,2.,1.); }`,
  fragmentShader: 'precision highp float; varying vec3 vC; void main(){ vec2 p=gl_PointCoord*2.-1.; float d=dot(p,p); if(d>1.) discard; float g=max(vC.r,max(vC.g,vC.b)); vec3 deep=vC*vC/max(g,.01); gl_FragColor=vec4(deep*exp(-d*2.6)*1.25+vC*exp(-d*14.)*.35,1.); }',
});
/** The strings of a tile as one draw, or null when it has none. */
export function bulbs(s: Strings, at: THREE.Vector3, radius: number): THREE.Points | null {
  if (!s.upto[3]) return null; const g = new THREE.BufferGeometry(), b = new THREE.BufferAttribute(s.at, 4, true); g.setAttribute('bulb', b); g.setAttribute('position', b); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 20, 0), radius); g.setDrawRange(0, s.upto[3]);
  const o = new THREE.Points(g, bulbMaterial); o.position.copy(at); o.renderOrder = 10; o.visible = false; o.matrixAutoUpdate = false; o.updateMatrix(); o.frustumCulled = true; o.userData.upto = s.upto; return o;
}
