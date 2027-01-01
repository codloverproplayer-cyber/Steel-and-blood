# Fieldline Architecture

Fieldline separates a **zero-allocation Three.js simulation/render engine**, **pure TypeScript gameplay modules**, and a **lightweight React HUD shell** so gameplay stays smooth on Intel HD Graphics 600 and mobile browsers.

---

## High-Level System Overview

```text
+-------------------------------------------------------------------+
|                        React UI Shell (src/App.tsx)               |
|  TitleScreen | PlayingHud | TouchControls | PauseModal | Editor   |
+---------------------------------+---------------------------------+
                                  |  ~10 Hz HudSnapshot + DOM ref
                                  |  (imperative callbacks via useRef)
                                  v
+-------------------------------------------------------------------+
|                   Three.js Engine (src/game/FpsEngine.ts)         |
|  - Single WebGLRenderer mount (never torn down by React state)    |
|  - Fixed/clamped dt simulation, camera/viewmodel, VFX & Rain      |
|  - Pre-allocated pools (tracers, sparks, casings, clips, decals)  |
+----+--------------------+--------------------+--------------------+
     |                    |                    |
     v                    v                    v
+-----------+      +-------------+      +------------------+
| Pure Core |      | 3D & Assets |      | Web Audio Engine |
| ballistics|      | models.ts   |      | audio.ts         |
| physics   |      | textures.ts |      | synth + MP3 sync |
| animations|      +-------------+      +------------------+
+-----------+
     ^
     | shared authoritative logic / protocol
     v
+-------------------------------------------------------------------+
|       Standalone LAN Server (server.ts + src/server/lanRoom.ts)   |
|  Express HTTP + ws (/ws/lan, 20 Hz tick) — ready, not yet wired   |
+-------------------------------------------------------------------+
```

---

## Directory Structure

```text
.
├── server.ts                      # Express HTTP + Vite dev middleware + /ws/lan WebSocket server
├── index.html                     # SPA entry point
├── metadata.json                  # App title, description, capabilities
├── scripts/
│   └── render_weapon_icon.py      # Converts GLB weapon mesh into white side-profile PNG icon
├── public/
│   └── assets/
│       ├── audio/
│       │   └── m1-garand-reload.mp3
│       ├── icons/
│       │   └── m1_garand.png
│       └── models/
│           └── m1_garand.glb      # Shared M1 Garand mesh + .30-06 casing + en-bloc clips
└── src/
    ├── App.tsx                    # Mounts FpsEngine once; hosts HUD, pause & touch editor overlays
    ├── index.css                  # Tailwind CSS v4 styles
    ├── components/
    │   ├── PlayingHud.tsx         # Crosshair, hitmarker, HP/stance, FPS readout, weapon badge
    │   ├── TouchControls.tsx      # Virtual joystick, look pad, fire/ADS/reload/jump/crouch
    │   ├── MobileHudEditor.tsx    # Drag-and-scale touch button customizer (portrait/landscape)
    │   ├── PauseModal.tsx         # Responsive pause menu, quality, sensitivity, control mode
    │   ├── TitleScreen.tsx        # Deploy overlay above live 3D camera orbit
    │   ├── M1GarandIcon.tsx       # Weapon silhouette icon renderer
    │   └── MobileIcons.tsx        # Crisp SVG icons for touch action buttons
    ├── game/
    │   ├── FpsEngine.ts           # Main simulation loop, input hub, Three.js scene, rain & VFX
    │   ├── constants.ts           # Player tuning, WEAPONS registry, colliders, quality budgets
    │   ├── types.ts               # Shared engine, weapon category, HUD & touch layout types
    │   ├── models.ts              # Async shared GLB builder, FP gloved arms, soldier rig, dummy
    │   ├── textures.ts            # Procedural CanvasTextures (ground, concrete, puddles, sky, etc.)
    │   ├── ballistics.ts          # Semi/auto trigger step, spread disc, distance damage falloff
    │   ├── physics.ts             # AABB collision resolution, pickup range, reload math, dummy KO
    │   ├── animations.ts          # Reload phase curves, sprint arm swing, pickup prompt fade
    │   ├── audio.ts               # Procedural gunshot/ping/tail synth + MP3 reload sequencer
    │   └── mobileHudLayout.ts     # Cookie-persisted mobile HUD layout & clamping helpers
    ├── shared/
    │   └── lanProtocol.ts         # Shared WebSocket message types & constants for LAN rooms
    └── server/
        └── lanRoom.ts             # Authoritative room state, speed clamping, hit & respawn logic
```

