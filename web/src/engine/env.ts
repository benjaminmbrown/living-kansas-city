import * as THREE from 'three';

/** Uniforms shared by reference across every material in the city. */
const v3 = (x = 0, y = 0, z = 0) => ({ value: new THREE.Vector3(x, y, z) });
const f = (v = 0) => ({ value: v });
export const U = {
  uSunDir: v3(0.4, 0.7, 0.3), uSunCol: v3(2.6, 2.4, 2.1), uSkyCol: v3(0.5, 0.6, 0.75), uGndCol: v3(0.3, 0.28, 0.25),
  uHorizon: v3(0.8, 0.85, 0.9), uZenith: v3(0.3, 0.5, 0.8), uFogCol: v3(0.8, 0.85, 0.9), uFogDen: f(0.00002), uHaze: f(0), /** where the sun is seen, low as it may be; uSunDir stays a little above the horizon for the shadows */ uSunSee: v3(0, 1, 0), /** how much of a sunrise or sunset there is */ uDusk: f(0), uFocusDist: f(5000),
  /** the sky as it is looked at, over the one that is mirrored */ uSkySee: v3(1, 1, 1),
  /** what sunlit green is multiplied by, and how much of that: see daylight in sky.ts */ uGreen: { value: new THREE.Vector4(1, 1, 1, 0) },
  uYear: f(9999), uNight: f(0), uLamps: f(0), /** light on the ground at night, the visitor's setting */ uGlow: f(0), /** the light of the lamps around the view, from above (lightmap.ts), and where it lies: x, z, size, 1 when it is there */ uLightMap: { value: null as THREE.Texture | null }, uLightBox: { value: new THREE.Vector4(0, 0, 1, 0) }, /** 1 where the tiles know each lamp's kind (lamps.ts): the lamps' own pools then light a road seen close, and not a pattern painted along it */ uLampKinds: f(0), uTime: f(0), uHour: f(12), uWet: f(0), uSnow: f(0), uLeaf: f(1), uAutumn: f(0), uSpring: f(0), uGrass: f(1), /** the day of the year the fields are at (sky.ts), 0 to draw them as grass */ uFarmDay: f(0),
  uShadowMap: { value: null as THREE.Texture | null }, uShadowMat: { value: new THREE.Matrix4() }, uShadowOn: f(1), uShadowTexel: f(1 / 4096), uShadowWorld: f(1), /** how much nearer to the light something has to be to shade the ground, in depths of the shadow map */ uShadowFine: f(0.0006),
  uNoise: { value: null as THREE.Texture | null }, uHeight: { value: null as THREE.Texture | null }, uHeightBox: { value: new THREE.Vector4(0, 0, 1, 1) },
  uCloudOff: { value: new THREE.Vector2() }, uSat: f(0), uSatMap: { value: null as THREE.Texture | null }, /** how much of the ground is under trees, see canopy.ts */ uCanopy: { value: null as THREE.Texture | null }, uCanopyBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uCanopyOn: f(0), /** quarries from the air, see canopy.ts; w is 0 until they are there */ uPits: { value: null as THREE.Texture | null }, uPitsAt: { value: null as THREE.Texture | null }, uPitsBox: { value: new THREE.Vector4(0, 0, 1, 0) }, uPitsCut: { value: new THREE.Vector2(1, 0) }, /** metres from the eye at which the last single trees are gone, see TREE_KEEP; 0 where none are shown */ /** metres from the eye at which the last plants of gardens, lamp posts and rows of crops are gone */ uSmallR: { value: new THREE.Vector3(1e6, 1e6, 1e6) }, uTreeR: f(0), /** the light of the street lamps from afar, and its box; see canopy.ts */ uCityGlow: { value: null as THREE.Texture | null }, uGlowBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uGlowOn: f(0), /** metres from the eye at which single lamps have given way to it; 0 for never */ uLampR: f(0), uSatBox: { value: new THREE.Vector4(0, 0, 1, 1) }, /** the radar drape is showing: storms let it through */ uDrape: f(0), /** a map of kinds over the ground, see live/areas.ts: how strongly it shows, its grid, where it lies and its colours */ uArea: f(0), uAreaMap: { value: null as THREE.Texture | null }, uAreaBox: { value: new THREE.Vector4(0, 0, 1, 0) }, uAreaPal: { value: new Float32Array(24 * 3) }, uCloud: f(0.2), uWind: { value: new THREE.Vector2(1, 0) }, uTide: f(0), /** how hard the wind blows just now, 0 still to 1 a gale */ uBlow: f(0.1), uWave: f(0.4),
  uRefl: f(0), uReflOn: f(0), uReflTex: { value: null as THREE.Texture | null }, uRes: { value: new THREE.Vector2(1, 1) }, uTraffic: f(0.5), uTrafficOn: f(1), /** 1 when most drive towards the middle of the city, -1 when away from it */ uLean: f(0), /** x and z of the middle and the radius in which the traffic is drawn as models (live/cars.ts), not painted on the road */ uCars: { value: new THREE.Vector3() }, /** metres driven so far on side streets, avenues and highways */ uDrive: v3(0, 0, 0), uXray: f(0), uPx: f(0.001), uMoonDir: v3(-0.4, 0.5, 0.2), uMoon: f(0), /** the way from the Moon to the Sun, its radius in the sky, how well it shows, and how far its shadows are in */ uMoonSun: v3(0, 1, 0), uMoonRad: f(0.0045), uMoonUp: f(0), uMoonSh: f(0), /** the way to whichever of the two casts the shadows, and 1 if that is the Moon */ uShadowDir: v3(0.4, 0.7, 0.3), uShadowMoon: f(0), uFlash: f(0), uPlain: f(0),
};

