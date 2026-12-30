import * as THREE from "three";
import { assets, type BodyName } from "../assets";
import { SPECIES, type Species } from "./species";

/** Shared by every material on one avatar, so a change is a single write. */
export interface BodyUniforms {
  /** 0 human, 1 alien. */
  uMorph: { value: number };
  /** Energy gathering on the body before it changes. */
  uCharge: { value: number };
  uCloak: { value: number };
  uGlow: { value: number };
  uEdge: { value: THREE.Color };
  uSpread: { value: number };
  uTime: { value: number };
}
export const bodyUniforms = (): BodyUniforms => ({
  uMorph: { value: 0 }, uCharge: { value: 0 }, uCloak: { value: 0 }, uGlow: { value: 1 },
  uEdge: { value: new THREE.Color("#ffffff") }, uSpread: { value: 0 }, uTime: { value: 0 },
});

const NOISE = /* glsl */ `
float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
  mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
`;
const FRAGMENT_HEAD = /* glsl */ `
uniform float uMorph,uCharge,uCloak,uGlow,uSpread,uTime;uniform vec3 uEdge;varying vec3 vBody;varying vec3 vRest;
${NOISE}
/* Order in which each point of the body changes, 0 to 1. */
float turnAt(vec3 p){
 float up=clamp(p.y/2.,0.,1.),t=0.;
 if(uSpread<.5){float a=abs(n3(p*5.+uTime*.6)-.5)*2.;t=a*.65+abs(p.y-1.2)*.3;}
 else if(uSpread<1.5)t=up*.75+n3(p*4.+vec3(0,-uTime*.8,0))*.3-.03;
 else if(uSpread<2.5)t=(1.-(p.z+.4)/.8)*.35+n3(vec3(p.x*4.,p.y*26.,p.z*1.5))*.6;
 else t=length(p-vec3(0,1.25,.1))*.5+h3(floor(p*11.))*.42;
 return clamp(t,0.,1.);
}`;

/** Light running under an alien's skin. uVein: pattern size, line width, and 0 for cracks or 1 for ripples. */
const VEINS = /* glsl */ `
uniform float uGrain,uBump,uRim;uniform vec3 uSkin,uVein;varying vec2 vPart;
vec3 h33(vec3 p){return fract(sin(vec3(dot(p,vec3(127.1,311.7,74.7)),dot(p,vec3(269.5,183.3,246.1)),dot(p,vec3(113.5,271.9,124.6))))*43758.5453);}
float veins(vec3 p){
 float d;
 if(uVein.z>.5)d=abs(fract(p.y*uVein.x+n3(p*vec3(9.,4.,9.))*2.6)-.5)*2.;
 else{
  vec3 q=p*uVein.x+(n3(p*22.)-.5)*.35,c=floor(q);float a=9.,b=9.;
  for(int i=-1;i<2;i++)for(int j=-1;j<2;j++)for(int k=-1;k<2;k++){vec3 o=c+vec3(i,j,k);float l=length(o+h33(o)-q);if(l<a){b=a;a=l;}else if(l<b)b=l;}
  d=b-a;
 }
 float w=fwidth(d);
 return (1.-smoothstep(uVein.y-w,uVein.y+w,d))+.22*exp(-d*7.);
}`;

