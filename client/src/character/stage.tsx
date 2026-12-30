import { useThree } from "@react-three/fiber";
import { useEffect } from "react";
import * as THREE from "three";
import { loadedAliens, mostUrgent, nextAlien, want, type AlienBody, type BodyName } from "../assets";
import { warmupMeshes } from "./materials";

/** What the scene draws into, and whether it has begun. Shaders depend on the target. */
export const picture: { target: THREE.WebGLRenderTarget | null; running: boolean } = { target: null, running: false };
/** Aliens whose shaders are built and whose textures are on the graphics card. */
const staged = new Set<BodyName>();

/** Whether a body can be shown without a stutter. If not, it is prepared before all others. */
export function onStage(name: BodyName): boolean {
  if (staged.has(name)) return true;
  want(name);
  return false;
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const frame = () => new Promise(requestAnimationFrame);

/** Fetches and prepares the aliens one after another while the match runs, a little in each frame. */
export function Backstage() {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    let over = false;
    const kept: THREE.Group[] = [];
    const prepare = async (name: AlienBody) => {
      const group = warmupMeshes(name);
      kept.push(group);
      while (!picture.running) { await wait(100); if (over) return; }
      for (const mesh of group.children as THREE.SkinnedMesh[]) for (const t of Object.values(mesh.material)) if (t instanceof THREE.Texture) {
        gl.initTexture(t);
        await frame();
        if (over) return;
      }
      const before = gl.getRenderTarget();
      gl.setRenderTarget(picture.target);
      const built = gl.compileAsync(group, camera, scene);
      gl.setRenderTarget(before);
      await Promise.race([built, wait(20_000)]);
      // Drawn without leaving a trace, one part to a frame.
      for (const mesh of [...group.children]) {
        if (over) return;
        const m = (mesh as THREE.Mesh).material as THREE.Material;
        m.colorWrite = m.depthWrite = mesh.castShadow = false;
        scene.add(mesh);
        await frame();
        await frame();
        scene.remove(mesh);
        group.add(mesh);
      }
      staged.add(name);
    };
    (async () => {
      let again = loadedAliens(); // already here from an earlier match
      while (!over) try {
        const here = mostUrgent(again), name = here ?? await nextAlien();
        if (!name) return;
        again = again.filter((n) => n !== here);
        if (!over) await prepare(name);
      } catch { await wait(4000); } // connection lost: carry on when it is back
    })();
    return () => {
      over = true;
      staged.clear();
      // Kept until now: disposing of a material throws away its compiled shader.
      for (const g of kept) for (const o of g.children) ((o as THREE.Mesh).material as THREE.Material).dispose();
    };
  }, [gl, scene, camera]);
  return null;
}
