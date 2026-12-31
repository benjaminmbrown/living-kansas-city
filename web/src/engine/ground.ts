import * as THREE from 'three';
import { PART_GLSL, partUniforms } from './part.ts';
import { COMMON_FRAG, COMMON_VERT, table, U } from './env.ts';
import { CITY } from '../../../shared/city.ts';
import { YARD_GLSL } from './yards.ts';
import { TREE_KEEP } from './trees.ts';
import { CALENDAR, cropUniforms, GREENS, ROW } from './crops.ts';
export { dayOf } from './crops.ts';

// index order must match MAT in tools/bake/bake.py  [day colour]
const PAL: [string, string][] = [
  ['land', '#cdc5b3'], ['park', '#a3b57c'], ['wood', '#869b68'], ['grass', '#adbb85'], ['pitch', '#93b070'], ['cemetery', '#a9b68c'], ['golf', '#a6ba7d'], ['beach', '#e6d8b4'], ['wetland', '#a5ad84'], ['rock', '#b3ada2'],
  ['residential', '#c9c4ae'], ['commercial', '#d4cabb'], ['industrial', '#c9c3b8'], ['campus', '#d2cfb4'], ['railyard', '#b8b0a3'], ['construction', '#cdb997'], ['parking', '#b9b4aa'], ['plaza', '#d9cbb3'], ['aerodrome', '#b9bd96'], ['apron', '#bdb9b0'],
  ['pier', '#b39f84'], ['seawall', '#a1988a'], ['track', '#b56a50'], ['playground', '#cdb58b'], ['scrub', '#9ba878'], ['reserve', '#9fb07c'], ['pool', '#6fb7c4'], ['sidewalk', '#c3bbac'], ['footpath', '#d6cbb4'], ['service', '#a19b90'],
  ['street', '#86837f'], ['avenue', '#7a7774'], ['highway', '#6f6d6b'], ['runway', '#6e6f72'], ['taxiway', '#8a8987'], ['rail', '#8d8274'], ['breakwater', '#9c948a'], ['water', '#4f7f8e'], ['deckside', '#b2aca2'], ['busway', '#a0685a'], ['concourse', '#c8c0b0'], /* not in the bake: the beds of front gardens */ ['bed', '#5b5145'], /* nor these: pavers at roundabouts (circles.ts) */ ['pavers', '#8c6257'], ['stalls', '#b9b4aa'],
];
const col = PAL.map(([, c]) => { const k = new THREE.Color(c); return new THREE.Vector3(k.r, k.g, k.b); });
/** The day of the year, from 1, where a city has lawns and they are switched on; 0 otherwise. */
export const lawn = { value: CITY.lawns ? 1 : 0 };
export const MATS = Object.fromEntries(PAL.map(([n], i) => [n, i]));

const VERT = COMMON_VERT + /* glsl */ `
attribute vec4 pos4; attribute vec4 attr; attribute float road; uniform float uLift; varying float vRoad; varying vec3 vW; varying float vAlong; varying float vMat; varying float vW8; varying float vInfo; varying float vAcross; varying vec2 vL;
void main(){ vRoad=road*255.; vec4 A=floor(attr*255.+.5); vec4 w=modelMatrix*vec4(pos4.xyz,1.); vW=w.xyz; vL=pos4.xz*2047.9375; vMat=A.x; vAcross=A.y/127.5-1.; vW8=A.z*.25; vInfo=A.w; vAlong=pos4.w*8191.75; gl_Position=projectionMatrix*viewMatrix*w;
  // What lies on the ground was cut into other triangles than the ground, which stands above it in places. So it is held against the ground as if it lay uLift metres higher: nearer along the line of sight, on the same spot of the screen
  if(uLift>0.){ vec3 e=cameraPosition-w.xyz; float l=max(length(e),.01); vec4 q=projectionMatrix*viewMatrix*vec4(w.xyz+e*min(uLift/max(e.y,l*.12),.4),1.); if(gl_Position.w>.5&&q.w>.1) gl_Position.z=q.z/q.w*gl_Position.w; } }`
  ;