/** Adds the transformation front, charge glow and cloak shimmer to a standard material. */
function patch(m: THREE.MeshStandardMaterial, u: BodyUniforms, alien?: Species, arrives = !!alien) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, alien && { uGrain: { value: alien.grain }, uBump: { value: alien.bump }, uSkin: { value: new THREE.Color(alien.glow) }, uVein: { value: new THREE.Vector3(...alien.vein) }, uRim: { value: alien.rim } });
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vBody;varying vec3 vRest;${alien ? "varying vec2 vPart;" : ""}`)
      .replace("#include <skinning_vertex>", "#include <skinning_vertex>\nvBody=transformed;vRest=position;" + (alien ? "vPart=uv;" : ""));
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_HEAD}${alien ? VEINS : ""}`)
      .replace("#include <clipping_planes_fragment>", /* glsl */ `#include <clipping_planes_fragment>
        float front=0.;
        if(uMorph>0.&&uMorph<1.){float d=turnAt(vBody)-(uMorph*1.12-.06);if(${arrives ? "d>0." : "d<0."})discard;front=1.-smoothstep(0.,.05,abs(d));}
        else if(${arrives ? "uMorph<=0." : "uMorph>=1."})discard;`)
      .replace("#include <emissivemap_fragment>", /* glsl */ `#include <emissivemap_fragment>
        float rim=pow(1.-saturate(dot(normalize(vViewPosition),normal)),2.5);
        ${arrives && !alien ? "totalEmissiveRadiance*=.42*uGlow*(1.-uCloak);" : ""}
        totalEmissiveRadiance+=uEdge*(front*3.2+uCharge*(rim*2.6+.35*smoothstep(.55,.8,n3(vBody*9.+vec3(0,-uTime*3.,0)))));
        totalEmissiveRadiance+=uEdge*uCloak*rim*.7;${alien ? "totalEmissiveRadiance+=uSkin*rim*uRim*(1.-uCloak);" : ""}`);
    if (!alien) return;
    s.fragmentShader = s.fragmentShader
      // The alpha channel of the vertex colours marks parts that give off light.
      .replace("#include <color_fragment>", "diffuseColor.rgb*=vColor.rgb;")
      .replace("#include <normal_fragment_maps>", /* glsl */ `#include <normal_fragment_maps>
        {float fade=1.-smoothstep(4.,16.,length(vViewPosition));if(fade>0.){
        vec3 q=vRest*uGrain;float b=n3(q)*.6+n3(q*2.3)*.4;
        vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,normal),r2=cross(normal,sx);float det=dot(sx,r1);
        vec3 g=sign(det)*(dFdx(b)*r1+dFdy(b)*r2)*.022*uBump*fade*(1.-min(1.,vPart.x*1.3));normal=normalize(abs(det)*normal-g);}}`)
      .replace("vec3 totalEmissiveRadiance = emissive;", /* glsl */ `vec3 totalEmissiveRadiance = emissive+uSkin*vColor.a*uGlow*(1.-uCloak);
        if(vPart.y>.02)totalEmissiveRadiance+=uSkin*veins(vRest)*smoothstep(.02,.8,vPart.y)*smoothstep(.34,.7,n3(vRest*5.5+3.))*(.3+1.1*n3(vRest*4.+vec3(0,-uTime*.9,0)))*uGlow*.55*(1.-uCloak);`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(roughness,.16,vPart.x);");
  };
  m.customProgramCacheKey = () => (alien ? "last16-alien" : arrives ? "last16-creature" : "last16-human");
}

/** Seen by the sun but not by the player: his own body in first person, which still throws its shadow. */
export const SHADOW_ONLY = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
const LIMB = /arm|hand|finger|leg|thigh|calf|foot|toe|tail|hips|pelvis/i;
const limbs = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

/** What a player sees of his own body: arms, legs and tail, without the trunk and head that he looks out of. */
export function limbsOf(mesh: THREE.SkinnedMesh): THREE.SkinnedMesh {
  let g = limbs.get(mesh.geometry);
  if (!g) {
    const { skinIndex, skinWeight } = mesh.geometry.attributes, from = mesh.geometry.index!, keep: number[] = [];
    const limb = mesh.skeleton.bones.map((b) => LIMB.test(b.name)), owned = (i: number) => {
      let sum = 0;
      for (let k = 0; k < 4; k++) if (limb[skinIndex.getComponent(i, k)]) sum += skinWeight.getComponent(i, k);
      return sum > 0.5;
    };
    for (let i = 0; i < from.count; i += 3) {
      const t = [from.getX(i), from.getX(i + 1), from.getX(i + 2)];
      if (t.every(owned)) keep.push(...t);
    }
    g = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(mesh.geometry.attributes)) g.setAttribute(name, attribute);
    g.setIndex(keep);
    limbs.set(mesh.geometry, g);
  }
  const out = new THREE.SkinnedMesh(g, mesh.material);
  out.bind(mesh.skeleton, mesh.bindMatrix);
  out.position.copy(mesh.position);
  out.quaternion.copy(mesh.quaternion);
  out.scale.copy(mesh.scale);
  out.frustumCulled = false;
  out.receiveShadow = true;
  out.visible = false;
  return out;
}

