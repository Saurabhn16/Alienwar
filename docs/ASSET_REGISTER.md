# Asset register

One row per outside asset. "In game" means it was imported and checked in the running game, not just downloaded.
Downloads live outside the repository, in `E:\ben10-assets`.

## Phase 1

| Asset | Source | Author | Licence | Triangles as downloaded | Download | Status |
|---|---|---|---|---|---|---|
| Modular Urban Apartments Facade | https://polyhaven.com/a/modular_urban_apartments_facade | James Ray Cock | CC0 1.0 | 118,215 | 40 MB, 2K textures | In game, part of `street.glb` |
| Modular Factory Facade | https://polyhaven.com/a/modular_factory_facade | James Ray Cock | CC0 1.0 | 175,014 | 48 MB, 2K textures | In game, part of `street.glb` |
| Modular Chainlink Fence | https://polyhaven.com/a/modular_chainlink_fence | James Ray Cock, Amal Kumar | CC0 1.0 | 89,232 | 16 MB | Downloaded, not used |
| Concrete Road Barrier | https://polyhaven.com/a/concrete_road_barrier | Amal Kumar | CC0 1.0 | 80,776 | 11 MB | Downloaded, not used |
| Water Manhole Cover | https://polyhaven.com/a/water_manhole_cover | see source page | CC0 1.0 | 6,301 | 1K textures | In game, `manhole.glb`, 1,001 triangles, 259 KB |
| Scythian Tombs, pure sky | https://polyhaven.com/a/scythian_tombs_puresky | Poly Haven, see source page | CC0 1.0 | - | 1K textures | In game, `sky.hdr` (1269 KB, light) and `clouds.ktx2` (627 KB, picture) |
| Grass Medium 02 | https://polyhaven.com/a/grass_medium_02 | Poly Haven, see source page | CC0 1.0 | 7,842 | 1K textures | In game, `grass_a/b/c.glb`, 250, 200 and 280 triangles, about 96 KB each |
| Shrub 02 | https://polyhaven.com/a/shrub_02 | Poly Haven, see source page | CC0 1.0 | 27,254 | 1K textures | In game, `shrub.glb`, 1,500 triangles, 199 KB |
| Dry Branches Medium 01 | https://polyhaven.com/a/dry_branches_medium_01 | Poly Haven, see source page | CC0 1.0 | 16,803 | 1K textures | In game, `branch.glb`, 500 triangles, 81 KB |
| Cardboard Box 01 | https://polyhaven.com/a/cardboard_box_01 | Poly Haven, see source page | CC0 1.0 | 16,952 | 1K textures | In game, `cardboard.glb`, 500 triangles, 205 KB |
| Rusted Wheel Rim 01 | https://polyhaven.com/a/rusted_wheel_rim_01 | Poly Haven, see source page | CC0 1.0 | 16,440 | 1K textures | In game, `wheel_rim.glb`, 1,126 triangles, 82 KB |
| Asphalt Damage 001 | https://ambientcg.com/view?id=AsphaltDamage001 | ambientCG | CC0 1.0 | - | 1K textures | In game, `road_damage.ktx2`, 223 KB |
| Abandoned Slipway (sky) | https://polyhaven.com/a/abandoned_slipway | see source page | CC0 1.0 | - | 6.4 MB | Downloaded, not used |
| Troll | https://sketchfab.com/3d-models/59e679e0da5c4906935b8841aefe6dc0 | Timsblends | CC Attribution | 23,066 faces, 12 clips (site figures, unchecked) | - | **Not downloaded: needs a Sketchfab login** |

The troll's author asks to be credited and to be told the name of the project. That message is still to be sent by the project owner.

### Files made from them

| File | Triangles | Size | Made by |
|---|---|---|---|
| `client/public/assets/street.glb` | 230,264 | 10.3 MB | `tools/assets/street.py`, then `tools/assets/street-pack.mjs` and `tighten.mjs` |
| `client/public/assets/street_ao_walls.ktx2` | - | 765 KB | baked in Blender 5.3.1 |
| `client/public/assets/street_ao_ground.ktx2` | - | 293 KB | baked in Blender 5.3.1 |

