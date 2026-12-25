import * as THREE from 'three';
import { U } from './env.ts';
import { HOME_GLSL, LAMP_GLSL, lampKind, LAMPS } from './lamps.ts';

/**
 * Light on the ground at night: a soft pool around every street lamp, as wide and of the colour of its kind, and a dimmer one around houses with a light on outside, drawn as flat
 * discs just above the terrain with additive blending. They test depth but do not write it, so buildings in front hide them and
 * the depth the ambient-occlusion pass reads is untouched; they are never shadow casters or reflected. One instanced draw per tile.
 * Strength follows the lamps (uLamps, which rises through dusk) and the visitor's setting (uGlow, 0 off, 1 on).
 */
const QUAD = (() => { const g = new THREE.PlaneGeometry(2, 2); g.rotateX(-Math.PI / 2); return g; })();

export const glowMaterial = new THREE.ShaderMaterial({
  uniforms: { uLamps: U.uLamps, uGlow: U.uGlow, uLightBox: U.uLightBox, uHour: U.uHour },
  transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  vertexShader: LAMP_GLSL + HOME_GLSL + `uniform float uHour; attribute vec4 iGlow; attribute float iKind; varying vec2 vP; varying float vK; varying vec4 vC; varying vec2 vG;
    void main(){ vP=position.xz; vK=iKind; vC=iKind<.5?vec4(1.,.74,.46,1.)*homeLight(-iKind,uHour):LAMP[int(iKind-.5)]; if(iKind>.5) { float reach=LAMP_H[int(iKind-.5)].y; vC.a*=min(1.,14./reach)*(reach>25.?.4:1.); } /* the same light spread wider is weaker, and a very wide pool is several laid over one another */ vec3 w=vec3(iGlow.x,iGlow.y+.6,iGlow.z)+vec3(position.x,0.,position.z)*iGlow.w; vG=(modelMatrix*vec4(w,1.)).xz; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(w,1.); }`,
  fragmentShader: `precision highp float; uniform float uLamps,uGlow; varying vec2 vP; varying float vK; varying vec4 vC; varying vec2 vG; uniform vec4 uLightBox;
    void main(){ float d=dot(vP,vP); if(d>1.) discard; float there=1.; if(uLightBox.w>.5){ vec2 uv=(vG-uLightBox.xy)/uLightBox.z; there=1.-smoothstep(0.,.08,min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y))); if(there<=0.) discard; } /* the light map has it */
      vec3 c=vC.rgb*(vK<.5?vec3(1.):vec3(1.,.94,.85)); float k=vK<.5?.13:.34*vC.a; float f=(exp(-d*2.2)-exp(-2.2))*(vK<.5?1.1:1.);
      gl_FragColor=vec4(c*f*k*uLamps*uGlow*there,1.); }`,
});

/** One instanced mesh of glow discs: rows of [x, y, z, radius] in the tile's own frame, and a kind per disc (1 + the kind of lamp, or for an outside light of a house 0 less the house's number, 0 to 1; see porches.ts). */
export function glowMesh(rows: Float32Array, kinds: Float32Array, at: THREE.Vector3, radius: number): THREE.Mesh | null {
  const n = kinds.length; if (!n) return null;
  const g = new THREE.InstancedBufferGeometry(); g.index = QUAD.index; g.setAttribute('position', QUAD.getAttribute('position'));
  g.setAttribute('iGlow', new THREE.InstancedBufferAttribute(rows, 4)); g.setAttribute('iKind', new THREE.InstancedBufferAttribute(kinds, 1)); g.instanceCount = n;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 20, 0), radius);
  const o = new THREE.Mesh(g, glowMaterial); o.position.copy(at); o.renderOrder = 9; o.visible = false; o.matrixAutoUpdate = false; o.updateMatrix(); o.frustumCulled = true;
  o.userData.glow = true; return o;
}

const WIDE = 25, RING = 7;
/** Street lamps: the tile's lamp points (normalized x, y, z, scaled by `scale`), each a pool as wide as its kind lights. A very wide one is made
 * of smaller ones that each lie on the ground where they are (`ground`, in the tile's frame), as a single disc would sink into a hillside. */
export function lampGlow(l: ArrayLike<number>, scale: number, norm: number, ground?: (x: number, z: number) => number): { rows: Float32Array; kinds: Float32Array } {
  const rows: number[] = [], kinds: number[] = [];
  for (let i = 0; i + 3 < l.length; i += 4) {
    const x = (l[i] / norm) * scale, y = (l[i + 1] / norm) * scale, z = (l[i + 2] / norm) * scale, k = lampKind(l[i + 3]), r = LAMPS[k].reach;
    if (r <= WIDE || !ground) { rows.push(x, y, z, r); kinds.push(1 + k); continue; }
    for (let j = 0; j <= RING; j++) { const a = (j / RING) * 2 * Math.PI, d = j ? r * 0.4 : 0, u = x + Math.cos(a) * d, v = z + Math.sin(a) * d; rows.push(u, ground(u, v), v, r * 0.6); kinds.push(1 + k + (j ? 0.25 : 0.125)); /* the light map draws the middle one alone, at its full width */ }
  }
  return { rows: new Float32Array(rows), kinds: new Float32Array(kinds) };
}