export function humanMaterial(source: THREE.MeshStandardMaterial, u: BodyUniforms, tint: string) {
  const m = source.clone();
  if (!/head/.test(source.name)) m.color.set(tint);
  m.envMapIntensity = 0.9;
  patch(m, u);
  return m;
}

export function alienMaterial(s: Species, u: BodyUniforms) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: s.roughness, metalness: s.metalness });
  m.color.setScalar(s.shade ?? 1);
  patch(m, u, s);
  return m;
}

/** A creature that brings its own textures. Its core and eyes give off light. */
export function creatureMaterial(source: THREE.MeshStandardMaterial, u: BodyUniforms) {
  const m = source.clone();
  m.envMapIntensity = 0.55;
  // As painted it is too clean for this city; the plates more so than the skin.
  m.color.set(/bone/.test(source.name) ? "#a89e90" : /quadron/.test(source.name) ? "#b8a09a" : "#ffffff");
  if (m.emissiveMap) m.emissiveIntensity = /velocyte|hollowmere/.test(source.name) ? 0.85 : 1.35; // lava in the seams, or lines of light
  if (/crystal$/.test(source.name)) { m.color.set("#7f9c9e"); m.envMapIntensity = 1.3; m.emissiveIntensity = 0.16; m.metalness = 0.25; m.metalnessMap = null; }
  if (/core/.test(source.name)) { m.color.set("#0c1402"); m.emissive.set("#a8ff1e"); m.emissiveIntensity = 1.35; }
  if (/light$/.test(source.name)) { m.color.set("#05070c"); m.emissive.set("#9cc0ff"); m.emissiveIntensity = 1.5; }
  if (/vorax_hide/.test(source.name)) { m.color.set("#a39aa6"); m.emissiveIntensity = 0.95; }
  if (/vorax_bone/.test(source.name)) m.color.set("#a9a8ab");
  if (/vorax_glow/.test(source.name)) { m.color.set("#120620"); m.emissive.set("#a45cff"); m.emissiveIntensity = 1.9; }
  if (/arcmantle_(light|coil)/.test(source.name)) { m.emissive.set("#ff9a2e"); m.emissiveIntensity = /coil/.test(source.name) ? 0.5 : 1.2; }
  if (/hollowmere/.test(source.name)) { m.side = THREE.DoubleSide; }
  m.forceSinglePass = true; // two passes would need a shader more for each
  patch(m, u, undefined, true);
  return m;
}

/** One body. Drawing these once uploads its geometry and compiles its shaders. Only Hollowmere is ever see-through. */
export function warmupMeshes(name: BodyName): THREE.Group {
  const group = new THREE.Group(), gltf = assets().bodies[name]!;
  {
    const species = Object.values(SPECIES).find((s) => s.body === name);
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => {
      if (!(o instanceof THREE.SkinnedMesh)) return;
      for (const transparent of name === "hollowmere" ? [false, true] : [false]) {
        const u = bodyUniforms(), source = o.material as THREE.MeshStandardMaterial;
        const material = species?.creature ? creatureMaterial(source, u) : species ? alienMaterial(species, u) : humanMaterial(source, u, "#fff");
        material.transparent = transparent;
        const mesh = new THREE.SkinnedMesh(o.geometry, material);
        mesh.bind(o.skeleton, o.bindMatrix);
        mesh.castShadow = !transparent;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        group.add(mesh);
      }
    });
  }
  return group;
}
