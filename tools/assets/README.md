# Asset build scripts

These made the files in `client/public/assets`. The game does not need them at run time.
They need `three`, `sharp`, `meshoptimizer`, `ktx2-encoder` and the `@gltf-transform` packages, which are not project dependencies.
They also expect the converted Rocketbox and Poly Haven source files in a working folder; read the paths at the top of each script before running.

- `soldier.mjs <work>`: joins the Rocketbox soldier and its motion clips into one GLB. Only its bones and clips are still used.
- `aliens.mjs <work> <name>`: sculpts an alien (arcmantle, hollowmere, skirr, basaltor, tollgar, kilnback) on the same skeleton.
- `pack.mjs <work> <out> char:NAME | prop:NAME:tris | surf:NAME`: simplifies and compresses (Meshopt, KTX2).
- `operator.mjs <operator.glb> <motion.glb> <out>`: moves the current soldier onto that skeleton and packs its textures into one sheet.
  `<motion.glb>` is the older `soldier.glb`: `git show cf2f212:client/public/assets/soldier.glb`.
- `weapon.mjs <swat.glb> <out>`: the rifle, with a separate magazine.
- `props.mjs <objaverse folder> <out> [name...]`: cars, truck, dumpster, poles, signs and barriers.
- `lib.mjs`: shared by the three above.
- `kit.py` in Blender, then `kit-pack.mjs <build> <out>`: the facade pieces, ruins, rubble, water tank and spire that `client/src/world/kit.ts` puts together, and the skyline pictures.

Never run gltf-transform's `dedup()` on materials here. Textureless materials look identical to it and get merged, and the game finds them by name.
- `quadron.py` in Blender, then `creature-pack.mjs <in> <out>`: the four-armed alien and his clips.
- `infernix.py` in Blender, then `creature-pack.mjs`: the fire alien. It uses `creature_lib.py`, meant for the aliens still to come.
- `crystalon.py` in Blender, then `creature-pack.mjs`: the crystal alien. Shows how to move clips from one creature to another (`Rig.adopt`).
- `velocyte.py` in Blender, then `creature-pack.mjs`: the speed alien. Shows how to animate legs with three segments from the feet up.
- `hollowmere.py` in Blender, then `creature-pack.mjs`: the ghost alien. Shows how to animate a body without legs and cut torn edges into cloth.
- `arcmantle.py` in Blender, then `creature-pack.mjs`: the technology alien. Its clips are written with `motion.py`, which poses any rig from where hands and feet should be.
- `testudon.py` in Blender, then `creature-pack.mjs`: the rolling alien. The game itself pulls the limbs into the shell and turns the ball.
- `drone.py` in Blender, then `drone-pack.mjs`: Arcmantle's drone.
- `ground-pack.mjs`: the broken road and the sky pictures.
- `vorax_shape.py` in Blender, then `vorax.py` (which runs `vorax_motion.py`), then `creature-pack.mjs`: the four-armed bruiser. Shows how to give a body a second pair of arms.
- `tighten.mjs <in.glb> <out.glb>`: run it on `street.glb` and `kit.glb` after packing them. Stores coordinates no finer than can be seen.
