import * as THREE from "three";
import { assets, type SurfaceName } from "../assets";
import { material, random, TILE, type MaterialName } from "./builder";

/** The part of the ground that has its own baked shading and standing water. */
const PATCH = { x0: -35, x1: 35, z0: -45, z1: -10 };
export const onMainStreet = (x: number, z: number) => x >= PATCH.x0 && x < PATCH.x1 && z >= PATCH.z0 && z < PATCH.z1;

const NOISE = /* glsl */ `varying vec3 vPlace;uniform sampler2D noiseMap;
float n2(vec2 p){return texture2D(noiseMap,p/32.).r;}
float f2(vec2 p){return texture2D(noiseMap,p/32.).g;}`;

/** Smooth noise (red) and three octaves of it (green), repeating every 32 units. Looking it up is far cheaper than working it out per pixel. */
const noiseMap = (() => {
  const size = 512, cells = 32, r = random(77), data = new Uint16Array(size * size * 2), half = THREE.DataUtils.toHalfFloat;
  const lattice = (n: number) => {
    const v = Float32Array.from({ length: n * n }, () => r()), at = (x: number, y: number) => v[(y % n) * n + (x % n)];
    return (x: number, y: number) => {
      const i = Math.floor(x), j = Math.floor(y), u = x - i, w = y - j, a = u * u * (3 - 2 * u), b = w * w * (3 - 2 * w);
      return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
    };
  };
  const one = lattice(cells), two = lattice(cells * 2), five = lattice(cells * 5);
  for (let y = 0, k = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x / size) * cells, w = (y / size) * cells, n = one(u, w);
    data[k++] = half(n);
    data[k++] = half(n * 0.55 + two(u * 2, w * 2) * 0.3 + five(u * 5, w * 5) * 0.15);
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGFormat, THREE.HalfFloatType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
})();

/** Adds weathering that depends on where in the street a point is. `colour` and `rough` are GLSL statements. */
function weather<T extends THREE.MeshStandardMaterial>(m: T, key: string, colour: string, rough = ""): T {
  const wet = key.startsWith("ground");
  m.onBeforeCompile = (s) => {
    s.uniforms.noiseMap = { value: noiseMap };
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vPlace;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvPlace=(modelMatrix*vec4(position,1.)).xyz;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\n${NOISE}`)
      .replace("#include <map_fragment>", `#include <map_fragment>\n{${colour}}`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\n{${rough}}`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${wet ? "normal=normalize(mix(normal,nonPerturbedNormal,wetAt()*.96));" : ""}`);
    if (wet) s.fragmentShader = s.fragmentShader.replace("void main() {", `float puddle=-1.,wetness;
/* Asked for by three parts of the shader, worked out once. */
float wetAt(){if(puddle>=0.)return wetness;puddle=f2(vPlace.xz*.33+4.);float n=puddle,k=${m.aoMap ? "texture2D(aoMap,vAoMapUv).r" : "1."};wetness=smoothstep(.655,.685,n)*smoothstep(.3,.6,k);return wetness;}\nvoid main() {`);
  };
  m.customProgramCacheKey = () => `street-${key}`;
  return m;
}

/** Every plaster block has its own faded paint; the kit only comes in terracotta. */
const PAINT = `float lum=dot(diffuseColor.rgb,vec3(.3,.55,.15))*2.1;
vec3 paint=vPlace.z<-26.?(vPlace.x<-17.?vec3(.60,.57,.49):vec3(.50,.36,.27)):(vPlace.x<3.?vec3(.40,.44,.42):vec3(.62,.50,.35));
float bare=smoothstep(.60,.66,f2(vec2(vPlace.x+vPlace.z,vPlace.y)*.42+31.)+n2(vec2(vPlace.x+vPlace.z,vPlace.y)*9.)*.05);
diffuseColor.rgb=lum*mix(paint,vec3(.36,.34,.31),bare);`;

