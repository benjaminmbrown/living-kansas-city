import * as THREE from 'three';
import { COMMON_FRAG, COMMON_VERT, U } from './env.ts';

/**
 * Mown grass and paths laid over the ground: greens, tees, fairways and cart paths, each vertex in its own colour (`col`), under the same sun,
 * shadows and haze as the ground. `off` pushes a ribbon's vertex sideways by a width in metres; it is zero for areas. `mown` is how it is
 * cut: 0 not at all, 1 a fairway, 2 a green, 3 a tee, and half more for the collar around a green. Greens stay green all winter. `lift` is how many metres a vertex is above the ground: seen from near it comes down to it. No depth is written, and
 * it is drawn after the ground and before bridges, as creeks are.
 */
export function turfMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...U }, side: THREE.DoubleSide, depthWrite: false, transparent: true,
    vertexShader: COMMON_VERT + 'attribute vec4 col; attribute vec3 off; attribute float mown,lift; varying vec3 vW; varying vec4 vC; varying float vM; void main(){ vC=col; vM=mown; vec4 p=modelMatrix*vec4(position,1.); p.xz+=off.xy*off.z*.5; float far=smoothstep(70.,900.,distance(p.xyz,cameraPosition)); p.y-=(lift-.06)*(1.-far); vW=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; gl_Position.z-=.0014*far*gl_Position.w; }',
    fragmentShader: COMMON_FRAG + `
varying vec3 vW; varying vec4 vC; varying float vM;
void main(){
  vec3 g=vC.rgb*(.9+.2*noise(vW.xz*.05)); float px=max(length(dFdx(vW)),length(dFdy(vW)));
  if(vM>.5){ // passes of the mower, there and back, two ways across a fairway; what is not a green goes the colour of straw in the cold
    float wide=vM<1.5?5.5:vM<2.4?1.1:1.8, near=1.-smoothstep(wide*.12,wide*.45,px); vec2 q=vec2(vW.x*.82+vW.z*.57,vW.z*.82-vW.x*.57)/wide; float a=step(.5,fract(q.x*.5))-.5, b=step(.5,fract(q.y*.5))-.5;
    g*=1.+near*(vM<1.5?.10*a+.07*b:.055*a); g*=.95+.10*noise(vW.xz*1.9)*(1.-smoothstep(.1,.6,px)); if(vM<1.5||vM>2.6) g=mix(mix(vec3(.40,.35,.21),vec3(.35,.33,.19),noise(vW.xz*.03)),g,.25+.75*uGrass); }
  g=mix(g,vec3(.78,.81,.86),uSnow*(.72+.2*noise(vW.xz*.05))); float sh=shadowAt(vW,vec3(0.,1.,0.))*cloudShadow(vW);
  vec3 c=g*(uSunCol*(.12+.5*max(uSunDir.y,0.))*(.3+.7*sh)+uSkyCol*.75);
  if(uXray>.01) c=mix(c,c*.3+vec3(.008,.016,.026),uXray);
  gl_FragColor=vec4(fog(c,vW,cameraPosition),vC.a);
}`,
  });
}