export const COMMON_FRAG = /* glsl */ `
precision highp float; precision highp sampler2D; precision highp sampler2DShadow;
uniform vec3 uSunDir,uSunCol,uSkyCol,uGndCol,uHorizon,uZenith,uFogCol,uMoonDir,uShadowDir;
uniform vec4 uGreen; uniform vec3 uDrive,uCars; uniform float uFogDen,uHaze,uFocusDist,uNight,uLamps,uTime,uHour,uWet,uSnow,uLeaf,uAutumn,uSpring,uGrass,uShadowOn,uShadowTexel,uShadowWorld,uCloud,uXray,uPx,uMoon,uFlash,uPlain,uTraffic,uTrafficOn,uLean,uTide,uWave,uRefl,uReflOn,uMoonSh,uShadowMoon,uShadowFine;
uniform float uSat,uDrape,uDusk; uniform sampler2D uSatMap; uniform vec4 uSatBox; uniform vec2 uCloudOff,uWind; uniform vec4 uHeightBox;
uniform sampler2DShadow uShadowMap; uniform sampler2D uNoise,uHeight; uniform mat4 uShadowMat;
// the mirrored pass for water reflections keeps only what stands above the water
#define REFLCLIP if(uRefl>.5&&vW.y<uTide+.05) discard;
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 h33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float noise(vec2 p){return texture(uNoise,p).r;}
float shadowAt(vec3 wp, vec3 N){
  if(uShadowOn<.5) return 1.;
  float ndl=clamp(dot(N,uShadowDir),0.,1.);
  vec3 p=wp+N*uShadowWorld*(1.4-ndl)*1.6;
  vec4 c=uShadowMat*vec4(p,1.); vec3 s=c.xyz/c.w*.5+.5;
  if(s.z>1.||s.x<0.||s.x>1.||s.y<0.||s.y>1.) return 1.;
  float e=min(min(s.x,1.-s.x),min(s.y,1.-s.y)); float fade=smoothstep(0.,.06,e);

#ifdef FINE_SHADE
  s.z-=uShadowFine;
#else
  s.z-=.0006;
#endif
  float a=h21(gl_FragCoord.xy)*6.283; mat2 R=mat2(cos(a),sin(a),-sin(a),cos(a)); float r=0.;
  for(int i=0;i<7;i++){float t=(float(i)+.5)/7.;vec2 o=R*(vec2(cos(float(i)*2.4),sin(float(i)*2.4))*sqrt(t)*2.1);r+=texture(uShadowMap,vec3(s.xy+o*uShadowTexel,s.z));}
  return mix(1.,r/7.,fade);
}
float cloudAt(vec2 xz){
  vec2 p=xz*.000055+uCloudOff; float n=noise(p)*.62+noise(p*2.7+.3)*.26+noise(p*7.1+.7)*.12;
  float c=smoothstep(.74-uCloud*.5,.98-uCloud*.42,n+.06);
  if(uSat>0.){ vec2 uv=(xz-uSatBox.xy)/uSatBox.zw; float e=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y)); c=mix(c,textureLod(uSatMap,uv,0.).r*mix(.7,1.,smoothstep(.3,.68,n)),uSat*smoothstep(0.,.12,e)); } /* a satellite picture says where, the noise keeps it looking like cloud; drawn cloud again toward its edge */
  return c;
}
// x: how deep the cloud is, from the satellite and the radar; y: how far to believe it (0 toward the picture's edge, and without one)
vec2 stormAt(vec2 xz){ if(uSat<=0.) return vec2(0.); vec2 uv=(xz-uSatBox.xy)/uSatBox.zw; float e=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y)); return vec2(textureLod(uSatMap,uv,0.).g,uSat*smoothstep(0.,.12,e)); }
float cloudShadow(vec3 wp){ return 1.-.5*cloudAt(wp.xz-uSunDir.xz/max(uSunDir.y,.25)*1400.)*smoothstep(0.,.15,uCloud)*(1.-smoothstep(.8,1.,uCloud)); }
vec3 sky(vec3 d){ float h=max(d.y,0.); vec3 c=mix(uHorizon,uZenith,1.-exp(-h*3.6)); float s=max(dot(d,uSunDir),0.); c+=uSunCol*(pow(s,350.)*1.2+pow(s,9.)*.055)*(1.-uCloud*.85); return c; }
uniform sampler2D uLightMap; uniform vec4 uLightBox; float gGround=0.; /* 1 while drawing the ground, whose roads may stand on bridges */
// how far the picture of lamp light counts here: whole inside, none beyond its edge
float lightIn(vec2 xz){ if(uLightBox.w<.5) return 0.; vec2 uv=(xz-uLightBox.xy)/uLightBox.z; float e=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y)); return smoothstep(0.,.08,e); }
vec3 lampLight(vec3 wp, vec3 N){
  float k=lightIn(wp.xz)*uLamps; if(k<=0.) return vec3(0.); float up=clamp(N.y,0.,1.), h=0.;
  if(gGround<.5) h=max(0.,wp.y-texture(uHeight,(wp.xz-uHeightBox.xy)/uHeightBox.zw).r);
  // a wall is lit by what falls in front of it, less the higher it is; a roof stands above the lamps
  vec3 c=textureLod(uLightMap,(wp.xz+N.xz*3.-uLightBox.xy)/uLightBox.z,0.).rgb;
  return c*k*mix(1.,mix(.6,.12,smoothstep(.5,.9,up)*smoothstep(2.,4.,h))*(1.-smoothstep(3.,13.,h)),1.-gGround);
}
// grass and leaves give back far less light than concrete does, and of a cooler green than a palette has it; what is dry or bare is left alone
// stone, concrete, roofs and bare soil are darker in the sun than a palette has them too, though what is white stays white
vec3 leafy(vec3 a){ float g=max(a.g,.001); vec3 dry=vec3(mix(.64,.9,smoothstep(.45,.85,g))); return a*mix(vec3(1.),mix(dry,uGreen.rgb,smoothstep(.02,.24,(a.g-a.r)/g)*smoothstep(.05,.30,(a.g-a.b)/g)),uGreen.w); }
vec3 gDay=vec3(0.),gLamp=vec3(0.); /* the light that lit() found last */
// another colour in that same light: to ask lit() again costs the shadows again, and a card may do that for every pixel, even those that skip it
vec3 relit(vec3 alb){ return alb*gDay+mix(vec3(dot(alb,vec3(.33))),alb,.55)*gLamp; } /* by lamplight the eye sees less colour */
vec3 lit(vec3 alb, vec3 N, vec3 wp, float ao){ alb=leafy(alb);
  float ndl=max(dot(N,uSunDir),0.), ml=uMoon*max(dot(N,uMoonDir),0.); bool moonlit=uShadowMoon>.5; /* the shadows are the sun's or the moon's, never both, so they are looked up in one place: a card may do every place for every pixel */
  float seen=(moonlit?ml>.002:ndl>0.)?shadowAt(wp,N):1., sh=moonlit||ndl<=0.?0.:seen*cloudShadow(wp);
  vec3 amb=mix(uGndCol,uSkyCol,N.y*.5+.5);
  if(moonlit) ml*=mix(1.,seen,uMoonSh);
  vec3 moon=vec3(.10,.14,.24)*ml;
  gDay=uSunCol*ndl*sh+(amb+moon)*ao+uFlash*vec3(1.6,1.7,2.1); gLamp=lampLight(wp,N)*ao; return relit(alb);
}
vec3 fog(vec3 c, vec3 wp, vec3 cam){
  float d=distance(wp,cam), k=1./(1.+uFocusDist/7000.); float x=max(0.,d-uFocusDist*.8);
  float f=1.-exp(-x*uFogDen*(.25+.75*k)); f=max(f,uHaze*(1.-exp(-d/uFocusDist*1.1))*(.35+.65*k)); f*=mix(1.,exp(-max(wp.y,0.)*.0016),.6);
  vec4 b=uHeightBox; float s=clamp(max(d,uFocusDist)/9000.,.03,1.); /* the haze over the edge of the map: kilometres wide from high up, a strip from close by */ float e=min(wp.x-b.x-700.*s,min(wp.z-b.y-1200.*s,b.y+b.w-1700.*s-wp.z)); e-=(noise(wp.xz*.00017)-.5)*2600.*s; f=max(f,1.-smoothstep(-200.*s,3000.*s,e)); float east=b.x+b.z-wp.x; f=max(f,1.-smoothstep(-30000.,3000.,east));
  return mix(c,uFogCol,clamp(f,0.,1.));
}
vec3 terrainN(vec2 xz,float k){
  vec2 uv=(xz-uHeightBox.xy)/uHeightBox.zw, e=1./vec2(textureSize(uHeight,0));
  float l=texture(uHeight,uv-vec2(e.x,0.)).r,r=texture(uHeight,uv+vec2(e.x,0.)).r,d=texture(uHeight,uv-vec2(0.,e.y)).r,t=texture(uHeight,uv+vec2(0.,e.y)).r;
  return normalize(vec3((l-r)*k,2.*uHeightBox.z*e.x,(d-t)*k)); /* over two steps of whichever grid is in */
}
`;
export const COMMON_VERT = /* glsl */ `precision highp float; uniform float uTime,uTide;`;