/** Soot under ledges and in corners, rain streaks, and damp rising from the pavement. */
const grime = (baked: boolean) => `float k=${baked ? "texture2D(aoMap,vAoMapUv).r" : ".8"},s=n2(vec2((vPlace.x+vPlace.z)*2.6,vPlace.y*.16)),b=f2(vec2(vPlace.x+vPlace.z,vPlace.y)*.5);
float dirt=clamp((1.-k)*.95+smoothstep(.5,.9,s)*.42+smoothstep(.48,.75,b)*.34+(1.-smoothstep(0.,1.5,vPlace.y+b))*.4,0.,1.);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.333))),.22);diffuseColor.rgb*=mix(vec3(1.),vec3(.27,.25,.225),dirt);`;

const flat = (color: string, roughness: number, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });

function dress(source: THREE.MeshStandardMaterial): THREE.Material {
  const name = source.name, { walls } = assets().street;
  if (name === "dark") return flat("#0b0b0b", 1);
  if (name === "wood") return flat("#4d443a", 0.95);
  if (name === "cloth") return Object.assign(flat("#6d675b", 1), { side: THREE.DoubleSide });
  if (name === "rust") return flat("#3c2115", 0.9, 0.3);
  if (/glass/.test(name)) return weather(Object.assign(flat("#1b2123", 0.08, 0.2), { envMapIntensity: 1.6 }), "glass", "float d=f2(vPlace.xy*1.3+vPlace.z);diffuseColor.rgb+=vec3(.13,.125,.11)*smoothstep(.35,.8,d);", "roughnessFactor=mix(.06,.75,smoothstep(.45,.8,f2(vPlace.xy*1.3+vPlace.z)));");
  const m = name.startsWith("surf:") ? (material(name.slice(5) as SurfaceName) as THREE.MeshStandardMaterial) : source.clone();
  m.vertexColors = false;
  if (!/plaster|_brick$|brick_wall|trim|garage|surf:/.test(name)) return weather(m, "frame", grime(false));
  // Broken pieces are too small for the baked map, which would only blacken them.
  if (/rubble|brick_wall|concrete_wall/.test(name)) {
    m.flatShading = true;
    return weather(m, "rubble", "diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.333)))*vec3(1.05,1.,.94),.6);" + grime(false));
  }
  m.aoMap = walls;
  m.aoMap.channel = 1;
  m.aoMapIntensity = 1;
  if (/apartments_facade_plaster/.test(name)) return weather(m, "plaster", PAINT + grime(true));
  return weather(m, "wall", grime(true));
}

