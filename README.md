# Fieldline

Lightweight browser first-person shooter proving ground inspired by classic WWII shooters, engineered to deliver crisp 60 FPS gameplay on mobile phones and 30+ FPS on integrated GPUs (such as Intel HD Graphics 600).

<p align="center">
  <img src="./docs/screenshots/title-screen.png" alt="Fieldline rainy proving ground title screen" width="820" />
</p>

<p align="center">
  <img src="./docs/screenshots/m1-garand-hipfire.png" alt="M1 Garand first-person hipfire view in light rain" width="405" />
  <img src="./docs/screenshots/m1-garand-ads.png" alt="M1 Garand iron-sight ADS aligned on target dummy" width="405" />
</p>

---

## Features

- **Authentic M1 Garand Mechanics**:
  - Strict semi-automatic trigger discipline (one `.30-06 Springfield` round per trigger press) via a category-driven weapon registry (`semi_auto_rifle`, `bolt_action_rifle`, `full_auto_rifle`, `smg`, `shotgun`, `pistol`).
  - Operating rod and bolt carrier recoil cycle on each shot, locking open on the 8th round with flying brass casings, en-bloc clip ejection, and metallic *ping*.
  - Hand-attached top-loading 8-round en-bloc clip reload animation synced with reload audio.
- **Rainy Proving Ground Without Heavy Shaders**:
  - Overcast storm-break sky dome, damp olive-moss ground, rain-streaked concrete bunkers, sandbags, wooden supply crates, field stones, grass tufts, and feathered puddles built with instanced static geometry and procedural `CanvasTexture` detail.
  - 1-draw-call diagonal light rain (`LineSegments`) scaled across **Low**, **Balanced**, and **High** presets.
- **Responsive Desktop & Mobile Controls**:
  - Desktop Pointer Lock (with seamless drag-to-look fallback), ADS sensitivity scaling, sprint-fire blending, jump, and crouch.
  - Dedicated touch HUD with radial-deadzone movement stick, drag-look zone, on-screen weapon pickup, and an orientation-aware **HUD Layout Editor** persisted via cookies.
- **Custom Hybrid Audio**:
  - Web Audio procedural gunshot crack, post-burst open-air bullet tail hiss, metallic M1 Garand clip *ping*, footsteps, and synced mechanical reload audio.

---

## Controls

| Action | Desktop | Touch / Mobile |
| :--- | :--- | :--- |
| Move | `W` `A` `S` `D` / Arrow Keys | Left Virtual Joystick (push far to Sprint) |
| Look / Aim | Mouse (Pointer Lock or Click + Drag) | Right Touch Area |
| Fire | Left Click | Fire Button (one shot per tap) |
| Aim Down Sights (ADS) | Hold Right Click (or `Q`) | ADS Toggle Button |
| Pick Up Weapon | `E` or `F` | Tap Rifle or Pickup Prompt |
| Drop Weapon | `G` | — |
| Reload | `R` | Reload Button |
| Jump / Crouch | `Space` / `C` (`Ctrl`) | Jump / Crouch Buttons |
| Mute / Pause | `M` / `Esc` (`P`) | Top-Right Audio & Pause Buttons |

---

## Quality Presets

| Preset | Resolution Cap | Shadows & IBL | Rain & Splashes | Target Hardware |
| :--- | :--- | :--- | :--- | :--- |
| **Low** | `0.92x` DPR | Disabled | 95 rain streaks, no splashes | Intel HD 600 & entry mobile |
| **Balanced** | `1.15x` DPR | `512x512` PCF + PMREM | 155 rain streaks + 12 splashes | Mid-range laptops & phones |
| **High** | `1.50x` DPR | `1024x1024` PCF + PMREM | 220 rain streaks + 20 splashes | Modern GPUs & flagship phones |

---

## Quick Start

### Prerequisites

- Node.js 20+
- npm (or compatible Node package manager)

### Run Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser (append `?autostart=1` to skip the title screen straight into the range).

### Build, Lint & Tests

```bash
# Type-check with TypeScript
npm run lint

# Run pure simulation, ballistics, animation, HUD layout & LAN room unit tests
npx --yes tsx --test src/game/ballistics.test.ts src/game/physics.test.ts src/game/animations.test.ts src/game/mobileHudLayout.test.ts src/server/lanRoom.test.ts

# Production bundle + server start
npm run build
npm run start
```

### Weapon Icon Generator

Side-profile white silhouette HUD icons can be regenerated directly from `.glb` meshes via Python + ImageMagick (`convert`):

```bash
python3 scripts/render_weapon_icon.py public/assets/models/m1_garand.glb public/assets/icons/m1_garand.png
```

---

## Documentation

See [`ARCHITECTURE.md`](./ARCHITECTURE.md) for module boundaries, the decoupled Three.js + React lifecycle, zero-allocation rendering budgets, and the standalone LAN server design.
