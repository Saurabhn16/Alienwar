import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

const BODIES = ["soldier", "arcmantle", "hollowmere", "velocyte", "crystalon", "quadron", "infernix", "testudon", "vorax"] as const;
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
export type BodyName = (typeof BODIES)[number];
export type PropName = (typeof PROPS)[number];
export type SurfaceName = (typeof SURFACES)[number];
export interface Surface { map: THREE.Texture; normalMap: THREE.Texture; armMap: THREE.Texture }

export interface Assets {
  bodies: Record<BodyName, GLTF>;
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
const file = (name: string) => patiently(async () => {
  const reply = await fetch(`/assets/${name}`);
  if (!reply.ok) throw new Error(`${name}: ${reply.status}`);
  return reply.arrayBuffer();
});

async function load(onProgress: (share: number) => void): Promise<Assets> {
  // KTX2 textures are unpacked to whatever format this graphics card supports.
  const probe = new THREE.WebGLRenderer({ canvas: document.createElement("canvas") });
  let ktx2 = new KTX2Loader().detectSupport(probe);
  // The unpacker itself is a download too, and a failed one is remembered by its loader.
  await patiently(() => ktx2.init().catch((e: unknown) => { ktx2.dispose(); ktx2 = new KTX2Loader().detectSupport(probe); throw e; }));
  const reader = new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
  const gltf = { loadAsync: async (name: string) => reader.parseAsync(await file(name), "/assets/") };
  const total = BODIES.length + PROPS.length + SURFACES.length * 3 + 10;
  let done = 0;
  const count = <T,>(p: Promise<T>) => p.then((v) => (onProgress(++done / total), v));
  const all = async <K extends string, V>(names: readonly K[], one: (n: K) => Promise<V>) =>
    Object.fromEntries(await Promise.all(names.map(async (n) => [n, await one(n)]))) as Record<K, V>;
  const texture = async (name: string, color: boolean) => {
    const t = await count(patiently(() => ktx2.loadAsync(`/assets/${name}.ktx2`)));
    t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  };
  try {
    const [bodies, props, surfaces, sky, clouds, roadDamage, model, walls, ground, weapon, kit, ...skyline] = await Promise.all([
      all(BODIES, (n) => count(gltf.loadAsync(`${n}.glb`))),
      all(PROPS, (n) => count(gltf.loadAsync(`${n}.glb`))),
      all(SURFACES, async (n) => {
        const [map, normalMap, armMap] = await Promise.all([texture(`${n}_c`, true), texture(`${n}_n`, false), texture(`${n}_r`, false)]);
        return { map, normalMap, armMap };
      }),
      count(patiently(() => new HDRLoader().loadAsync("/assets/sky.hdr"))), texture("clouds", true), texture("road_damage", true),
      count(gltf.loadAsync("street.glb")), texture("street_ao_walls", false), texture("street_ao_ground", false),
      count(gltf.loadAsync("carbine.glb")), count(gltf.loadAsync("kit.glb")), texture("sky_a", true), texture("sky_f", true),
    ]);
    sky.mapping = clouds.mapping = THREE.EquirectangularReflectionMapping;
    clouds.wrapT = THREE.ClampToEdgeWrapping;
    return (ready = { bodies, props, surfaces, sky, clouds, roadDamage, weapon, kit, skyline, street: { model, walls, ground } });
  } finally {
    ktx2.dispose();
    probe.dispose();
    probe.forceContextLoss();
  }
}
