import * as THREE from 'three';
import { GROWN } from './part.ts';
import { COMMON_FRAG, COMMON_VERT, U } from './env.ts';

/** The plants of front gardens (gardens.ts): one small shape for all, drawn out and coloured by kind and season. Evergreens stay green; the others bloom, turn and stand bare. */
let FINE = 0, PLAIN = 0;
const SHAPE = (() => { const fine = new THREE.IcosahedronGeometry(1, 1), plain = new THREE.IcosahedronGeometry(1.06, 0), g = new THREE.BufferGeometry(), p = (q: THREE.BufferGeometry) => q.getAttribute('position').array; FINE = fine.getAttribute('position').count; PLAIN = plain.getAttribute('position').count; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([...p(fine), ...p(plain)]), 3)); g.translate(0, 0.72, 0); return g; })();
/** Draws a mesh of plants with the full shape, or from further away with a quarter of the triangles. */
export function plainer(o: THREE.Mesh, far: boolean): void { if (o.userData.plants) o.geometry.setDrawRange(far ? FINE : 0, far ? PLAIN : FINE); }
export const shrubMaterial = new THREE.ShaderMaterial({
  uniforms: { ...U },
  vertexShader: COMMON_VERT + GROWN + `uniform float uLeaf; attribute vec4 at; attribute vec2 kind; varying vec3 vW; varying vec3 vN; varying vec3 vK;
    void main(){ float k=kind.x, own=kind.y, r=at.w; vec3 p=position, n=vec3(p.x,p.y-.72,p.z); float b=.86+.28*fract(sin(dot(floor(p*7.+.5),vec3(12.9,78.2,37.7))+own*50.)*43758.5); p.xz*=b;
      vec3 s=vec3(r,r,r); if(k>.5&&k<1.5){ s=vec3(r,r*2.4,r); p.xz*=mix(1.12,.45,clamp(p.y/1.7,0.,1.)); } else if(k>2.5&&k<3.5){ s=vec3(r,r*1.9,r); p.xz*=mix(.55,1.15,clamp(p.y/1.5,0.,1.)); } else if(k>3.5) s=vec3(r,r*.9*mix(.25,1.,uLeaf),r);
      if(k>1.5&&k<2.5) s*=mix(.86,1.,uLeaf); vK=vec3(k,own,p.y/1.72); vN=normalize(n/s); s*=grown((modelMatrix*vec4(at.xyz,1.)).xyz,uSmallR.x); vec4 o=modelMatrix*vec4(at.xyz+p*s,1.); vW=o.xyz; gl_Position=projectionMatrix*viewMatrix*o; }`,
  fragmentShader: COMMON_FRAG + `varying vec3 vW; varying vec3 vN; varying vec3 vK;
    void main(){ REFLCLIP float k=vK.x, own=vK.y, n=h21(floor(vW.xz*13.)+floor(vW.y*13.)*7.), n2=h21(floor(vW.xz*31.+3.)+floor(vW.y*31.)*5.), m=noise(vW.xz*.9+vW.y*.7); vec3 c=mix(vec3(.10,.17,.07),vec3(.17,.25,.10),own);
      if(k>1.5&&k<2.5){ vec3 leaf=mix(vec3(.22,.31,.11),mix(vec3(.45,.20,.10),vec3(.48,.36,.12),own),uAutumn); c=mix(vec3(.27,.22,.17),leaf,uLeaf); c=mix(c,own<.5?vec3(.82,.80,.76):vec3(.70,.38,.48),step(.62,n)*uSpring*uLeaf*.8); }
      else if(k>2.5&&k<3.5){ c=mix(vec3(.55,.46,.30),vec3(.30,.37,.16),uLeaf*(1.-uAutumn)); c*=.85+.3*step(.5,fract(atan(vN.x,vN.z)*5.)); }
      else if(k>3.5){ vec3 f=own<.3?vec3(.70,.16,.14):own<.55?vec3(.80,.62,.16):own<.8?vec3(.52,.32,.62):vec3(.84,.82,.78); c=mix(vec3(.24,.19,.13),mix(vec3(.20,.29,.11),f,step(.5,n)),uLeaf); }
      c*=(.5+.6*n)*(.7+.6*n2)*(.8+.4*m); vec3 N=normalize(normalize(vN)+(vec3(n,n2,h21(vec2(n,n2)*91.))-.5)*1.1); c=mix(c,vec3(.86,.88,.92),uSnow*smoothstep(.15,.7,vN.y)); gl_FragColor=vec4(fog(lit(c,N,vW,mix(.55,1.,clamp(vK.z*1.5,0.,1.))),vW,cameraPosition),1.); }`,
});
/** The plants of a tile, rows as gardens() gives them; `high` is the ground at a place in the tile. */
export function shrubMesh(rows: Float32Array, high: (x: number, z: number) => number): THREE.Mesh | null {
  const n = rows.length / 5; if (!n) return null; const at = new Float32Array(n * 4), kind = new Float32Array(n * 2); for (let k = 0; k < n; k++) { const q = k * 5, x = rows[q], z = rows[q + 1]; at[k * 4] = x; at[k * 4 + 1] = high(x, z) - 0.05; at[k * 4 + 2] = z; at[k * 4 + 3] = rows[q + 2]; kind[k * 2] = rows[q + 3]; kind[k * 2 + 1] = rows[q + 4]; }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', SHAPE.getAttribute('position').clone()); g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4)); g.setAttribute('kind', new THREE.InstancedBufferAttribute(kind, 2)); g.instanceCount = n; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, high(0, 0), 0), 760);
  const o = new THREE.Mesh(g, shrubMaterial); o.userData.shrub = o.userData.plants = true; plainer(o, true); return o;
}