| `client/public/assets/kit.glb` | 46 pieces: 92,979+ near, 24,254+ far | 3,507 KB | `tools/assets/kit.py`, then `kit-pack.mjs` and `tighten.mjs`. No textures: it uses the ones in `street.glb` |
| `client/public/assets/sky_a.ktx2`, `sky_f.ktx2` | - | 154 KB, 209 KB | pictures of both kits, rendered in Blender by `kit.py` |

The spire, water tank, rubble and broken walls in `kit.glb` are original work.
Neither facade kit has a rig or animation. Textures ship at 1024 x 1024.

## Soldier, rifle and street props

All are **CC Attribution**: the authors must stay credited in `client/public/assets/CREDITS.txt`.
Licences were read from each Sketchfab page's data on 2026-12-29. The files came from the public Objaverse mirror
(https://huggingface.co/datasets/allenai/objaverse), which holds textures at 1024 x 1024 at most and needs no login.

| Use | Model | Author | Source | Triangles, original | File | Triangles, in game | Texture | Size | Rig and clips |
|---|---|---|---|---|---|---|---|---|---|
| Soldier | FSB Operator | SpatialNeglect | https://sketchfab.com/3d-models/43a561e941704eefb1ab0614be4f0049 | 114,346 | `soldier.glb` | 22,367 near, 5,783 far | 2048 | 1,757 KB | Yes, 1 clip; now on the game's skeleton with its 4 motion capture clips |
| Rifle | M4A1 by bobeer, inside S.W.A.T. Operator | bobeer; SpatialNeglect | https://sketchfab.com/3d-models/9e82fabf26194896b5ad4a364d864eab | about 60,000 | `carbine.glb` | 14,593 near, 1,877 far, magazine 780 | 2048 x 1024 | 1,315 KB | No |
| Burnt car | Burnt Out Car | Dodge | https://sketchfab.com/3d-models/302b06d2004d406290b2ff8347be3a8d | 183,294 | `burnt_car.glb` | 19,067 | 1024 | 685 KB | No |
| Estate car | VAZ-2104 FREE | sMoKi | https://sketchfab.com/3d-models/ba563a31b4754a66a5f0e7f893145922 | 27,431 | `vaz_2104.glb` | 11,034 | 1024 | 1,938 KB | No |
| Saloon wreck | Post-Soviet Necro-car | o4kas | https://sketchfab.com/3d-models/ca52dbab4c2a42918a3caa55cef55596 | 32,704 | `necro_car.glb` | 12,990 | 512 | 1,088 KB | No |
| Army truck | Ural 4320 | Brout | https://sketchfab.com/3d-models/f953c51a5dbc4a15949f4dcc0905c4e8 | 8,492 | `ural_4320.glb` | 8,492 | 1024 | 339 KB | No |
| Dumpster | Dumpster (Old and weathered) | thethieme | https://sketchfab.com/3d-models/15e01b41d44f412a842cf393d4eb73ca | 2,476 | `dumpster.glb` | 2,476 | 1024 | 614 KB | No |
| Utility pole | Telephone Poles | Caboose3d | https://sketchfab.com/3d-models/a76b68b838424a89b7db8a38f4c3d546 | 5,316 | `utility_pole.glb` | 2,598 | 512 | 326 KB | No |
| Stop sign | Rusty Stop Sign | Yanez Designs | https://sketchfab.com/3d-models/2225bb40891b4ed083a75bd17e447dd0 | 5,576 | `stop_sign.glb` | 1,802 | 512 | 607 KB | No |
| Road closed sign | ROAD CLOSED SIGN | 3x1S7 | https://sketchfab.com/3d-models/0b8e907e8508406e8560a7adf495d1de | 4,802 | `road_closed.glb` | 4,802 | 512 | 240 KB | No |
| Cones, painted barrier, boundary wall | Barrier & Traffic Cone Pack | Sabri Ayeş | https://sketchfab.com/3d-models/23c4dfca76a24bf0b21894847867af2a | 9,608 | `traffic_cone.glb, painted_barrier.glb, blast_wall.glb, blast_wall_painted.glb` | 264; 684; 260; 260 | 256; 512; 512; 512 | 36 KB; 197 KB; 189 KB; 191 KB | No |
| Quadron | Troll | SJunior3d | https://sketchfab.com/3d-models/bceb1cb47186457c8571a23e6aff1b8e | 10,467 | `quadron.glb` | 16,725 near, 5,017 far | 1024 | 3,115 KB | Yes: 97 bones, 13 clips (8 from the source, 5 new) |
| Infernix | Dantalion | Zhedo | https://sketchfab.com/3d-models/6ee7ff10c2e44e1abb6b05eb2da36200 | 16,602 | `infernix.glb` | 10,812 near, 3,458 far | 1024 | 1,835 KB | Yes: 48 bones, 12 clips (8 from the source, 4 new) |
| Crystalon, body | lava monster | Satwik.Bandi | https://sketchfab.com/3d-models/2e2a1eac6f834857af5347a0662b075d | 46,760 | `crystalon.glb` | 11,563 near, 4,689 far | 1024 | 1,724 KB | Yes: 40 bones |
| Crystalon, motion | Low-poly orc | Riltariki | https://sketchfab.com/3d-models/62f1637181cb4f6aa38897f5b7ab5edf | 21,590 | clips only, in `crystalon.glb` | - | - | - | 11 clips (8 from the source, moved to the other skeleton; 3 new) |
| Velocyte | Lizardman | DJMaesen | https://sketchfab.com/3d-models/a710eb3eaeab4200a2ff83abc9b0c4db | 6,582 | `velocyte.glb` | 14,216 near, 4,549 far | 1024 | 1,279 KB | Yes: 48 bones; all 11 clips are new |
| Hollowmere | Lich | Spinnee | https://sketchfab.com/3d-models/lich-4ad4ece50273473ba1d843797b8f4fa6 | 5,640 | `hollowmere.glb` | 15,278 near, 4,887 far | 1024 | 1,659 KB | Yes: 47 bones; all 11 clips are new |
| Arcmantle | robot alien animado | vicente betoret ferrero | https://sketchfab.com/3d-models/52b67f86665344fea7389a201986856a | 12,644 | `arcmantle.glb` | 16,196 near, 4,858 far | 1024 | 1,221 KB | Yes: 34 bones; all 11 clips are new |
| Arcmantle's drone | JA-DRONE | Lanzaman | https://sketchfab.com/3d-models/cd5648806fab45c5ac22a7b6a238f5f6 | 30,975 | `drone.glb` | 4,499 | 512 | 422 KB | No |
| Testudon | Turtle Kaiju | MightyPinecone | https://sketchfab.com/3d-models/f8fbbd4a2f05416288e4f7836ec61a11 | 20,660 | `testudon.glb` | 22,036 near, 5,729 far | 1024 | 1,305 KB | Yes: 22 bones; all 12 clips are new |
| Vorax | Wolfman | AaronJOlson | https://sketchfab.com/3d-models/6f207297067b48ffa8b44211f645eb0c | 73,696 | `vorax.glb` | 28,630 near, 8,585 far | 1024 | 2,456 KB | Yes: 32 bones, four arms; all 14 clips are new |

The M4A1's own page is https://sketchfab.com/3d-models/assault-rifle-m4a1-1b858701dd7142d9b82bbe3fd121a97b.
The soldier's author says it was put together from clothing shared by ErhanMatur, Bzovius, SrGeneroso, shedmon, Albin and Mayess;
those pieces' own licences were not traced. FSB patches were removed.

## Before phase 1

Poly Haven props, surfaces and sky (CC0) and the Microsoft Rocketbox skeleton and motion capture (MIT; its soldier model is no longer used) are credited in
`client/public/assets/CREDITS.txt`.

## Rejected

Sketchfab characters that copy commercial games or whose origin could not be shown, for example "Mutant Golem"
(described by its uploader as *Wars of Prasia*).

- "Military Truck 1/2 Ton" and "destroyed Bus 01": texture names look like files extracted from commercial games.
- "Burned-out Cars", "Free Burned Police Cars", "Pirozhok", "M725 Military Ambulance" (Renafox) and "SLR AR-15" (AlexFinsher): tagged NoAI,
  so they were not used, because an AI tool prepares these assets.
