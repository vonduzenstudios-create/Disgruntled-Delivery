# Disgruntled Delivery

*Welcome to the Zone.*

A 3D browser game built with Three.js. You're an overworked driver for **Amazone**. It's the end of a brutal shift, the van drives itself, and you yeet packages out the open side door. Landing one on the porch is the job. The chaos is the fun.

## Play

There's no build step, but browsers won't load ES modules from `file://`, so serve the folder with any static server:

```bash
# pick one
python3 -m http.server 8000
npx serve .
```

Then open http://localhost:8000. Three.js loads from the jsDelivr CDN through the import map in `index.html`. It also works on GitHub Pages as-is.

**Controls:** swipe left or right to throw out that side of the van (Q / E on the keyboard). Auto-aim picks the target you most likely meant (order porches first, then windows, pedestrians, cars and yard props) and solves the arc for you, including the van's speed and moving targets. Tilt the swipe up to favour things ahead, down for things you're passing. While you hold the swipe, a dotted arc and a ring show what it's locked onto.

**Lanes:** A / D or the left / right arrow keys move the van between lanes (on-screen arrows on touch screens). Dodge slow traffic, spike strips and roadblocks, or cut someone off for chaos points.

**The cops:** when they're tailing you, the van's rear doors swing open. S, down arrow or Space (or the DROP BOX button) drops a big box out the back. Hit a cruiser with one and it's off the road.

## What's in it

- **Throwing:** four package types drawn at random (padded envelope that flutters, medium box, heavy large box, rare FRAGILE box), with hand-rolled physics: gravity, tumbling spin, bounce, roll, settling flat, squash and stretch.
- **The van:** teal Amazone van on an invisible looping route around four streets (Maple, Oak, Elm, Birch). It speeds up on straights, overtakes slow cars and cuts back in, runs every stop sign, and bounces over speed bumps (sometimes losing a box off the roof). The visible package pile shrinks as your ammo runs out.
- **The world:** a 2.6 km loop (about 3 to 4 minutes per lap) through three districts, with targets on both sides of every street. **Suburbs** (Birch Ln, Maple St, Oak Ave): houses with yards, stop signs, speed bumps. **Two red suspension bridges** over the river: anything thrown off the side sinks. **Downtown** (Main St, 5th Ave, Harbor Blvd): shops and apartment blocks with storefront windows, parallel-parked cars, busy sidewalks, always-red traffic lights, and a skyline of towers. Every road has two lanes each way, with oncoming traffic and cross traffic on the side streets. The map lives in `src/world/layout.js` (waypoints, district zones, cross streets), so routes can be reshaped without touching code.
- **Targets and mayhem:** order houses and shops glow green with a floating package icon, turn gold when delivered and red when missed. Windows shatter, flowerpots tip and spill, gnomes topple, mailboxes go crooked, trash cans spill, flower beds get flattened, fences fall. Packages on roofs stay there. Parked cars dent, crack windshields and set off looping alarms. Pedestrians (joggers, dog walkers, mail checkers) tumble, sit up dazed with circling stars, then shake a fist at the van. Downtown adds newspaper boxes, sidewalk signs, cafe tables and planters to flatten.
- **Scoring:** Delivery Score (porch +100, yard +40, through the window +25, wrong house −50, missed order −75; FRAGILE doubles porch points and doubles the penalty anywhere else) and Chaos Score, with a Chaos Combo multiplier ("Oops." → "Yikes!" → "MENACE!" → "UNHINGED!!", with slow-mo on the big ones).
- **Complaints and cops:** every bit of chaos files complaints. Five stars in the top right show how annoyed the city is, and the response escalates: 1 star, a cruiser tails you; 2 stars, two cruisers that ram you and spike strips across your lane; 3 stars, lane roadblocks; 4 stars, SWAT vans and a police helicopter with a searchlight; 5 stars, everything faster and more often. Rams, spike strips (flat tires slow the van) and roadblocks fill the PULL-OVER meter. Fill it and you're BUSTED: the shift ends early. Cops chasing you can run over their own spike strips and into their own roadblocks.
- **HUD:** delivery-scanner styling in Amazone teal and yellow, packages left, next package, both scores, combo meter and a Driver Morale face that gets more unhinged.
- **Amazone Shift Report:** an official performance review with deliveries, itemized property damage (to be deducted from your paycheck), public relations, highlights, letter grades, a Driver Title and a passive-aggressive Manager's Comment that reacts to your stats.
- **Audio:** all sound effects are synthesized with Web Audio (whoosh, cardboard thud, glass shatter, car alarm, honk, "oof", scanner beep, screech, engine).

