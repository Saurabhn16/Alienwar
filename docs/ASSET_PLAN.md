# Replacing the prototype geometry

Asset preview: `docs/screenshots/phase1/asset-preview.jpg`. In-game pictures are next to it and in `phase2`. Licences: `ASSET_REGISTER.md`.

## Audit: everything visible that code builds from basic shapes

| Object | Where | Status | Replacement |
|---|---|---|---|
| Main street buildings, pavements, rubble | `street.glb` | **Done** | Poly Haven facade kits, assembled in Blender |
| Player soldier | `soldier.glb` | **Done** | "FSB Operator", moved to the game's skeleton |
| Rifle | `carbine.glb` | **Done** | M4A1 with a separate magazine |
| All 17 cars | `City.tsx` | **Done** | Four models; the box-built `wreck()` is deleted |
| Truck, dumpsters, poles, signs, checkpoint | `City.tsx` `furnish()` | **Done** | New, each with server collision where it blocks the way |
| 9 other buildings | `City.tsx` `building()` | **Done** | Facade kit bays put together at run time, near and far versions, some shelled |
| 4 ruined walls | `ruin()` | **Done** | Kit walls with broken crests, modelled in Blender |
| Boundary wall, skyline, fallen spire | `outskirts()` | **Done** | Scanned-style blast walls; a front row of kit facades; far blocks wearing pictures of the kit; a modelled hull |
| Roads, pavements, litter | `streets()`, `scatter()` | **Done** | Weathered tarmac with grit, oil and reflecting puddles, broken patches, weeds, rubbish, loose slabs, manholes, broken stone |
| Outer squares | `shared/src/world.ts` | **Done** | 2 trucks, 4 cars, 3 dumpsters, barriers, a second power line, all with server collision |
| Alien pod (core box) | `Scene.tsx` `CoreBox` | To do | Original model |
| Fireball | `Scene.tsx` | Keep | A ball of light inside particles |
| Quadron, the strength alien (was Tollgar) | `quadron.glb` | **Done** | Troll anatomy, own four-armed skeleton, 13 clips, armour; fists and boulders instead of the gun |
| Infernix, the fire alien (was Kilnback) | `infernix.glb` | **Done** | Plated demon body, own skeleton, 12 clips, lava seams, live flames; throws fire instead of shooting |
| Crystalon, the crystal alien (was Basaltor), his wall and shards | `crystalon.glb`, `world/crystal.ts` | **Done** | Own skeleton, 11 clips, 56 modelled crystals; fires lances instead of bullets |
| Velocyte, the speed alien (was Skirr) | `velocyte.glb` | **Done** | Lean three-jointed legs, own skeleton, 11 clips made for him; claws, cutting dash, air blade and wall-running |
| Hollowmere, the ghost alien | `hollowmere.glb` | **Done** | No legs: a robe on a chain of tail bones, own skeleton, 11 clips made for him; a draining grasp, the cloak, passing through walls, and floating |
| Arcmantle, the technology alien, and his drone | `arcmantle.glb`, `drone.glb` | **Done** | Carved shell and glowing coils, own skeleton, 11 clips made for him; lightning instead of the gun, and a drone |
| Testudon, the rolling alien (new) | `testudon.glb` | **Done** | Horned tortoise, own skeleton, 12 clips made for him; rams, rolls and leaps |
| Vorax, the four-armed bruiser (new) | `vorax.glb` | **Done** | Own skeleton with four working arms, 14 clips made for him; claws, slams, grabs and rages |
| Power line cables | `wires()` | Keep | A cable is a tube |
| Rings, pulses, flames, tracers | `Scene.tsx`, `fx.ts` | Keep | Effects, not objects |

## Order of work

1. ~~Rest of the city~~ Done. Still simple: far skyline blocks are flat pictures, seen only from behind the wall; nobody can enter a building, so there are no shop interiors; there are no trees.
2. ~~First alien: Quadron~~ Done. `character/creature.ts` drives any body with its own skeleton and clips, so the next aliens can reuse it.
3. **Other aliens**, following `docs/The Last 16_ Alien Forms.png`: ~~Infernix (fire)~~ done, ~~Crystalon (crystal)~~ done, ~~Velocyte (speed)~~ done, ~~Hollowmere (ghost)~~ done, ~~Arcmantle (technology)~~ done, ~~Testudon (rolling)~~ done. ~~Vorax (bio-evolution)~~ done, following his own poster.
4. **Human clips.** Idle, walk, run and sprint are motion capture. Jump, crouch, aim, fire, reload, hurt and death are posed by code in `rig.ts` and need recorded clips.
5. **Lighting and quality settings.** Desktop and phone presets, smaller textures for phones, loading by district.
6. **Tests** on real phones and with a full match of 16.
