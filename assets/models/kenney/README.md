# Kenney CC0 models

All models here are by [Kenney](https://www.kenney.nl) and released under
[Creative Commons Zero (CC0)](http://creativecommons.org/publicdomain/zero/1.0/):
free for personal, educational and commercial use, no attribution required
(credit to Kenney is appreciated). Each kit folder keeps its original
`License.txt`.

They were picked because they share one look (chunky low-poly, flat palette
texture), so cars, people, houses and city buildings all match.

| Folder | Kenney kit | Used for (keys in `src/assets/manifest.js`) |
| --- | --- | --- |
| `car-kit/` | Car Kit 3.1 | `van` (delivery truck, recoloured teal via `Textures/colormap-amazone.png`), `car` (sedan, suv, taxi, hatchback-sports, sedan-sports, suv-luxury, van, truck), `police`, `policeTruck`, `firetruck`, `ambulance`, `garbageTruck`, `cone`. Also debris pieces (`debris-*.glb`) for crashes, `box.glb`, tractors, `truck-flat`, `delivery-flat` |
| `city-suburban/` | City Kit (Suburban) | `tree`, `flowerpot` (planter), `suburbanHouse` (building-type-a…u). Also fences, driveways, paths |
| `city-commercial/` | City Kit (Commercial) | `cityBuilding` (building-a…n), `skyscraper` (a…e). Also awnings, parasols, low-detail buildings for distant blocks |
| `city-roads/` | City Kit (Roads) | `bridge`, `bridgePillar`, `streetLight`, `roadBarrier`, `roadLight`. Also road tiles (straight, curve, crossroad, roundabout, slant/ramp, bridge), highway signs, construction cones |
| `mini-characters/` | Mini Characters | `pedestrian` (12 characters, rigged, with idle/walk/sprint/die/sit… clips) |
| `cube-pets/` | Cube Pets | `dog` (also `animal-cat.glb`) |

Notes for using them:

- Models face +Z with Y up and the origin on the ground, which matches the game.
- Kits are built on a 1-unit grid (a road tile is 1×1), so the manifest scales
  them with `scale` or `fit: { axis: metres }`.
- Each kit samples its own `Textures/colormap.png`; keep the `Textures/` folder
  next to the `.glb` files. Recolour a model by pointing `texture:` at an
  edited copy of that palette.
- Vehicle nodes: `body`, `wheel-front-left`, `wheel-front-right`,
  `wheel-back-left`, `wheel-back-right` (plus `door` on the delivery truck).
- Character bones: `root`, `torso`, `head`, `arm-left`, `arm-right`,
  `leg-left`, `leg-right`. They're rigged in a T-pose; `restPose: 'idle'`
  puts the arms down.

Source: Kenney's official kits as mirrored (unmodified, with licence files) in
github.com/series-ai/jam-ready-assets. Originals: kenney.nl/assets/car-kit,
city-kit-suburban, city-kit-commercial, city-kit-roads, mini-characters,
cube-pets.
