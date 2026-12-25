import * as THREE from "three";
import { assets } from "../assets";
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

/** Adds the transformation front, charge glow and cloak shimmer to a standard material. */
function patch(m: THREE.MeshStandardMaterial, u: BodyUniforms, alien?: Species) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, alien && { uGrain: { value: alien.grain }, uBump: { value: alien.bump }, uSkin: { value: new THREE.Color(alien.glow) } });
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vBody;varying vec3 vRest;")
      .replace("#include <skinning_vertex>", "#include <skinning_vertex>\nvBody=transformed;vRest=position;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_HEAD}${alien ? "uniform float uGrain,uBump;uniform vec3 uSkin;" : ""}`)
      .replace("#include <clipping_planes_fragment>", /* glsl */ `#include <clipping_planes_fragment>
        float front=0.;
        if(uMorph>0.&&uMorph<1.){float d=turnAt(vBody)-(uMorph*1.12-.06);if(${alien ? "d>0." : "d<0."})discard;front=1.-smoothstep(0.,.05,abs(d));}
        else if(${alien ? "uMorph<=0." : "uMorph>=1."})discard;`)
      .replace("#include <emissivemap_fragment>", /* glsl */ `#include <emissivemap_fragment>
        float rim=pow(1.-saturate(dot(normalize(vViewPosition),normal)),2.5);
        totalEmissiveRadiance+=uEdge*(front*3.2+uCharge*(rim*2.6+.35*smoothstep(.55,.8,n3(vBody*9.+vec3(0,-uTime*3.,0)))));
        totalEmissiveRadiance+=uEdge*uCloak*rim*.7;`);
    if (!alien) return;
    s.fragmentShader = s.fragmentShader
      // The alpha channel of the vertex colours marks parts that give off light.
      .replace("#include <color_fragment>", "diffuseColor.rgb*=vColor.rgb;")
      .replace("#include <normal_fragment_maps>", /* glsl */ `#include <normal_fragment_maps>
        {float fade=1.-smoothstep(4.,16.,length(vViewPosition));if(fade>0.){
        vec3 q=vRest*uGrain;float b=n3(q)*.6+n3(q*2.3)*.4;
        vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,normal),r2=cross(normal,sx);float det=dot(sx,r1);
        vec3 g=sign(det)*(dFdx(b)*r1+dFdy(b)*r2)*.022*uBump*fade;normal=normalize(abs(det)*normal-g);}}`)
      .replace("vec3 totalEmissiveRadiance = emissive;", "vec3 totalEmissiveRadiance = emissive+uSkin*vColor.a*uGlow*(1.-uCloak);");
  };
  m.customProgramCacheKey = () => (alien ? "last16-alien" : "last16-human");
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

/** Every body, solid and see-through. Drawing these once uploads their geometry and compiles their shaders. */
export function warmupMeshes(): THREE.Group {
  const group = new THREE.Group();
  for (const [name, gltf] of Object.entries(assets().bodies)) {
    const species = Object.values(SPECIES).find((s) => s.body === name);
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => {
      if (!(o instanceof THREE.SkinnedMesh)) return;
      for (const transparent of [false, true]) {
        const u = bodyUniforms(), source = o.material as THREE.MeshStandardMaterial;
        const material = species ? alienMaterial(species, u) : humanMaterial(source, u, "#fff");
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