const FRAG = '#define FINE_SHADE\n' + COMMON_FRAG + /* glsl */ `
varying float vRoad; varying vec3 vW; varying float vAlong; varying float vMat; varying float vW8; varying float vInfo; varying float vAcross; varying vec2 vL;
uniform float uGlow,uLampKinds; uniform vec3 uPal[44]; uniform float uLotKinds,uEarth,uTracks; uniform float uArea; uniform sampler2D uAreaMap; uniform vec4 uAreaBox; uniform vec3 uAreaPal[24];
// the kinds' colours, mixed over a soft edge where four cells meet; rgb is the colour times a, a how much of the spot has a kind
vec4 areaAt(vec2 xz,float px){ vec2 g=(xz-uAreaBox.xy)/uAreaBox.z-.5, f=fract(g); ivec2 i=ivec2(floor(g)), n=textureSize(uAreaMap,0); f=clamp((f-.5)/clamp(px/uAreaBox.z,.18,1.)+.5,0.,1.); vec4 s=vec4(0.);
  for(int k=0;k<4;k++){ ivec2 o=ivec2(k&1,k>>1), p=i+o; if(p.x<0||p.y<0||p.x>=n.x||p.y>=n.y) continue; int c=int(texelFetch(uAreaMap,p,0).r*255.+.5); if(c>0&&c<24) s+=vec4(uAreaPal[c],1.)*(o.x==1?f.x:1.-f.x)*(o.y==1?f.y:1.-f.y); }
  return s; } uniform float uMode; uniform vec2 uFarO; ${PART_GLSL}
uniform sampler2D uPits,uPitsAt; uniform vec4 uPitsBox; uniform vec2 uPitsCut; uniform float uLawn; uniform sampler2D uCanopy; uniform vec4 uCanopyBox; uniform float uCanopyOn,uTreeR,uTreesIn,uGlowOn,uLampR; uniform sampler2D uCityGlow; uniform vec4 uGlowBox; ${TREE_KEEP} uniform float uStandR; uniform vec3 uStandEye;
${CALENDAR}
${GREENS}
${YARD_GLSL}
// A field, meadow or pasture (tools/bake/farms.py): what grows there, which way its rows run and a number of its own. Each has its own days in the weeks its crop is planted and cut.
// Rows are drawn only as large as they can be seen; what replaces them has the same colour on the whole, so a field keeps its shade as you come closer.
vec3 fieldAt(vec2 xz,int kind,float turn,float num,float rough,float px){
  float s=noise(xz*.0031)*.6+noise(xz*.0137)*.4, a=turn*3.14159265/256., u=dot(xz,vec2(-sin(a),cos(a))), r=own11(num*1.37+float(kind)*3.1);
  if(kind==200||kind==201){ // grass left to grow, or grazed short
    vec3 green=kind==200?mix(vec3(.35,.41,.19),vec3(.42,.42,.24),s):mix(vec3(.31,.42,.16),vec3(.38,.44,.20),s), dry=kind==200?mix(vec3(.49,.41,.27),vec3(.43,.37,.25),s):mix(vec3(.47,.42,.26),vec3(.41,.38,.23),s);
    vec3 c=mix(dry,green,uGrass)*(.94+.12*r); float tuft=noise(xz*.31)-.5; return c*(1.+tuft*(kind==200?.34:.16)*smoothstep(3.,.5,px)); }
  if(kind==202){ // sod in strips, each at its own stage: turf ready to cut, coming in, just lifted with ribbons of it left, bare soil, soil worked again (listings.ts)
    float st=floor(num+.5), v=dot(xz,vec2(cos(a),sin(a))), g=.45+.55*uGrass, fine=smoothstep(1.2,.25,px), wide=noise(xz*.006)*.6+noise(xz*.027)*.4, streak=noise(vec2(u*.11,v*.0035))*.6+noise(vec2(u*.43,v*.012))*.4, mown=(step(.5,fract(u/11.))-.5)*smoothstep(5.,1.5,px);
    vec3 turf=mix(vec3(.36,.37,.20),mix(vec3(.100,.160,.070),vec3(.132,.198,.085),wide),g), soil=mix(vec3(.40,.315,.225),vec3(.50,.41,.30),streak), dark=mix(vec3(.265,.195,.165),vec3(.40,.31,.245),smoothstep(.3,.72,streak));
    vec3 c=st<.5?turf*(1.+.09*mown):st<1.5?mix(soil,turf*1.18,smoothstep(.12,.62,wide*.55+streak*.45)):st<2.5?mix(dark,turf,mix(.14,1.-smoothstep(.05,.09,abs(fract(u/.66)-.5)*.66),fine)):st<3.5?soil*(1.+.05*mown):st<4.5?dark*(1.+.10*(abs(fract(u/3.2)-.5)*2.-.5)*smoothstep(1.6,.5,px)):turf*1.22+vec3(.03,.025,.01);
    return c*(.95+.10*noise(xz*.9)*fine+.05*rough); }
  vec4 K=uCropLook[kind-1], A=cropAt(kind,num); float cover=cropCover(A), ripe=smoothstep(A.y-34.,A.y-9.,A.x), cut=step(A.y,A.x), tilled=cropTilled(A); bool corn=K.w>1.6; K.rgb=cropOld(K.rgb,A);
  vec3 soil=mix(vec3(.172,.140,.102),vec3(.236,.196,.146),s)*(.92+.16*r), leaf=cropGreen(corn,A.y>200.,s), stub=corn?mix(soil,K.rgb*1.1,.75):mix(soil,K.rgb*.85,.5); // corn leaves a pale litter of stalks, beans next to nothing
  leaf=mix(leaf,K.rgb,cropRipe(A.y<=200.,ripe)); float v=smoothstep(.42,.14,px), pass=smoothstep(2.6,.9,px), row=abs(fract(u/${ROW.toFixed(2)})-.5)*2., on=cover*(1.-cut); if(A.y<=200.) leaf*=mix(vec3(1.),cropAlike(corn,1.,normalize(cameraPosition-vW).y)*mix(cropFrom(corn,1.,normalize(cameraPosition-vW).y,false),vec3(1.),ripe),on);
  vec3 bare=mix(stub,soil,tilled); bare*=1.+(row-.5)*mix(.30,.62,tilled)*v+(step(.5,fract(u/12.2))-.5)*.07*pass; // furrows, and the passes of the machine
  float plant=mix(on,1.-smoothstep(on*1.15-.12,on*1.15+.02,row),v*(1.-smoothstep(.86,1.,on))*step(.02,on)); vec3 c=mix(bare,leaf*(1.-.2*v*row*on),plant);
  if(A.y<=200.&&distance(vW,uStandEye)<uStandR) c=mix(c,mix(bare*mix(1.,.45,on),cropGreen(corn,false,s)*(corn?.30:.62),(corn?.35:.85)*on*on*(1.-ripe)),.9*(1.-cut)); // soil in the shade of the plants that stand here
  if(A.y<=200.) c*=mix(1.,.86+.28*noise(xz*.083),on); // the clumps of the plants (crops.ts)
  c*=1.-.09*on*pass*smoothstep(.9,1.,abs(fract(u/24.4)-.5)*2.); return c*(.93+.14*rough); }
float band(float x,float c,float w,float aa){return 1.-smoothstep(w,w+aa,abs(x-c));}
void main(){
  int m=int(vMat+.5);
  ${'' /* far tiles give way, cell by cell, to loaded near tiles */}
  REFLCLIP
  if(uMode>1.5&&notHere(vW,vL,true)) discard;
  float px=max(length(dFdx(vW)),length(dFdy(vW)));
  vec3 alb=uPal[m]; vec3 N=terrainN(vW.xz,2.1); float rough=noise(vW.xz*.011)*.6+noise(vW.xz*.0017)*.4; vec3 emit=vec3(0.); float road=0.;
  bool veg=(m>=1&&m<=6)||m==8||m==18||m==24||m==25;
#ifndef PLAIN
  if(m==27){ float kind=mod(floor(vInfo+.5),64.)-2., s=vAlong, d=vAcross*vW8*.5; if(kind>6.5){ float dots=length(fract(vec2(vAlong,d)/.12)-.5); alb=mix(vec3(.235,.115,.085),vec3(.30,.155,.115),noise(vW.xz*3.))*(1.+.35*smoothstep(.3,.15,dots)*smoothstep(.06,.015,px)); } // the pad of raised dots at a kerb (crossings.ts)
    else if(kind>-.5){ // what a sidewalk is made of (sidewalks.ts): new, old and pebbled concrete, brick, asphalt, concrete scored in squares, and the plain concrete of kerbs and corners
    vec2 w=vW.xz; float soft=noise(w*1.3), pour=h21(floor(vec2(s/30.,vInfo+.5)));
    #define JOINT(at,every,wide) (smoothstep(wide,wide*.3,abs(fract((at)/(every))-.5)*(every))*smoothstep((every)*.06,(every)*.015,px))
    if(kind<.5||kind>5.5){ alb=mix(vec3(.48,.465,.43),vec3(.57,.56,.52),pour)*(.94+.12*soft); if(kind<.5) alb*=1.-.26*JOINT(s,1.6,.07); }
    // old: worn, some slabs cast anew, some with one crack across
    else if(kind<1.5){ float slab=floor(s/1.25+.5), own=h21(vec2(slab,floor(pour*97.))); alb=mix(vec3(.315,.30,.27),vec3(.40,.385,.35),noise(w*.35)*.7+own*.3); if(own>.93) alb=vec3(.55,.54,.50); // a slab cast anew
      alb*=.86+.28*noise(w*2.6); alb*=1.-.42*JOINT(s,1.25,.09); if(own<.22) alb*=1.-.5*smoothstep(.016,.004,abs(dot(vec2(fract(s/1.25+.5)-.5,d*.8),vec2(cos(own*28.),sin(own*28.)))+(noise(vec2(s,d)*2.3+own*50.)-.5)*.34))*smoothstep(.07,.015,px); }
    else if(kind<2.5){ float grain=noise(w*17.)*.5+noise(w*41.)*.5; alb=mix(vec3(.40,.335,.255),vec3(.47,.41,.33),soft)*(1.+(grain-.5)*.9*smoothstep(.09,.02,px)); alb=mix(alb,vec3(.55,.53,.48),smoothstep(.17,.13,abs(fract(s/3.)-.5)*3.)*smoothstep(.5,.1,px)); }
    else if(kind<3.5){ float row=floor(d/.11), at=s/.22+.5*mod(row,2.), near=smoothstep(.09,.03,px); vec2 id=vec2(floor(at),row); vec2 e=min(fract(vec2(at,d/.11)),1.-fract(vec2(at,d/.11)))*vec2(.22,.11); alb=mix(vec3(.225,.135,.11),vec3(.30,.19,.155),mix(noise(w*.9),h21(id),near*.7)); alb*=1.-.4*near*smoothstep(.012,.004,min(e.x,e.y)); if(vW8<9.) alb=mix(alb,vec3(.50,.485,.45),smoothstep(vW8*.5-.16,vW8*.5-.13,abs(d))); }
    else if(kind<4.5){ alb=mix(vec3(.165,.165,.17),vec3(.235,.232,.228),noise(w*.22)*.6+pour*.4)*(.92+.16*noise(w*3.1)); alb*=1.-.30*smoothstep(.007,.002,abs(noise(w*.19)*.8+noise(w*.8)*.2-.5)*.5)*smoothstep(.12,.03,px)*smoothstep(.45,.6,noise(w*.06+30.)); }
    else { alb=mix(vec3(.45,.44,.41),vec3(.53,.52,.485),h21(floor(vec2(s,d)/1.8))*.6+pour*.4)*(.95+.1*soft); alb*=1.-.30*max(JOINT(s,.6,.035),JOINT(d,.6,.035)); } } }
  if(m==27&&vInfo>64.5&&vInfo<65.5){ float own=h21(floor(vW.xz*.05)); alb=mix(vec3(.60,.59,.56),vec3(.70,.69,.65),own); float j=min(abs(fract(vAlong/3.)-.5)*3.,vW8>4.?abs(vAcross)*vW8*.5:9.); alb*=1.-.22*smoothstep(.09,.03,j)*smoothstep(.12,.03,px); alb*=.95+.1*noise(vW.xz*1.7); } // a concrete driveway, cast in slabs
#else
  if(m==27) alb=vec3(.51,.495,.455);
#endif
  if(uLawn>.5&&(m==0||m==10||m==11||m==12||m==13)){ // yards and verges: mown grass, a little different from one plot to the next
    vec2 plot=floor(vW.xz/vec2(23.,31.)+noise(vW.xz*.004)*1.5); float own=h21(plot), fine=smoothstep(2.,.35,px), s=noise(vW.xz*.021); vec3 g=mix(vec3(.160,.208,.086),vec3(.222,.262,.120),s*.6+own*.4*fine); g*=.92+.16*mix(.5,own,fine)+.16*(noise(vW.xz*.37)-.5)*fine; float turf=noise(vW.xz*2.3)*.6+noise(vW.xz*6.1)*.4; g*=1.+.30*(turf-.5)*smoothstep(.9,.2,px); g=mix(g,vec3(.27,.25,.13),.22*smoothstep(.5,.8,noise(vW.xz*.11+7.))*fine); /* thin places, where soil and old blades show */
    g=mix(mix(vec3(.47,.43,.28),vec3(.41,.39,.25),s),g,.22+.78*uGrass);
#ifndef PLAIN
    if(uHasLots>.5&&px<4.&&(m==0||m==10||m==13)) g=yard(g,vL,px,uLawn);
#endif
    if(m==11||m==12){ // round shops and works nearly all is paved: old asphalt and concrete, in pieces laid at different times
      vec2 q=vW.xz+6.*vec2(noise(vW.xz*.03),noise(vW.xz*.03+50.)), id=floor(q/vec2(37.,29.)); float o=h21(id), worn=noise(vW.xz*.07)*.6+noise(vW.xz*.33)*.4; vec3 lay=mix(vec3(.265,.262,.258),vec3(.405,.396,.375),smoothstep(.2,.9,mix(.5,o,smoothstep(5.,1.2,px))*.65+noise(vW.xz*.012)*.35)); lay*=.90+.20*worn; lay*=1.-.12*smoothstep(.62,.8,noise(vW.xz*.05+o*40.)); alb=mix(lay,lay*vec3(1.04,1.,.93),m==12?1.:0.); }
    else { alb=g; veg=true; } }
  if(m==21||m==38||m==20&&abs(normalize(cross(dFdx(vW),dFdy(vW))).y)<.4){ N=normalize(cross(dFdx(vW),dFdy(vW))); if(m==21) alb*=.82+.18*step(.12,fract(vW.y*.8)); }
  if(veg||m==10||m==13){
    float g=veg?1.:.35; float s=noise(vW.xz*.05);
    vec3 dorm=mix(vec3(.47,.45,.29),vec3(.40,.41,.27),s); alb=mix(alb,dorm,(1.-uGrass)*.5*g);
    if(uLawn>.5&&(m==1||m==5||m==3&&vW8<.1)){ // open grass is the same turf as a yard, a little rougher
      float t=noise(vW.xz*.0105)*.6+noise(vW.xz*.047)*.4; vec3 turf=mix(vec3(.128,.182,.062),vec3(.196,.240,.092),t)*(.90+.20*noise(vW.xz*.37)); turf=mix(turf,vec3(.30,.285,.145),.20*smoothstep(.45,.9,noise(vW.xz*.013+11.)*.8+noise(vW.xz*.09)*.2)); alb=mix(alb,turf,uGrass); }
    else if(uLawn>.5&&veg&&m!=0&&m!=12) alb*=mix(vec3(1.),vec3(.60,.63,.50)*(.94+.12*noise(vW.xz*.9)),uGrass); // where yards have the green of real turf, parks, golf and meadows do too
    if(m==2||m==24||m==25) alb=mix(alb,mix(vec3(.44,.25,.09),vec3(.50,.36,.12),s),uAutumn*uLeaf*.4);
    if(m==6&&uLawn>.5) alb*=mix(vec3(1.),vec3(.74,.80,.70)*(.86+.28*noise(vW.xz*.035))*(1.+.22*(noise(vW.xz*.8)-.5)*smoothstep(3.,.6,px)),.35+.65*uGrass); // the rough of a golf course, long and dark beside its fairways
    alb*=.86+.26*rough; if(m==4&&px<2.) alb*=.97+.06*step(.5,fract(dot(vW.xz,vec2(.7,.7))*.1));
    if(m==3&&vW8>.1&&uFarmDay>.5) alb=fieldAt(vW.xz,int(vW8*4.+.5),(vAcross+1.)*127.5,vInfo,rough,px);
  } else if(m==0||m==11||m==12||m==15||m==16) alb*=.93+.13*rough;
#ifndef PLAIN
  if(m==9){ // rock, and quarries (canopy.ts): as they look from the air, with what is too fine for that picture made up
    vec2 p=vW.xz; float near=smoothstep(2.6,.4,px), mid=noise(p*.021+5.)*.6+noise(p*.083)*.4, fine=noise(p*.9)*.5+noise(p*3.3)*.5; vec3 c=mix(alb*.86,alb*1.12,mid); float green=0.;
    if(uPitsBox.w>.5){ vec2 k=(p-uPitsBox.xy)*.001; ivec2 q=ivec2(floor(k)), n=textureSize(uPitsAt,0); if(q.x>=0&&q.y>=0&&q.x<n.x&&q.y<n.y){ int s=int(texelFetch(uPitsAt,q,0).r*255.+.5)-1, row=int(uPitsBox.z+.5); if(s>=0){
      float side=uPitsCut.x+2.*uPitsCut.y; vec2 o=vec2(float(s%row),float(s/row)), wob=((vec2(noise(p*.11),noise(p*.11+40.))-.5)*.008+(vec2(noise(p*.45+9.),noise(p*.45+70.))-.5)*.004)*near; vec2 at=(o*side+uPitsCut.y+clamp(fract(k)+wob,-.01,1.01)*uPitsCut.x)/vec2(textureSize(uPits,0)); float lod=clamp(log2(px*uPitsCut.x*.001),0.,2.); vec3 a=textureLod(uPits,at,lod).rgb, h=textureLod(uPits,at,max(lod,1.3)).rgb; /* hue is coarser in such a file than light is */
      green=smoothstep(.03,.15,(h.g-h.b)/(h.g+.12))*smoothstep(-.025,.045,(h.g-h.r)/(h.g+.12)); float l=dot(a,vec3(.3,.6,.1)); c=pow(a,vec3(2.6))*.86; c=mix(vec3(1.03,1.,.94)*dot(c,vec3(.3,.6,.1)),c,smoothstep(-.02,.12,h.r-h.b)*.75+.1); /* its shadows are blue, and so are the seams between rock and green */ float t=noise(p*.0105)*.6+noise(p*.047)*.4; vec3 dorm=mix(vec3(.40,.37,.24),vec3(.34,.33,.21),t), turf=mix(vec3(.128,.182,.062),vec3(.196,.240,.092),t); c=mix(c,mix(dorm,turf,uGrass)*mix(.62,1.25,smoothstep(.2,.6,l)),green); } } }
    float beds=smoothstep(.985,.93,N.y)*(1.-green); c*=1.-.20*beds*step(.55,fract(vW.y*.42+noise(p*.02)*.8)); // the layers of the rock show on its faces
    float loose=smoothstep(.50,.74,noise(p*.13+13.)*.6+noise(p*.6+3.)*.4), block=smoothstep(.80,.88,noise(p*1.15+30.))*smoothstep(.45,.7,noise(p*.05+8.));
    c*=1.+(1.-green)*(near*((fine-.5)*.40-.13*loose+.16*block))+green*near*(fine-.5)*.30; /* loose stone and blocks */ alb=c; veg=green>.5; }
#endif
  float bare=uCanopyOn>.5&&uTreeR>0.?1.-treeKeep(distance(cameraPosition,vW),uTreeR)*uTreesIn:0.; if(bare>.002&&road<.5&&m!=26&&m!=37&&m!=20){ // from afar: the crowns of the trees that stand here, in the colour of the season
    float cov=texture2D(uCanopy,(vW.xz-uCanopyBox.xy)/uCanopyBox.zw).r, a=noise(vW.xz*.0083), b=noise(vW.xz*.0021+9.), e=noise(vW.xz*.031);
    vec3 crown=mix(vec3(.128,.180,.074),vec3(.172,.212,.090),a), fall=mix(mix(vec3(.62,.24,.07),vec3(.69,.42,.09),smoothstep(.3,.6,a)),vec3(.56,.42,.12),smoothstep(.45,.75,b)); crown=mix(crown,fall,uAutumn*.92); crown=mix(crown,vec3(.44,.50,.22),uSpring*.6); crown=mix(crown,vec3(.165,.132,.104),1.-uLeaf);
    float low=clamp(normalize(cameraPosition-vW).y,.04,1.), k=1.-pow(1.-clamp(cov*1.35,0.,1.),1.+min(2.5,.45*mix(.35,1.,uLeaf)*(sqrt(1.-low*low)/low))); // seen from low down a crown hides the ground behind it as well, so that thin woods close towards the horizon
    k=mix(k,smoothstep(.2,.8,k+e-.5),smoothstep(30.,8.,px)*.7)*mix(.55,1.,uLeaf); float slant=smoothstep(.55,.06,low), lump=noise(vW.xz*.017+31.)*.5+noise(vW.xz*.047+7.)*.5*smoothstep(26.,9.,px)+.25*(1.-smoothstep(26.,9.,px)); crown*=(1.+mix(.75,1.05,slant)*(smoothstep(.2,.8,lump)-.5))*mix(mix(.60,.56,uAutumn),.50,uSpring)*mix(.92,1.,uLeaf); /* woods are lit crowns with dark gaps between them, not a lawn: as dark on the whole as the single trees that take over nearer by, measured at tilts of 10 to 55 degrees */ alb=mix(alb*(1.-.3*cov*bare),crown,k*bare); if(k>.5) veg=true; }
  if(m==20){ alb*=.9+.14*step(.5,fract(vW.x*.35+vW.z*.2))*smoothstep(1.5,.2,px); }
#ifndef PLAIN
  if(m==15&&uEarth>.5){ // a building site: subsoil the machines have worked over, with their tracks, gravel, standing water, and grass where they have not been
    vec2 p=vW.xz; float big=noise(p*.0021+3.)*.8+noise(p*.0075+17.)*.2, mid=noise(p*.0052)*.55+noise(p*.021+5.)*.3+noise(p*.083)*.15, fine=noise(p*1.7)*.6+noise(p*5.3)*.4, near=smoothstep(1.6,.3,px);
    alb=mix(vec3(.31,.205,.125),vec3(.45,.325,.215),smoothstep(.25,.75,mid)); alb=mix(alb,vec3(.29,.165,.095),.5*smoothstep(.55,.8,noise(p*.0038+21.)));
    float way=noise(p*.0009+40.)*16.+noise(p*.0034)*1.6+dot(p,vec2(.24,.13)), pass=abs(fract(way)-.5)*2., rut=smoothstep(.55,.95,pass)*smoothstep(.3,.6,noise(p*.006+60.)*.7+noise(p*vec2(.03,.05))*.3); alb*=1.-.24*rut*smoothstep(3.,.8,px); alb*=1.+.08*(1.-smoothstep(.0,.3,pass))*near;
    alb=mix(alb,vec3(.42,.39,.34)*(.92+.16*fine),.7*smoothstep(.70,.77,noise(p*.0032+80.)*.88+noise(p*.05)*.12));
    float dip=noise(p*.0062+110.)*.94+noise(p*.06)*.06, wet=smoothstep(.80,.815,dip); alb=mix(alb,alb*.66,smoothstep(.75,.80,dip)); alb=mix(alb,vec3(.21,.16,.09),wet);
    float left=smoothstep(.60,.67,big+.10*(noise(p*.03+9.)-.5)+.08*(noise(p*.21)-.5)); alb=mix(alb,mix(vec3(.17,.21,.085),vec3(.27,.27,.12),mid)*(.85+.3*fine),left*.92); alb*=.93+.14*fine*near+.07*(1.-near); }
  if(m==17&&vInfo>64.5&&vInfo<65.5){ vec2 q=abs(fract(vW.xz/2.6)-.5)*2.6; alb=mix(vec3(.50,.475,.43),vec3(.60,.575,.525),noise(vW.xz*.09)*.6+noise(vW.xz*1.7)*.4); alb*=1.-.2*(1.-smoothstep(.03,.09,px))*(1.-smoothstep(.015,.045,min(q.x,q.y))); /* the deck of a pool (pools.ts): slabs, and a pale rim over a line of blue tiles */
    float rim=1.-smoothstep(.34,.34+max(px,.02),vAlong); alb=mix(alb,vec3(.70,.69,.66),rim*(1.-smoothstep(.15,.5,px))); alb=mix(alb,vec3(.10,.22,.34),(1.-smoothstep(.09,.09+max(px,.02),vAlong))*(1.-smoothstep(.08,.3,px))); }
  if(m==26){ vec2 q=vW.xz*.55+vec2(noise(vW.xz*.35+uTime*.12),noise(vW.xz*.35-uTime*.1+30.))*1.6; float near=1.-smoothstep(.05,.45,px), c=1.-abs(noise(q)*2.-1.), e=1.-abs(noise(q*1.9+7.-uTime*.07)*2.-1.); alb=mix(alb,vec3(.10,.40,.50),.35+.25*noise(vW.xz*.045)); alb*=1.+near*(.38*smoothstep(.80,.99,c)+.24*smoothstep(.82,.99,e)-.10); } /* light that the ripples throw on the floor of a swimming pool */
  if(m==17&&vInfo<63.5){ vec2 p=vW.xz; float own=noise(p*.045)*.6+noise(p*.19)*.4, near=1.-smoothstep(.08,.7,px), chip=noise(p*3.1)*.5+noise(p*7.7)*.5; // yards of gravel and heaps of broken concrete (listings.ts)
    if(vInfo<17.){ alb=mix(vec3(.43,.40,.345),vec3(.55,.525,.47),own)*(.9+.2*mix(.5,chip,near)); alb*=1.-.13*smoothstep(.55,.75,noise(p*vec2(.03,.4)+11.))*(1.-smoothstep(.4,1.6,px)); }
    else if(vInfo>28.){ /* stone laid on a dam (riprap.py): blocks of half a metre to one, each in its own grey */ float fine=1.-smoothstep(.15,.9,px); alb=mix(vec3(.255,.25,.232),vec3(.35,.342,.315),own); if(fine>.01){ vec2 q=p*1.25, c=floor(q); float d1=9., d2=9., id=0.; for(int i=-1;i<2;i++) for(int j=-1;j<2;j++){ vec2 g=c+vec2(float(i),float(j)), o=g+.5+(vec2(h21(g),h21(g+71.))-.5)*.85-q; float d=dot(o,o); if(d<d1){ d2=d1; d1=d; id=h21(g+33.); } else if(d<d2) d2=d; } alb*=1.+(id-.5)*.55*fine; alb*=1.-.6*fine*(1.-smoothstep(.02,.2,sqrt(d2)-sqrt(d1))); } }
    else { float big=noise(p*.9), grit=noise(p*2.4+5.); alb=mix(vec3(.36,.35,.33),vec3(.66,.65,.62),smoothstep(.25,.75,own*.4+big*.35+grit*.25)); alb*=1.-.45*smoothstep(.42,.3,big*.5+grit*.5)*(1.-smoothstep(.3,1.5,px)); alb=mix(alb,vec3(.33,.26,.18),.45*smoothstep(.55,.75,noise(p*.07+40.))); } }
#else
  if(m==15&&uEarth>.5) alb=mix(vec3(.31,.205,.125),vec3(.45,.325,.215),noise(vW.xz*.0052)); if(m==17&&vInfo<65.5) alb=vec3(.50,.48,.44);
#endif
  if((m==16||m==43)&&uLotKinds>.5){ // car parks (stalls.ts): each lot has a number of its own
    float r=fract(floor(vInfo+.5)*.6180), worn=noise(vW.xz*.09)*.6+noise(vW.xz*.41)*.4; alb=r<.14?mix(vec3(.50,.46,.39),vec3(.58,.54,.46),worn):r<.44?mix(vec3(.105,.108,.125),vec3(.15,.15,.165),worn):mix(vec3(.23,.23,.225),vec3(.31,.305,.295),worn);
#ifndef PLAIN
    if(r<.14){ vec2 b=abs(fract(vW.xz/4.6)-.5); alb*=1.-.16*(1.-smoothstep(.1,.5,px))*step(.488,max(b.x,b.y)); } else alb*=1.-.10*step(.80,noise(vW.xz*.05+r*40.));
    if(m==43){ float k=fract(vAlong), e=min(k,1.-k)*2.75, t=vAcross*.5+.5; alb*=1.-.16*(1.-smoothstep(.25,.95,abs(k-.5)*2.75))*smoothstep(.15,.5,t)*smoothstep(1.4,.3,px); alb=mix(alb,vec3(.80,.79,.74),(1.-smoothstep(.05,.05+px*.9,e))*min(1.,.1/max(px,.1))*.8*step(.02,t)); }
#endif
  }
#ifndef PLAIN
  if(m==42){ if(vInfo>19.5&&vInfo<20.5) alb=mix(vec3(.50,.335,.24),vec3(.58,.42,.32),noise(vW.xz*.4)); /* a terrace of tan brick */ vec2 b=vec2(vW.x*2.4+.5*step(1.,mod(vW.z*4.8,2.)),vW.z*4.8), e=abs(fract(b)-.5); alb*=.86+.2*h21(floor(b))*(1.-smoothstep(.1,.5,px))+.1*rough; alb*=1.-.28*(1.-smoothstep(.04,.2,px))*max(step(.45,e.x),step(.42,e.y)); }
#endif
  if(m==7) alb*=.95+.1*rough;
  if(m>=28&&m<=34||m==39){
    road=1.; float pale=uLawn>.5?1.-uNight:0.; if(m>=29&&m<=32) alb*=1.+pale*(m<=30?.38:m==31?.80+.22*(noise(vW.xz*.0021)-.5):1.05+.30*(noise(vW.xz*.0013+5.)-.5)); /* roads here are pale old concrete and asphalt, main roads and highways no darker than side streets (measured on aerials); some stretches newer than others */ float ax=abs(vAcross), hw=vW8*.5, d=vAcross*hw, aa=px*.9; float n=floor(mod(vInfo,16.)+.5), one=step(15.5,mod(vInfo,32.));
    alb*=.94+.1*noise(vW.xz*.021);
#ifndef PLAIN
    if(m>=30&&m<=32&&vW8>63.6){ if(px>1.3) discard; alb=mix(uPal[30]*(1.+.38*pale),alb,clamp((vAcross+1.)*.9107-.4286,0.,1.)); } // where roads meet, no paint (joins.ts); from afar there is none anyway, and the painted traffic shows
    else if(m==30&&vW8>63.4){ // paint for people on foot (crossings.ts)
      if(px>1.3) discard; float how=mod(floor(vInfo+.5),64.), bar=1.-smoothstep(.30-aa*.5,.30+aa*.5,abs(fract(vAlong/1.2)-.5)*1.2), line=smoothstep(.79-px*.4,.79+px*.4,ax), on=how>2.5?max(bar,line):how>1.5?line:bar; if(on<.02) discard;
      alb=mix(alb,vec3(.86,.85,.80),on*(.72+.28*smoothstep(.3,.6,noise(vW.xz*2.1)))*smoothstep(1.3,.5,px)); }
    else if(m>=30&&m<=32){
      float vis=smoothstep(1.3,.25,px), dash=step(.6,fract(vAlong/12.)); vec3 wl=vec3(.93,.91,.86), yl=vec3(.86,.66,.2);
      float lw=(hw*2.-(m==32?2.4:m==31?1.6:2.))/max(n,1.);
      if(n>1.5){ for(float k=1.;k<n;k++){ float c=-lw*n*.5+lw*k; bool ctr=one<.5&&abs(k-floor(n*.5))<.1; if(ctr&&m==30&&uLotKinds>.5&&vRoad<127.5) continue; /* a street of homes has no line in its middle */ if(ctr) alb=mix(alb,yl,(band(d,c-.16,.05,aa)+band(d,c+.16,.05,aa))*.8*vis*step(30.5,float(m)+.6)); else alb=mix(alb,wl,band(d,c,.07,aa)*dash*.75*vis); } }
      if(m>=31) alb=mix(alb,wl,band(abs(d),hw-.55,.07,aa)*.5*vis);
    } else if(m==33){ float c=band(d,0.,.45,aa)*step(.45,fract(vAlong/60.)); alb=mix(alb,vec3(.95),max(c,band(abs(d),hw-1.2,.4,aa))*.8*smoothstep(6.,1.,px)); float el=step(.93,fract(vAlong/60.))*step(.96,ax); emit+=vec3(1.,.95,.7)*el*uLamps*6.; }
    else if(m==34){ alb=mix(alb,vec3(.8,.62,.15),band(d,0.,.18,aa)*.8*smoothstep(2.5,.5,px)); float el=step(.9,fract(vAlong/30.))*step(.93,ax); emit+=vec3(.15,.35,1.)*el*uLamps*3.; }
#else
    if(m>=30&&m<=32&&vW8>63.4) discard; /* paint and joints are for a closer look, lamps are not */
    if(m==33) emit+=vec3(1.,.95,.7)*step(.93,fract(vAlong/60.))*step(.96,ax)*uLamps*6.; else if(m==34) emit+=vec3(.15,.35,1.)*step(.9,fract(vAlong/30.))*step(.93,ax)*uLamps*3.;
#endif
    if(m==39) alb=mix(vec3(.52,.36,.31),vec3(.45),.35);
  }
#ifndef PLAIN
  float shine=0.; if(m==35&&uTracks<.5){ road=.3; float vis=smoothstep(1.4,.3,px); float tie=step(.55,fract(vAlong/1.6)); float ra=band(abs(vAcross*1.5),.72,.06,px*.6); alb=mix(mix(alb,vec3(.50,.46,.40),.5),mix(vec3(.52,.47,.41)*(.75+.35*tie),vec3(.40,.38,.37),ra),vis); }
  else if(m==35){ // tracks.ts: 1 the bed, 2 the bed with ties, 3 rails alone; 0 on a bridge, or seen from afar
    road=.3; float how=floor(vInfo+.5), lay=floor(how/16.), d=vAcross*vW8*.5, sd=abs(d); how=mod(how,16.); bool tram=mod(how,2.)>.5, conc=mod(floor(how/2.),2.)>.5, yardy=how>3.5, deck=lay<.5&&vW8<15.; vec2 w=vW.xz;
    float pa=max(length(vec2(dFdx(d),dFdy(d))),.0005), pl=max(length(vec2(dFdx(vAlong),dFdy(vAlong))),.0005), seen=smoothstep(2.2,.7,pa); /* a pixel across the track and along it: in a flat view the one stays small long after the other has grown */
    vec2 p1=dFdx(w), p2=dFdy(w); float det=p1.x*p2.y-p1.y*p2.x; vec2 acr=vec2(dFdx(d)*p2.y-dFdy(d)*p1.y,dFdy(d)*p1.x-dFdx(d)*p2.x)/(abs(det)<1e-9?1e-9:det); acr/=max(length(acr),1e-4);
    float worn=noise(w*.035)*.6+noise(w*.16)*.4, r=abs(sd-.7525);
    if(lay>2.5){ float foot=tram?.07:.078; if(pa>2.2||r>foot+pa*.45) discard; float top=1.-smoothstep(.036,.036+pa*.6,r), whole=min(1.,.15/max(pa,.15))*seen;
      vec3 steel=yardy?mix(vec3(.29,.27,.255),vec3(.44,.435,.43),worn):vec3(.50,.51,.52), side=tram?vec3(.06):vec3(.135,.075,.048); alb=mix(yardy?vec3(.20,.182,.158):vec3(.27,.245,.215),mix(side,steel,top),whole); shine=top*whole*(yardy?.35:.8); N=vec3(0.,1.,0.); }
    else { if(lay>.5&&lay<1.5&&sd>2.02+.36*noise(w*.55)+.16*noise(w*2.7)) discard;
      float fine=smoothstep(.20,.04,px), mid=smoothstep(1.2,.25,px), stone=noise(mat2(.80,.60,-.60,.80)*w*5.3)*.40+noise(mat2(.28,.96,-.96,.28)*w*9.7+noise(w*2.3)*3.)*.60; /* turned and bent, or the net the noise is made on shows */
      alb=yardy?mix(vec3(.180,.166,.148),vec3(.270,.250,.222),worn):mix(vec3(.285,.262,.238),vec3(.375,.350,.325),worn); alb*=1.+(stone-.5)*1.2*fine+(noise(w*1.9)-.5)*.16*mid;
      alb=mix(alb,vec3(.215,.140,.092),.38*smoothstep(.42,.05,r)); if(!yardy) alb*=1.-.20*smoothstep(.4,.1,sd); // rust off the rails, and what drips between them
      alb=mix(alb,mix(vec3(.30,.27,.14),vec3(.13,.18,.06),uGrass),(yardy?.55:.35)*smoothstep(.62,.80,noise(w*.42)*.7+noise(w*2.1)*.3+(sd>1.5?.08:-.06)));
      if(deck) alb=vec3(.105,.095,.085); else N=normalize(N+vec3(acr.x,0.,acr.y)*sign(d)*.24*clamp(uSunDir.y*2.2,.1,1.)*smoothstep(1.32,1.7,sd));
      if(lay>1.5||lay<.5){ float each=conc?.625:deck?.4:.5, at=vAlong/each, own=h21(vec2(floor(at),floor(vW8)+how)), half1=conc?.13:.112, e=abs(fract(at)-.5)*each, see=smoothstep(.30,.10,pl), long1=(deck?1.55:1.28)-.07*own;
        float tie=(1.-smoothstep(half1,half1+pl*.7,e))*(1.-smoothstep(long1,long1+pa*.7,sd)); if(yardy) tie*=.55+.45*smoothstep(.30,.60,noise(w*.8)+.25*own);
        vec3 wood=conc?mix(vec3(.40,.385,.355),vec3(.50,.485,.45),own):mix(vec3(.085,.066,.050),vec3(.205,.175,.142),own*own*.8+.2*worn); wood*=1.-.22*(conc?0.:1.)*fine*noise(vec2(vAlong*31.,d*2.)); wood=mix(wood,vec3(.16,.095,.06),.4*smoothstep(.2,.06,r));
        alb*=1.-.30*see*(1.-smoothstep(0.,.07,abs(e-half1-.03)))*(1.-step(long1,sd)); /* the stones lie a little lower than the ties */ alb=mix(alb,wood,tie*see); alb=mix(alb,conc?vec3(.45,.435,.40):vec3(.135,.112,.088),(1.-see)*(yardy?.30:.42)*(1.-smoothstep(1.2,1.3+pa*.5,sd))); }
      // each rail stands 18 cm high and throws a shade
      float lean=clamp(dot(uSunDir.xz,acr)/max(uSunDir.y,.18)*.18,-.6,.6), sg=sign(d)*.7525, far1=sg-lean, k=smoothstep(min(sg,far1)-.03-pa*.5,min(sg,far1)+.02,d)*(1.-smoothstep(max(sg,far1)-.02,max(sg,far1)+.03+pa*.5,d)); alb*=1.-.6*k*smoothstep(.9,.2,pa)*clamp(uSunCol.y,0.,1.);
      if(lay<.5){ float top=(1.-smoothstep(.036,.036+pa*.6,r))*min(1.,.12/max(pa,.12))*seen; alb=mix(alb,vec3(.135,.075,.048),(1.-smoothstep(.078,.078+pa*.5,r))*min(1.,.15/max(pa,.15))*seen); alb=mix(alb,vec3(.5,.5,.49),top); shine=top*.8; } } }
#else
  float shine=0.; if(m==35){ road=.3; if(uTracks>.5&&vInfo>47.5) discard; alb=mix(vec3(.285,.262,.238),vec3(.375,.350,.325),noise(vW.xz*.035)); }
#endif
  if(m==14&&uTracks>.5){ vec2 w=vW.xz; float big=noise(w*.012)*.6+noise(w*.06)*.4, fine=smoothstep(1.,.15,px); alb=mix(vec3(.245,.215,.180),vec3(.375,.335,.285),big)*(1.+(noise(mat2(.80,.60,-.60,.80)*w*3.1)*.5+noise(mat2(.28,.96,-.96,.28)*w*8.3+noise(w*1.7)*3.)*.5-.5)*.45*fine); alb=mix(alb,mix(vec3(.37,.33,.19),vec3(.17,.22,.08),uGrass),.6*smoothstep(.58,.76,noise(w*.028+30.)*.75+noise(w*.4)*.25)); } // cinders and gravel between the tracks of a yard, with weeds
  ${'' /* winter */}
  if(m==37){ vec3 V=normalize(cameraPosition-vW); float f=pow(1.-max(V.y,0.),3.), rip=noise(vW.xz*1.7+vec2(noise(vW.xz*.6)*2.)); alb=mix(vec3(.040,.075,.082),vec3(.30,.38,.43),clamp(f*.7+.10*rip,0.,1.)); } // basins and channels of a listing
  float plow=road>.5?mix(.55,.12,smoothstep(28.5,31.5,float(m))):1.; float sn=uSnow*plow*smoothstep(.2,.75,N.y)*(.72+.28*smoothstep(.2,.7,rough)); if(m==26||m==37||shine>.1) sn*=.15;
  alb=mix(alb,vec3(.86,.88,.92),clamp(sn,0.,1.)); alb*=1.-.34*uWet*(1.-sn)*(road>.5||!veg?1.:.45);
  gGround=1.; vec3 c=lit(alb,N,vW,1.);
  if(uWet>.02&&!veg&&sn<.5){ vec3 V=normalize(cameraPosition-vW); vec3 R=reflect(-V,normalize(N+vec3(noise(vW.xz*.09)-.5,0.,noise(vW.zx*.09+.4)-.5)*.05)); float fr=.03+.6*pow(1.-max(V.y,0.),5.); c+=sky(R)*fr*uWet*(road>.5?1.:.35); }
  if(shine>.01){ vec3 V=normalize(cameraPosition-vW), R=reflect(-V,normalize(vec3((noise(vW.xz*.7)-.5)*.10,1.,(noise(vW.zx*.7+.4)-.5)*.10))); c=mix(c,sky(R)*vec3(.70,.74,.80),shine*(.42+.5*pow(1.-max(V.y,0.),3.))); } // the worn top of a rail mirrors the sky
  ${'' /* street lamps */}
  if(road>.5&&m!=33&&m!=34&&uLamps>.01){
    float sp=m==32?46.:m==31?36.:44.; float a=fract(vAlong/sp)-.5; float sd=m==32?vAcross*.4:vAcross*vW8*.5; float q=exp(-(a*a*sp*sp+sd*sd)/(m==32?260.:120.));
    ${'' /* arterials carry the light; side streets are dim; paths in parks are dark */}
    float far=smoothstep(1.,6.,px), near=mix(mix(q,.09,uLampKinds*uGlow),.03,lightIn(vW.xz)), lum=mix(near,.24,far), k=m==28?0.:m==29?.13:m==30?.56:m==31?.98:m==39?.6:1.;
    // the two upper bits: 0 as ever, 1 no lamps along it, 2 neutral white, 3 sodium (tools/bake/lamps.py)
    float lit4=vInfo<250.?floor(vInfo/64.):0.; if(lit4==1.) k=0.;
    if(m>=30&&m<=32&&vW8>63.4){ if(vW8<63.6){ if(lit4==1.) k=0.; } else { lit4=floor(vAlong+.5); k*=clamp(vInfo/60.,0.,1.); } lum=mix(mix(mix(.3,.09,uLampKinds*uGlow),.03,lightIn(vW.xz)),.24,far); } // where roads meet, from the lit ones to the dark (joins.ts)
    vec3 lc=m==32?vec3(1.,.70,.40):mix(vec3(1.,.62,.30),vec3(1.,.83,.60),smoothstep(.35,.65,noise(vW.xz*.0006+.37)));
    if(lit4==2.) lc=vec3(1.,.90,.74); else if(lit4==3.) lc=vec3(1.,.56,.20);
    emit+=lc*lum*k*uLamps*.8*(alb+.12);
  } else if(uLamps>.01&&(m==27||m==16||m==43||(m==17&&vInfo>63.5&&abs(vInfo-65.)>.5)||m==19||m==20||m==11)) emit+=vec3(1.,.75,.5)*alb*uLamps*(m==19?.22:m==27?(vInfo>63.5&&vInfo<127.5?0.:mod(floor(vInfo+.5),64.)>1.5?.035:.09):.045); // a sidewalk along an unlit street is dark too
  ${'' /* representative traffic: simulated, density follows observed/typical conditions */}
  if(uTrafficOn>.5&&m>=30&&m<=32&&vW8<63.4&&vInfo<250.&&distance(vW.xz,uCars.xy)>=uCars.z){
    float n=max(1.,floor(mod(vInfo,16.)+.5)), one=step(15.5,mod(vInfo,32.)), hw=vW8*.5, lw=(hw*2.-(m==32?2.4:m==31?1.6:2.))/n, d=vAcross*hw+lw*n*.5, ln=floor(d/lw);
    if(ln>=0.&&ln<n){
      float dir=one>.5?1.:(ln>=floor(n*.5)?1.:-1.); /* as the yellow line is painted */ float gone=(m==32?uDrive.z:m==31?uDrive.y:uDrive.x)*(.9+.2*h11(ln+3.)); float gap=m==32?42.:m==31?38.:74.;
      float s=dir*vAlong-gone; float cell=floor(s/gap); float rd=floor(vRoad+.5), thru=step(127.5,rd), r=h21(vec2(cell+ln*17.+rd*61.,floor(vInfo)+7.+rd*3.)); // each piece of road draws its own lot (roads.ts)
      // which way the road runs here, from how the distance along it changes, and so whether this lane leads towards the middle of the city (0,0) or away from it
      vec2 px1=dFdx(vW.xz), py1=dFdy(vW.xz); float det=px1.x*py1.y-px1.y*py1.x; vec2 way=vec2(dFdx(vAlong)*py1.y-dFdy(vAlong)*px1.y,dFdy(vAlong)*px1.x-dFdx(vAlong)*py1.x)/(abs(det)<1e-9?1e-9:det);
      float in1=abs(det)<1e-9?0.:dot(normalize(way+1e-6),-normalize(vW.xz+1e-3))*dir*smoothstep(1500.,5000.,length(vW.xz));
      // a street of homes: two hundred houses make some two thousand trips a day of under a minute each on it, so one or two cars in a whole neighborhood, and hardly any at night. More on the streets that lead through
      float den=m==30?(n>2.5?.3:mix(.02,.2,thru))*uTraffic:clamp(uTraffic*(m==32?.92:.72)*(1.+.4*uLean*in1),0.,.95);
      if(r<den){
        float o=fract(s/gap)*gap-gap*.5+(h11(cell*3.7+ln)-.5)*gap*.4, x=d-(ln+.5)*lw, big=step(.93,h11(cell+9.)); float L=2.2+big*2.4, W=.92+big*.25, come=uCars.z>0.?smoothstep(uCars.z,uCars.z*1.06,distance(vW.xz,uCars.xy)):1.; // they fade in where the models end (live/cars.ts)
#ifndef PLAIN
        float vis=smoothstep(2.6,.9,px)*come; float body=(1.-smoothstep(L-.1,L+px*.6,abs(o)))*(1.-smoothstep(W-.1,W+px*.6,abs(x)));
        float sh=(1.-smoothstep(L,L+.6+px,abs(o+.3)))*(1.-smoothstep(W,W+.6+px,abs(x-.3))); c*=1.-sh*.4*vis;
        vec3 cc=h11(cell*7.3)<.24?vec3(.82):h11(cell*5.1)<.35?vec3(.12,.13,.15):h11(cell*2.9)<.4?vec3(.42,.44,.47):mix(vec3(.36,.07,.06),vec3(.10,.17,.32),step(.5,h11(cell*1.7)));
        float cab=(1.-smoothstep(1.1,1.2,abs(o+.2)))*(1.-smoothstep(.7,.8,abs(x))); cc=mix(cc,vec3(.05,.06,.08),cab*.55); c=mix(c,lit(cc,vec3(0.,1.,0.),vW,1.),body*vis);
#endif
        ${'' /* head and tail lamps */}
        float hl=exp(-pow(max(0.,o-L)/7.,2.)-x*x*.5)*step(L-.3,o); float tl=exp(-pow((o+L)/1.1,2.)-x*x*.9); float gl=max(uLamps,uWet*.35); float k=mix(1.,2.1,smoothstep(1.,5.,px));
        emit+=(vec3(1.,.92,.76)*hl*.8+vec3(1.,.06,.03)*tl*.9)*gl*k*come;
      }
    }
  }
  if(uArea>0.&&(m<29||m>35)){ vec4 k=areaAt(vW.xz,px); float l=dot(c,vec3(.3,.59,.11)); c=mix(c,k.rgb/max(k.a,.001)*(l*2.1+.012),k.a*uArea); }
  if(uGlowOn>.5&&uLamps>.01&&uLampR>0.){ // the lamps too far off to be drawn, all of them from the edge of the map
    float far=mix(1.,smoothstep(uLampR*.4,uLampR*.97,distance(cameraPosition,vW)),uTreesIn); if(far>.002){ vec3 g=texture2D(uCityGlow,(vW.xz-uGlowBox.xy)/uGlowBox.zw).rgb; emit+=g*g*(.5+.7*road)*uLamps*far*1.1; } }
  c+=emit;
  if(uXray>.01){ float g=max(0.,1.-abs(fract(vW.x/200.)-.5)*200./max(px*1.2,.6))*0.; c=mix(c,c*.32+vec3(.012,.018,.026),uXray); }
  // what the plain ground of the far squares lacks fades out toward them
  float small=uMode<.5&&(m==4||(m>=16&&m<=30&&m!=24)||m==35)?1.:0.;
  gl_FragColor=vec4(fog(c,vW,cameraPosition),mix(1.,partOf(vW)*uPart.y,small));
}`;