function ground(): THREE.Mesh {
  const { x0, x1, z0, z1 } = PATCH, g = new THREE.BufferGeometry(), t = TILE.asphalt_02;
  const corners = [[x0, z1], [x1, z1], [x1, z0], [x0, z0]];
  g.setAttribute("position", new THREE.Float32BufferAttribute(corners.flatMap(([x, z]) => [x, 0, z]), 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(corners.flatMap(() => [0, 1, 0]), 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(corners.flatMap(([x, z]) => [x / t, z / t]), 2));
  g.setAttribute("uv1", new THREE.Float32BufferAttribute(corners.flatMap(([x, z]) => [(x - x0) / (x1 - x0), (z - z0) / (z1 - z0)]), 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const m = material("asphalt_02") as THREE.MeshStandardMaterial;
  m.vertexColors = false;
  m.aoMap = assets().street.ground;
  m.aoMap.channel = 1;
  const mesh = new THREE.Mesh(g, tarmac(m, "ground"));
  mesh.receiveShadow = true;
  return mesh;
}

/** Stains, damp and puddles on a road. They follow the place, so the road is seamless across meshes. */
function tarmac(m: THREE.MeshStandardMaterial, key: string) {
  return weather(m, key,
    `float k=${m.aoMap ? "texture2D(aoMap,vAoMapUv).r" : "1."},p=f2(vPlace.xz*.21),q=f2(vPlace.xz*1.1+9.),w=wetAt();
     diffuseColor.rgb*=mix(.62,1.06,p)*mix(.55,1.,smoothstep(.1,.8,k));diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.9,.8,.66)+vec3(.018,.014,.008),smoothstep(.5,.75,q)*.8);
     float damp=smoothstep(.56,.67,puddle);diffuseColor.rgb*=1.-.42*damp;diffuseColor.rgb*=1.-.45*w;`,
    "float w=wetAt();roughnessFactor=mix(roughnessFactor*mix(1.,.72,smoothstep(.56,.67,puddle)),.045,w);");
}

/** The city outside the main street: the same weathering, without baked shadows. */
export function cityMaterial(name: MaterialName): THREE.Material {
  const m = material(name) as THREE.MeshStandardMaterial;
  if (name === "asphalt_02") return tarmac(m, "ground-open");
  return m.map ? weather(m, "open", grime(false)) : m;
}

/** Materials of the facade kit when it is put together at run time. Vertex colours carry each building's own paint. */
export function kitMaterial(name: string): THREE.Material {
  if (/^(dark|wood|cloth|rust)$/.test(name) || /glass/.test(name)) return dress({ name } as THREE.MeshStandardMaterial);
  if (name === "hull") return Object.assign(material("rusty_painted_metal") as THREE.MeshStandardMaterial, { metalness: 0.75, side: THREE.DoubleSide });
  if (name.startsWith("surf:")) return cityMaterial(name.slice(5) as MaterialName);
  let source: THREE.MeshStandardMaterial | undefined;
  assets().street.model.scene.traverse((o) => { if (o instanceof THREE.Mesh && o.material.name === name) source = o.material; });
  if (!source) throw new Error(`the street has no material ${name}`);
  const m = source.clone();
  m.vertexColors = true;
  if (!/plaster/.test(name)) return weather(m, "kit", grime(false));
  // The kit only comes in terracotta; keep its light and shade, and let the paint wear off in patches.
  return weather(m, "kit-plaster", `diffuseColor.rgb=vec3(dot(diffuseColor.rgb,vec3(.3,.55,.15))*2.1)*mix(vec3(1.),vec3(.72,.74,.78),smoothstep(.60,.66,f2(vec2(vPlace.x+vPlace.z,vPlace.y)*.42+31.)+n2(vec2(vPlace.x+vPlace.z,vPlace.y)*9.)*.05));` + grime(false));
}

/** Window frames and mouldings are dense and lie almost flat on the wall, so their shadows cost much and show little. */
export const castsShadow = (material: string) => !/glass|cloth|dark|objects|windows|trim_01|garage|doors/.test(material);

/** Cuts a mesh into 15 m lengths of street that share their points, so that lengths out of view are not drawn. */
function sections(g: THREE.BufferGeometry, m: THREE.Matrix4): THREE.BufferGeometry[] {
  const { position } = g.attributes, index = g.index!, lists = new Map<number, number[]>(), v = new THREE.Vector3();
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), at = Math.floor(v.fromBufferAttribute(position, a).applyMatrix4(m).x / 15) * 2 + (v.z < -25.5 ? 1 : 0);
    (lists.get(at) ?? lists.set(at, []).get(at)!).push(a, index.getX(i + 1), index.getX(i + 2));
  }
  return [...lists.values()].map((list) => {
    const part = new THREE.BufferGeometry(), box = new THREE.Box3();
    for (const [name, attribute] of Object.entries(g.attributes)) part.setAttribute(name, attribute);
    part.setIndex(list);
    for (const i of list) box.expandByPoint(v.fromBufferAttribute(position, i));
    part.boundingBox = box;
    part.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    return part;
  });
}

/** Terraces, pavements and rubble made in Blender, plus the road between them. */
export function mainStreet(): THREE.Group {
  const group = new THREE.Group(), scene = assets().street.model.scene;
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const name = (o.material as THREE.Material).name, dressed = dress(o.material as THREE.MeshStandardMaterial);
    for (const part of sections(o.geometry, o.matrixWorld)) {
      const mesh = new THREE.Mesh(part, dressed);
      // Positions are stored compressed, so the object is moved rather than its vertices.
      mesh.applyMatrix4(o.matrixWorld);
      mesh.castShadow = castsShadow(name) && !name.startsWith("surf:");
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  });
  group.add(ground());
  return group;
}
