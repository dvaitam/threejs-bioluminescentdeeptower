# Bioluminescent Deep Tower

A Three.js (WebGL) tower-defense hybrid. You are the operator of a bioluminescent deep-sea climber: hex pads on isometric trench columns, neon spires, and a day/night cycle that rewrites the swarm.

**Hook:** Night phase *Blood Abyss* frenzies enemies (+50% speed), overcharges tower crits (+30%), and doubles biomass harvest.

## Run

```bash
cd /home/ubuntu/threejs_bioluminescentdeeptower
./start.sh
```

Then open [http://127.0.0.1:8765](http://127.0.0.1:8765)

Modules and textures will **not** load from `file://`. The start script serves the folder with `python3 -m http.server 8765`.

## Controls

| Input | Action |
| --- | --- |
| **1 – 5** | Select a defense tower |
| **LMB** | Place the selected tower on a highlighted hex pad |
| **SPACE** | Anchor Boost — climb speed up, incoming damage down |
| **Q** | Sonar Flare — pulse damage + slow all contacts (12s CD) |
| **E** | Repair Swarm — restore hull + energy shield |
| **P** | Pause |
| **M** | Mute |
| **Mouse** | Slight isometric camera parallax |

Click the arsenal cards or skill keys with the pointer — same actions.

## Objective

Hold **20 survival waves** while the station climbs to **5,000 m**.

- Enemies leak **hull integrity** (and **energy shield** first) if they reach the columns.
- Spend **biomass** to build: Prism Spire, Bio-Coil, Magma Pylon, Cryo-Emitter, Abyssal Nova.
- The **Phantasm Leviathan** arrives on key waves. Focus fire it with the Prism laser.
- Day phase *Photon Drift* calms the swarm and regenerates shields. Night *Blood Abyss* is the screenshot state: faster enemies, more crits, double harvest.

## Design

HUD layout, palette, isometric trench columns, hex pads, rails, and unit silhouettes follow `assets/bg/design_ref.png`.

## Assets

**Extracted from the design mockup**
- `assets/bg/design_ref.png` — full mockup reference (HUD/scene source of truth)

**Generated with `agy -p "generate image"` then chroma-keyed (`#FF00FF`)**
- Sprites: `leviathan_head.png`, `leviathan_seg.png`, `leviathan_node.png`, `enemy_ray.png`, `enemy_star_cyan.png`, `enemy_star_purple.png`, `enemy_dart.png`, `jelly_far.png`
- FX: `glow_cyan.png`, `glow_magenta.png`, `glow_gold.png`, `glow_orange.png`, `crit_burst.png`, `shock_bolt.png`, `proj_torpedo.png`, `bubble.png`
- UI: `icon_biomass.png`

Trench columns, cyan-rim hex pads, ladder rails, and geometric towers (Prism Spire / Bio-Coil / Magma Pylon / Cryo-Emitter / Abyssal Nova) are real Three.js 3D meshes so they match the isometric mockup under a perspective camera. Organic enemies, jellyfish, and VFX are image sprites.
