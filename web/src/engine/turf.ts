import * as THREE from 'three';
import { COMMON_FRAG, COMMON_VERT, U } from './env.ts';

/**
 * Mown grass and paths laid over the ground: greens, tees, fairways and cart paths, each vertex in its own colour (`col`), under the same sun,
 * shadows and haze as the ground. `off` pushes a ribbon's vertex sideways by a width in metres; it is zero for areas. No depth is written, and
 * it is drawn after the ground and before bridges, as creeks are.
 */
export function turfMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...U }, side: THREE.DoubleSide, depthWrite: false, transparent: true,
    vertexShader: COMMON_VERT + 'attribute vec4 col; attribute vec3 off; varying vec3 vW; varying vec4 vC; void main(){ vC=col; vec4 p=modelMatrix*vec4(position,1.); p.xz+=off.xy*off.z*.5; vW=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; gl_Position.z-=.0014*gl_Position.w; }',
    fragmentShader: COMMON_FRAG + `
varying vec3 vW; varying vec4 vC;
void main(){
  vec3 g=vC.rgb*(.9+.2*noise(vW.xz*.05)); float sh=shadowAt(vW,vec3(0.,1.,0.))*cloudShadow(vW);
  vec3 c=g*(uSunCol*(.12+.5*max(uSunDir.y,0.))*(.3+.7*sh)+uSkyCol*.75);
  if(uXray>.01) c=mix(c,c*.3+vec3(.008,.016,.026),uXray);
  gl_FragColor=vec4(fog(c,vW,cameraPosition),vC.a);
}`,
  });
}