## Swapping in real assets (CC0 packs)

Everything has a procedural placeholder built in code, and any of it can be replaced one key at a time.

- **`src/assets/manifest.js`** is the only file you need to edit. A key set to `null` uses the placeholder. Point a key at a file (or a list of variants) and that's used instead:
  ```js
  van: { url: 'assets/models/van.glb', scale: 1, rotationY: 0, offset: [0, 0, 0] },
  // ...
  glass: ['assets/audio/glass1.ogg', 'assets/audio/glass2.ogg'], // random variant each time
  ```
- **`src/assets/assets.js`** resolves overrides: gameplay calls `makeModel('house', …)` and never builds geometry itself.
- **`src/assets/procedural.js`** holds the placeholder builders, one function per object type.
- **`src/assets/audio.js`** holds the synth recipes. A sound override replaces the recipe for that key.
- **`src/assets/textures.js`** draws the Amazone logo, package tape, cracked glass and so on with canvas. Swap any function body for a `TextureLoader` call.

Collision and gameplay never read meshes. They use the layout numbers in `src/config.js` (lot, porch, windows, door, roof), so a swapped model only needs to look right. Models should face +Z with Y up and the origin at ground level. Optional named nodes keep reactions working on swapped models (for example `window_0` and `window_1` on a house, `windshield` on a car, `pivot` on a prop that topples). Any that are missing just skip that one visual.

### Current art: Kenney CC0 kits

The game now uses one consistent CC0 style from [Kenney](https://www.kenney.nl): Car Kit, City Kit (Suburban, Commercial, Roads), Mini Characters and Cube Pets. The files and each kit's `License.txt` are in `assets/models/kenney/`, and [`assets/models/kenney/README.md`](assets/models/kenney/README.md) lists what's in each kit and which manifest keys use it. Still procedural for now: houses (their breakable windows are tied to the lot layout), packages, gnome, mailbox, trash can, flower beds, fences and stop signs.

Manifest keys with no placeholder (`police`, `firetruck`, `cityBuilding`, `skyscraper`, `suburbanHouse`, `bridge`, `bridgePillar`, `streetLight`, `roadBarrier`, `cone`, …) are ready for new features; check `hasModel(key)` before calling `makeModel(key)` for those.

Other CC0 sources if something is missing: Quaternius, Poly Pizza (CC0 filter), and Kenney / Freesound CC0 audio.

## Code map

| Path | What it does |
| --- | --- |
| `index.html`, `style.css` | Screens, HUD and Shift Report markup and styling |
| `src/main.js` | Boot, screen flow (Title → play → Report), frame loop |
| `src/game.js` | Scene, camera, throwing, scoring rules, event handling |
| `src/aim.js` | Swipe auto-aim: target scoring and the arc solver |
| `src/config.js` | All tuning numbers: speeds, throw feel, points, damage costs, package types |
| `src/world/layout.js` | The map: route waypoints, district zones, cross streets, river |
| `src/world/route.js` | The van's looping route (lines + rounded corners) and intersections |
| `src/world/neighborhood.js` | Builds the world from the layout: roads, bridges, houses, shops, props, skyline, signals, speed bumps |
| `src/assets/cityModels.js` | Placeholder models for downtown: shops, apartments, towers, traffic lights, street furniture, bridge towers |
| `src/entities/van.js` | Van driving, suspension, visible package pile |
| `src/entities/packages.js` | Package physics and collisions |
| `src/entities/pedestrians.js` | Pedestrian walking, tumbling, dazed and angry states |
| `src/entities/traffic.js` | Parked cars, route traffic, cross traffic, alarms |
| `src/entities/police.js` | Cruisers, ramming, spike strips, roadblocks, helicopter, pull-over meter |
| `src/systems/complaints.js` | Complaint points and the 5-star rating |
| `src/ui/wanted.js` | Star display, pull-over meter, DROP BOX and touch lane buttons |
| `src/scoring.js`, `src/ui/report.js` | Stats, combo, grades, titles, Shift Report |
| `src/ui/hud.js` | Scanner HUD and the Driver Morale face |
| `src/fx.js` | Particles and floating popups |

A note on the name: "Amazone" is a parody brand. It deliberately uses its own teal and yellow colors and a lightning-bolt "z", not Amazon's orange/black or smile arrow. It's still close to a real trademark, so it's worth a trademark check before any commercial release.
