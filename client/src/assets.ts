import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

/** The ones a box gives most often come first: they are fetched in this order while the match is already running. */
const ALIENS = ["hollowmere", "quadron", "velocyte", "crystalon", "infernix", "arcmantle", "testudon", "vorax"] as const;
const PROPS = [
  "covered_car", "concrete_road_barrier_02", "street_lamp_01", "fire_hydrant", "metal_trash_can", "trashbag", "exterior_aircon_unit",
  "old_tyre", "utility_box_01", "rollershutter_door", "modular_fire_escape", "old_military_crate", "Barrel_01", "namaqualand_rocks_01",
  "burnt_car", "vaz_2104", "necro_car", "ural_4320", "dumpster", "utility_pole", "stop_sign", "road_closed", "traffic_cone", "painted_barrier", "blast_wall", "blast_wall_painted", "manhole", "drone",
  "grass_a", "grass_b", "grass_c", "shrub", "branch", "cardboard", "wheel_rim",
] as const;
const SURFACES = [
  "asphalt_02", "concrete_pavement", "concrete_wall_008", "worn_brick_wall", "brick_wall_10", "cracked_concrete_wall",
  "damaged_plaster", "rusty_painted_metal", "rubble",
] as const;
export type AlienBody = (typeof ALIENS)[number];
export type BodyName = AlienBody | "soldier";
export type PropName = (typeof PROPS)[number];
export type SurfaceName = (typeof SURFACES)[number];
export interface Surface { map: THREE.Texture; normalMap: THREE.Texture; armMap: THREE.Texture }

export interface Assets {
  /** The aliens arrive later, see `nextAlien`. */
  bodies: Partial<Record<BodyName, GLTF>> & { soldier: GLTF };
  props: Record<PropName, GLTF>;
  surfaces: Record<SurfaceName, Surface>;
  /** The main street, with the soft shadowing baked for its walls and its ground. */
  street: { model: GLTF; walls: THREE.Texture; ground: THREE.Texture };
  /** Light from the sky, and the sharp picture of it that is looked at. */
  sky: THREE.DataTexture;
  clouds: THREE.Texture;
  /** Cracked and broken road, with holes in between. */
  roadDamage: THREE.Texture;
  /** Facade pieces without textures; they share the street's. */
  kit: GLTF;
  /** Pictures of whole facades, for the skyline. */
  skyline: THREE.Texture[];
  weapon: GLTF;
}

let loading: Promise<Assets> | undefined;
let ready: Assets | undefined;

/** Available once `loadAssets` has finished, which happens before a match is joined. */
export function assets(): Assets {
  if (!ready) throw new Error("assets are not loaded yet");
  return ready;
}

export function loadAssets(onProgress: (share: number) => void = () => {}): Promise<Assets> {
  loading ??= load(onProgress).catch((e) => {
    loading = undefined; // lets the player try again
    throw e;
  });
  return loading;
}

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** One dropped connection takes every download on it down, so each is tried a few times before giving up. */
async function patiently<T>(get: () => Promise<T>): Promise<T> {
  for (const wait of [600, 2000, 5000]) try { return await get(); } catch { await pause(wait); }
  return get();
}
/** Downloaded first and unpacked afterwards: the model loader would only leave out a texture that failed, without saying so. */
const file = (name: string, priority: RequestPriority = "auto") => patiently(async () => {
  // The version lets browsers keep a file for good: a changed file has another address.
  const reply = await fetch(`/assets/${name}?v=${__ASSETS__[name] ?? ""}`, { priority });
  if (!reply.ok) throw new Error(`${name}: ${reply.status}`);
  return reply.arrayBuffer();
});

/**
 * Windows builds a shader for decimal inputs, and builds it again at the first draw if a model brings whole numbers.
 * That froze the picture for a tenth of a second per material, so bone numbers are turned into decimals here.
 */
function decimalBones(model: GLTF): GLTF {
  model.scene.traverse((o) => {
    if (!(o instanceof THREE.SkinnedMesh)) return;
    const g = o.geometry as THREE.BufferGeometry, from = g.attributes.skinIndex, to = new Float32Array(from.count * 4);
    for (let i = 0; i < to.length; i++) to[i] = from.getComponent(i >> 2, i & 3);
    g.setAttribute("skinIndex", new THREE.BufferAttribute(to, 4));
  });
  return model;
}

