# Asset build scripts

These made the files in `client/public/assets`. The game does not need them at run time.
They need `three`, `sharp`, `meshoptimizer`, `ktx2-encoder` and the `@gltf-transform` packages, which are not project dependencies.
They also expect the converted Rocketbox and Poly Haven source files in a working folder; read the paths at the top of each script before running.

- `soldier.mjs <work>`: joins the Rocketbox soldier and its motion clips into one GLB.
- `aliens.mjs <work> <name>`: sculpts an alien (arcmantle, hollowmere, skirr, basaltor, tollgar, kilnback) on the same skeleton.
- `pack.mjs <work> <out> char:NAME | prop:NAME:tris | surf:NAME`: simplifies and compresses (Meshopt, KTX2).
