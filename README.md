# RAILPARRY

[![CI](https://github.com/ieuforu/railparry/actions/workflows/ci.yml/badge.svg)](https://github.com/ieuforu/railparry/actions/workflows/ci.yml)

**Play Live:** [https://railparry.selena.ink](https://railparry.selena.ink)

![RailParry cel-shaded parry boss rush gameplay](docs/demo.gif)

A browser-based 90s anime cel-shaded isometric 3D **Parry Boss Rush** vertical slice inspired by *Furi* and `kevintngo/hollowcore`. Built procedurally from scratch with Three.js, custom GLSL cel/outline/water shaders, and Web Audio synthesis — zero external 3D asset packs or audio files.

## Screenshots

| Live Rainy Aqueduct Title | Active Parry & Cyan Counter-Bolts |
| :---: | :---: |
| ![RailParry title screen over cel-shaded rainy aqueduct](docs/screenshot-title.png) | ![RailParry golden parry ring reflecting cyan counter-bolts into 03 Rail Warden](docs/screenshot-combat.png) |

## Gameplay & Boss Fight (`03 // RAIL WARDEN`)

Step onto a rain-slicked brutalist concrete transit aqueduct and duel **03 // RAIL WARDEN**:

- **Signature Parry Loop**: Deflect vermilion-orange boss energy orbs with a golden geometric parry ring and white-gold crescent ink-slash arc. Reflected orbs supercharge into electric cyan-white counter-bolts straight back at the boss, trigger **55ms hitstop** + directional camera shake + brief chromatic aberration flash, restore stamina, reset parry recovery for rhythmic chain-parries, and fill the yellow **STAGGER** gauge.
- **Stagger Break**: Maxing out the Stagger bar clears incoming bullets and forces `03 // RAIL WARDEN` to drop to one knee — close in with your 3-hit katana combo for **2.2× punish damage**.
- **Phase 1**: Radial bullet-hell fans, offset concentric rings, and a sweeping **amber laser beam** that electrifies both side water channels (`OP: WATER IS LIVE` — avoid stepping in live water!).
- **Phase 2 (<55% HP)**: Overdrive escalation adding twin-arm rotating spiral barrages, a tracking shockwave leap slam, and periodic **inbound commuter trains** roaring along the parallel rail tracks with electric edge slipstreams.

## Controls

| Action | Input |
| --- | --- |
| Move | `W` `A` `S` `D` or Arrow Keys |
| Aim | Mouse Cursor |
| **Parry** | `Right-Click`, `Space`, or `J` |
| Katana Slash Combo | `Left-Click` |
| Dash (i-frames) | `Shift` |
| Instant Rematch | `R` |
| Pause / Resume | `Esc` |
| Mute Audio | `M` |

**Mobile / Touch**: On coarse-pointer touchscreens, RailParry automatically enables a translucent bottom-left floating thumbstick (with auto-aim locked onto `03 // RAIL WARDEN`), multi-touch bottom-right `PARRY` / `SLASH` / `DASH` pads, and top-right `SFX` / `PAUSE` buttons.

## Run Locally

Requires Node.js and `pnpm`.

```bash
pnpm install
pnpm dev --port 5181
```

### Verification Commands

```bash
pnpm typecheck   # TypeScript 7 strict type check (tsc --noEmit)
pnpm test        # Vitest unit tests for 60Hz parry, stagger, water & Phase 2 simulation
pnpm build       # Production static Vite 8 bundle
```

## Architecture

- **`src/game/`** — Pure deterministic 60Hz gameplay simulation with zero Three.js coupling (`simulation.ts`, `bossAI.ts`, `parryLogic.ts`, `arenaLayout.ts`, `types.ts`).
- **`src/render/`** — Procedural 90s cel-shaded Three.js rendering stack:
  - `CelMaterials.ts` — 3-band GLSL toon lighting + directional rim light + inverted-hull ink outlines + procedural cracked concrete & hazard stripe canvas textures.
  - `PostProcessing.ts` — `EffectComposer` with `HalfFloatType` HDR target, Layer-0 screen-space Sobel normal/depth ink-outline pass, selective `UnrealBloomPass` (`threshold > 1.0`), subtle film grain, and parry chromatic aberration flash.
  - `ArenaBuilder.ts` — Brutalist aqueduct deck with fractured puddle inlet, custom GLSL cel water shader with rain ripples & live electric arcs, weathered cover bollards, parallel rail tracks, and Phase-2 rushing commuter train.
  - `ProtagonistMesh.ts` & `BossMesh.ts` — Articulated swordfighter with 10-node Verlet crimson scarf, golden geometric parry ring, crescent ink-slash arc, and towering `03 // RAIL WARDEN` mecha with concentric cannon targeting rings and sweeping amber beam.
  - `EffectsRenderer.ts` — `InstancedMesh` pools for vermilion teardrop bullets, reflected cyan counter-bolts, impact sparks, diagonal rain streaks, and ground shockwaves.
- **`src/audio/SoundEngine.ts`** — Procedural Web Audio API synthesizer (FM metallic katana parry ring, slash whoosh, laser charge/hum, electric crackle, stagger bass drop, Japanese rail-crossing warning chime, train roar, rain ambience).
- **`src/ui/HudController.ts`** — Minimal 90s anime HUD (top-center boss HP & stagger bars, bottom-left diamond HP pips + stamina + `PARRY xN`, bottom-right monochrome green CRT operator radio comms, and native `<dialog>` pause/summary modals).