const wanted = new Set<BodyName>(), missing = new Set<AlienBody>(ALIENS);
let readAlien: ((name: AlienBody) => Promise<GLTF>) | undefined;
/** Puts an alien at the front of the queue, because somebody is about to become it. */
export function want(name: BodyName) { wanted.add(name); }
export const mostUrgent = (names: AlienBody[]) => names.find((n) => wanted.has(n)) ?? names[0];
/** Fetches one more alien, the most urgent first. Undefined when all are here. */
export async function nextAlien(): Promise<AlienBody | undefined> {
  const name = mostUrgent([...missing]);
  if (!name || !readAlien) return;
  const body = await readAlien(name);
  assets().bodies[name] = body;
  missing.delete(name);
  return name;
}
export const loadedAliens = () => ALIENS.filter((n) => !missing.has(n));

/** What the HDR loader makes of a file, without letting it do the download. */
function skyLight(data: ArrayBuffer): THREE.DataTexture {
  const { data: pixels, width, height, type } = new HDRLoader().parse(data), t = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat, type);
  t.colorSpace = THREE.LinearSRGBColorSpace;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.flipY = true;
  t.needsUpdate = true;
  return t;
}

async function load(onProgress: (share: number) => void): Promise<Assets> {
  // Everything is asked for at once, before the slow start of the graphics card and the texture unpacker.
  const models = ["soldier", "carbine", "street", "kit", ...PROPS].map((n) => `${n}.glb`);
  const pictures = ["street_ao_walls", "street_ao_ground", "clouds", "road_damage", "sky_a", "sky_f", ...SURFACES.flatMap((n) => [`${n}_c`, `${n}_n`, `${n}_r`])].map((n) => `${n}.ktx2`);
  const coming = new Map([...models, ...pictures, "sky.hdr"].map((n) => [n, file(n)]));
  for (const p of coming.values()) p.catch(() => {}); // reported where it is used
  // KTX2 textures are unpacked to whatever format this graphics card supports.
  const probe = new THREE.WebGLRenderer({ canvas: document.createElement("canvas") });
  let ktx2 = new KTX2Loader().detectSupport(probe);
  // The unpacker itself is a download too, and a failed one is remembered by its loader.
  await patiently(() => ktx2.init().catch((e: unknown) => { ktx2.dispose(); ktx2 = new KTX2Loader().detectSupport(probe); throw e; }));
  const reader = new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
  const gltf = { loadAsync: async (name: string) => reader.parseAsync(await coming.get(name)!, "/assets/") };
  const total = coming.size;
  let done = 0;
  const count = <T,>(p: Promise<T>) => p.then((v) => (onProgress(++done / total), v));
  const all = async <K extends string, V>(names: readonly K[], one: (n: K) => Promise<V>) =>
    Object.fromEntries(await Promise.all(names.map(async (n) => [n, await one(n)]))) as Record<K, V>;
  const texture = async (name: string, color: boolean) => {
    const t = await count(coming.get(`${name}.ktx2`)!.then((data) => new Promise<THREE.CompressedTexture>((done, failed) => ktx2.parse(data, done, failed))));
    t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  };
  try {
    const [soldier, props, surfaces, sky, clouds, roadDamage, model, walls, ground, weapon, kit, ...skyline] = await Promise.all([
      count(gltf.loadAsync("soldier.glb").then(decimalBones)),
      all(PROPS, (n) => count(gltf.loadAsync(`${n}.glb`))),
      all(SURFACES, async (n) => {
        const [map, normalMap, armMap] = await Promise.all([texture(`${n}_c`, true), texture(`${n}_n`, false), texture(`${n}_r`, false)]);
        return { map, normalMap, armMap };
      }),
      count(coming.get("sky.hdr")!.then(skyLight)), texture("clouds", true), texture("road_damage", true),
      count(gltf.loadAsync("street.glb")), texture("street_ao_walls", false), texture("street_ao_ground", false),
      count(gltf.loadAsync("carbine.glb")), count(gltf.loadAsync("kit.glb")), texture("sky_a", true), texture("sky_f", true),
    ]);
    sky.mapping = clouds.mapping = THREE.EquirectangularReflectionMapping;
    clouds.wrapT = THREE.ClampToEdgeWrapping;
    readAlien = async (name) => decimalBones(await reader.parseAsync(await file(`${name}.glb`, "low"), "/assets/"));
    return (ready = { bodies: { soldier }, props, surfaces, sky, clouds, roadDamage, weapon, kit, skyline, street: { model, walls, ground } });
  } catch (e) {
    ktx2.dispose();
    throw e;
  } finally { // the unpacker stays, for the aliens
    probe.dispose();
    probe.forceContextLoss();
  }
}