/** metres: the ground stands less than this above what lies on it at 998 of 1000 places on the streets (measured over twelve tiles of one hilly city) */
const LIFT = 0.8;
/**
 * The whole ground shader takes a Windows driver over five seconds to build, and nothing is drawn before it is there. Without what only shows from near by it takes a quarter of
 * that, so the page opens on this plain one, and changes to the whole one when that is ready (engine.ts). What the plain one leaves out is under `#ifndef PLAIN`: keep it to
 * things too small to see from the opening view, with the colour they have on the whole in the `#else`, or the change will show.
 */
export function plainGround(m: THREE.ShaderMaterial, on: boolean) { if (on === 'PLAIN' in m.defines) return; if (on) m.defines.PLAIN = 1; else delete m.defines.PLAIN; m.needsUpdate = true; }
export function groundMaterial(mode: 'base' | 'overlay' | 'structure' | 'far' | 'faroverlay') {
  const far = mode.startsWith('far'), ov = mode === 'overlay' || mode === 'faroverlay';
  const m = new THREE.ShaderMaterial({
    defines: {}, uniforms: { ...U, uLift: { value: ov ? (far ? 2.5 : LIFT) : 0 }, uLampKinds: mode === 'overlay' ? U.uLampKinds : { value: 0 } /* the pools lie on the ground, so a bridge keeps its pattern, but for the light map, which falls on it too */, uPal: { value: table(col) }, uLotKinds: { value: CITY.stalls ? 1 : 0 }, uEarth: { value: CITY.earthworks ? 1 : 0 }, uTracks: { value: CITY.tracks ? 1 : 0 }, ...cropUniforms, uLawn: lawn, uLots: { value: null }, uHomes: { value: null }, uHasLots: { value: 0 }, uMode: { value: far ? 2 : 0 }, ...partUniforms(), /** how far the single trees of this square have come in */ uTreesIn: { value: 0 }, uFarO: { value: new THREE.Vector2() } },
    vertexShader: VERT, fragmentShader: FRAG, side: mode === 'structure' || mode === 'base' || mode === 'far' ? THREE.DoubleSide : THREE.FrontSide,
  });
  if (mode === 'overlay') { /* mixed with the ground under it, yet drawn with the solid things: before trees, water and glass */ m.blending = THREE.CustomBlending; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; }
  if (ov) { m.depthWrite = false; m.polygonOffset = true; m.polygonOffsetFactor = -1.5; m.polygonOffsetUnits = -6; }
  else if (mode === 'structure') { m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -1600; }
  else { m.polygonOffset = true; m.polygonOffsetFactor = 1; m.polygonOffsetUnits = 4; }
  return m;
}