/** Front doors with their frame and step: three boxes, `part` 0 the leaf, 1 the frame, 2 the step. Painted, without a light. */
const DOOR = (() => {
  const p: number[] = [], n: number[] = [], part: number[] = []; ([[0.96, 2.05, 0.1, 0.15], [1.25, 2.22, 0.07, 0.15], [1.7, 0.16, 1.1, 0]] as const).forEach(([w, h, d, y], k) => { const b = new THREE.BoxGeometry(w, h, d).toNonIndexed(); b.translate(0, y + h / 2, d / 2 - 0.02); p.push(...b.getAttribute('position').array); n.push(...b.getAttribute('normal').array); for (let v = 0; v < 36; v++) part.push(k); });
  return { p: new Float32Array(p), n: new Float32Array(n), part: new Float32Array(part) };
})();
export const doorMaterial = new THREE.ShaderMaterial({
  uniforms: { ...U },
  vertexShader: COMMON_VERT + GROWN + `attribute vec3 way; attribute float part,own,foot; attribute vec4 at; varying vec3 vW; varying vec3 vN; varying vec4 vP;
    void main(){ vec2 f=at.xy, s=vec2(f.y,-f.x); vP=vec4(part,own,position.x,position.y); vN=vec3(s.x*way.x+f.x*way.z,way.y,s.y*way.x+f.y*way.z); vec4 o=modelMatrix*vec4(at.z+s.x*position.x+f.x*position.z,0.,at.w+s.y*position.x+f.y*position.z,1.); float k=grown(vec3(o.x,foot,o.z),uSmallR.x); o.y=position.y*k+foot; if(k<.01) o.y=foot-9.; vW=o.xyz; gl_Position=projectionMatrix*viewMatrix*o; }`,
  fragmentShader: COMMON_FRAG + `varying vec3 vW; varying vec3 vN; varying vec4 vP;
    void main(){ REFLCLIP float o=vP.y; vec3 c=vP.x>1.5?vec3(.50,.48,.45):vP.x>.5?vec3(.74,.73,.70):o<.3?vec3(.60,.59,.56):o<.5?vec3(.30,.07,.06):o<.65?vec3(.06,.10,.17):o<.8?vec3(.07,.07,.08):vec3(.24,.14,.08);
      if(vP.x<.5){ vec2 q=vec2(abs(vP.z)-.23,fract((vP.w-.2)/.98)-.5); c*=1.-.22*step(abs(q.x),.17)*step(abs(q.y),.38); } gl_FragColor=vec4(fog(lit(c,normalize(vN),vW,.9),vW,cameraPosition),1.); }`,
});
export function doorMesh(rows: Float32Array, high: (x: number, z: number) => number): THREE.Mesh | null {
  const n = rows.length / 5; if (!n) return null; const at = new Float32Array(n * 4), own = new Float32Array(n), foot = new Float32Array(n); for (let k = 0; k < n; k++) { const q = k * 5, x = rows[q], z = rows[q + 1], a = rows[q + 2], b = rows[q + 3]; at[k * 4] = a; at[k * 4 + 1] = b; at[k * 4 + 2] = x; at[k * 4 + 3] = z; own[k] = rows[q + 4]; foot[k] = high(x + a * 0.5, z + b * 0.5); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(DOOR.p, 3)); g.setAttribute('way', new THREE.BufferAttribute(DOOR.n, 3)); g.setAttribute('part', new THREE.BufferAttribute(DOOR.part, 1)); g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4)); g.setAttribute('own', new THREE.InstancedBufferAttribute(own, 1)); g.setAttribute('foot', new THREE.InstancedBufferAttribute(foot, 1)); g.instanceCount = n; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, high(0, 0), 0), 760);
  const o = new THREE.Mesh(g, doorMaterial); o.userData.shrub = true; return o;
}
