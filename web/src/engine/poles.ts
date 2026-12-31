import * as THREE from 'three';
import { GROWN } from './part.ts';
import { COMMON_FRAG, COMMON_VERT, U } from './env.ts';
import { LAMP_GLSL } from './lamps.ts';

/**
 * What the street lamps stand on, seen from near: a plain tapering post as tall as its kind of lamp, with a flat head. The tiles do not say which way
 * an arm points, so none is drawn. Painted metal, dull by day; at night only the head shines: a globe all round, a capped one underneath.
 */
const SHAPE = (() => {
  const shaft = new THREE.CylinderGeometry(0.6, 1, 1, 6, 1, true).toNonIndexed(), head = new THREE.CylinderGeometry(1, 1, 1, 6, 1, false).toNonIndexed(); shaft.translate(0, 0.5, 0);
  const a = shaft.getAttribute('position').array, b = head.getAttribute('position').array, p = new Float32Array(a.length + b.length), part = new Float32Array(p.length / 3); p.set(a); p.set(b, a.length); part.fill(1, a.length / 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('part', new THREE.BufferAttribute(part, 1)); return g;
})();
export const poleMaterial = new THREE.ShaderMaterial({
  uniforms: { ...U },
  vertexShader: COMMON_VERT + GROWN + LAMP_GLSL + `attribute float part,lamp; attribute vec3 at; varying vec3 vW,vR; varying vec4 vL;
    void main(){ vL=vec4(LAMP[int(lamp*255.+.5)].rgb,part*(LAMP_OPEN[int(lamp*255.+.5)]>.5?1.:-1.)); float H=LAMP_H[int(lamp*255.+.5)].x, w=.06+H*.011; vec3 p=part<.5?vec3(position.x*w,position.y*H,position.z*w):vec3(position.x*(.22+H*.012),H+position.y*.14,position.z*(.22+H*.012)); vec4 o=modelMatrix*vec4(at,1.); vR=p*grown(o.xyz,uSmallR.y); o.xyz+=vR; vW=o.xyz; gl_Position=projectionMatrix*viewMatrix*o; }`,
  fragmentShader: COMMON_FRAG + `varying vec3 vW,vR; varying vec4 vL; void main(){ REFLCLIP vec3 N=normalize(cross(dFdx(vR),dFdy(vR))); /* from the place in the post: that on the map is too coarse a number near the eye */ gl_FragColor=vec4(fog(lit(vec3(.30,.31,.31),N,vW,1.)+vL.rgb*(vL.a>0.?vL.a:-vL.a*smoothstep(-.3,-.8,N.y))*uLamps*1.2,vW,cameraPosition),1.); }`,
});
/** The posts of a tile's lamps, from the same numbers as their lights. */
export function poleMesh(lights: THREE.Points): THREE.Mesh {
  const p = lights.geometry.getAttribute('position') as THREE.BufferAttribute, k = lights.geometry.getAttribute('lamp') as THREE.BufferAttribute, g = new THREE.InstancedBufferGeometry();
  for (const n of ['position', 'part']) g.setAttribute(n, SHAPE.getAttribute(n)); g.setAttribute('at', new THREE.InstancedBufferAttribute(p.array, 4, true)); g.setAttribute('lamp', new THREE.InstancedBufferAttribute(k.array, 1, true)); g.instanceCount = k.count; g.boundingSphere = lights.geometry.boundingSphere;
  const o = new THREE.Mesh(g, poleMaterial); o.position.copy(lights.position); o.scale.copy(lights.scale); o.renderOrder = 8; o.visible = false; o.matrixAutoUpdate = false; o.updateMatrix(); o.updateMatrixWorld(true); o.userData.pole = true; return o;
}