---

## Core Architectural Decisions

### 1. Isolated WebGL Mount & Throttled HUD State
- `src/App.tsx` mounts `FpsEngine` once inside a dedicated `<div ref={mountRef} />` via `useEffect(..., [])`.
- React HUD state (`HudSnapshot`) is emitted at most every `~90 ms` (`~10 Hz`) or on discrete state changes (shot fired, reload, pickup, pause), keeping React reconciliation completely off the 60 Hz frame path.
- World-projected pickup prompt tracking updates DOM transforms directly via `pickupPromptRef` to avoid re-renders while moving.

### 2. Pure Logic Decoupling & Unit Testing
All deterministic math and game rules live in Three.js-free TypeScript modules tested directly with Node's built-in test runner (`node:test` via `tsx --test`):
- `ballistics.ts`: `stepTriggerFire` (enforces single-shot-per-press on `'semi'`/`'bolt'` vs continuous `'auto'`), `computeSpreadRad`, `sampleDiscSpread`, `computeDamageAtDistance`, `computeAdsSensitivityScale`.
- `physics.ts`: `resolveHorizontalCollisions`, `isWithinPickupRange`, `resolveReload`, `applyDummyDamage`, `stepDummyState`.
- `animations.ts`: `evaluateReloadPose`, `evaluateSprintArmPose`, `computePickupPromptAlpha`.
- `mobileHudLayout.ts`: cookie serialization, orientation-specific defaults, viewport bounds clamping.
- `constants.ts`: `getQualityRenderProfile` mapping quality tiers to DPR, shadows, IBL, rain streaks, and splashes.

### 3. Low-End GPU & Mobile Performance Engineering
- **GPU Detection**: Probes `WEBGL_debug_renderer_info` and `hardwareConcurrency` at startup to detect software WebGL (`SwiftShader`/`llvmpipe`) and low-end integrated/mobile GPUs (`Intel HD/UHD 5xx/6xx`, `Mali-G/T`, `Adreno 1-5`), defaulting them to `'low'`.
- **Material Budget**: Uses `MeshLambertMaterial`, `MeshPhongMaterial`, and `MeshBasicMaterial` (avoiding heavy `MeshStandardMaterial` PBR shaders), `highp` precision to prevent mobile UV swimming, and disables `backdrop-blur` on HUD panels over WebGL.
- **Static Batching & Zero-GC Pools**: Static world props (puddles, range posts, supply crates, field rocks, alpha-cutout grass tufts, sandbags, hills) use `THREE.InstancedMesh` with `matrixAutoUpdate = false`. Runtime particles (sparks, tracers, brass casings, ejected clips, decals, rain, splashes) reuse pre-allocated pools and scratch math instances.
- **1-Draw-Call Rain**: Rain streaks use a single `THREE.LineSegments` `BufferGeometry` wrapped in O(1) modulo space around `(camera.x, camera.z)` with `setDrawRange` adjusting active density instantly (`95` / `155` / `220`) without reallocations. Ground rain splashes are enabled only on `balanced` (`12`) and `high` (`20`).

### 4. Weapon & Asset Pipeline
- `WEAPONS` in `constants.ts` keys weapons by `WeaponSpec` (`category`, `fireMode`, ballistics, FOV, reload duration, `iconPath`).
- `models.ts` loads `/assets/models/m1_garand.glb` once via a cached promise and clones its sub-parts (`opRodObj`, `boltObj`, `followerObj`, `triggerObj`, `.30-06` casing, empty/loaded 8-round en-bloc clips). During reload phases `0.18..0.59`, the loaded clip is temporarily reparented onto `arms.rightArm.handGroup` before snapping into the receiver well at `0.59`.

### 5. Standalone LAN Multiplayer Backend
`server.ts` + `src/server/lanRoom.ts` + `src/shared/lanProtocol.ts` provide an authoritative 20 Hz WebSocket LAN room server (`/ws/lan`) plus REST discovery endpoints (`/api/health`, `/api/lan/info`, `/api/lan/rooms`) with room validation, movement speed clamping, hit confirmation, and rate limiting. It is intentionally decoupled (`wiredToClient: false`) until multiplayer UI and maps are wired in.