/** A table for a shader, as plain numbers one after the other. three.js packs a list of vectors into numbers again every time it is sent, which is for every square of the map that is drawn. */
export const table = (l: { toArray(): number[] }[]) => Float32Array.from(l.flatMap((v) => v.toArray()));

/** Tileable value-noise texture: cheap clouds, water and surface variation. */
export function makeNoise(n = 256): THREE.DataTexture {
  const d = new Uint8Array(n * n), oct = [8, 16, 32, 64], acc = new Float32Array(n * n);
  let seed = 1337; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  oct.forEach((k, o) => {
    const g = Float32Array.from({ length: k * k }, rnd), amp = 0.5 ** o;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const fx = (x / n) * k, fy = (y / n) * k, ix = Math.floor(fx), iy = Math.floor(fy);
      let u = fx - ix, v = fy - iy; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
      const G = (a: number, b: number) => g[((b % k) * k) + (a % k)];
      acc[y * n + x] += amp * ((G(ix, iy) * (1 - u) + G(ix + 1, iy) * u) * (1 - v) + (G(ix, iy + 1) * (1 - u) + G(ix + 1, iy + 1) * u) * v);
    }
  });
  let lo = Infinity, hi = -Infinity; for (const a of acc) { lo = Math.min(lo, a); hi = Math.max(hi, a); }
  for (let i = 0; i < acc.length; i++) d[i] = ((acc[i] - lo) / (hi - lo)) * 255;
  const t = new THREE.DataTexture(d, n, n, THREE.RedFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  // The ground reads this dozens of times for every pixel. To blend two of its sizes, or to read it finer at a slant (which blends them too), took two fifths of the graphics card's time for the opening view (a tenth on a flight through the city), and the pictures show no difference
  t.minFilter = THREE.LinearMipmapNearestFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 1; t.needsUpdate = true;
  return t;
}
