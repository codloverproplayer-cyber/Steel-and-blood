/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { MobileHudEditor } from './components/MobileHudEditor';
import { PauseModal } from './components/PauseModal';
import { PlayingHud } from './components/PlayingHud';
import { TitleScreen } from './components/TitleScreen';
import { TouchControls } from './components/TouchControls';
import { M1_GARAND } from './game/constants';
import { FpsEngine } from './game/FpsEngine';
import {
  detectHudOrientation,
  loadMobileHudLayout,
  saveMobileHudLayout,
  type HudOrientation,
  type MobileHudLayout,
} from './game/mobileHudLayout';
import type { HudSnapshot } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  hasWeapon: false,
  weaponName: 'Unarmed',
  weaponCategory: M1_GARAND.category,
  fireMode: M1_GARAND.fireMode,
  weaponIconPath: M1_GARAND.iconPath,
  caliber: M1_GARAND.caliber,
  ammo: M1_GARAND.magSize,
  magSize: M1_GARAND.magSize,
  reserve: M1_GARAND.reserveStart,
  reloading: false,
  reloadProgress: 0,
  canPickup: false,
  pickupDistance: 4.6,
  pickupLabel: M1_GARAND.name,
  ads: false,
  crouching: false,
  sprinting: false,
  hp: 100,
  maxHp: 100,
  dummyHp: 100,
  dummyMaxHp: 100,
  dummyAlive: true,
  dummyRespawnSec: 0,
  dummyDistance: 19,
  kos: 0,
  shotsFired: 0,
  shotsHit: 0,
  headshots: 0,
  lastHitZone: null,
  lastDamage: 0,
  pointerLocked: false,
  muted: false,
  fps: 60,
  quality: 'balanced',
  sensitivity: 1.0,
  controlMode: 'auto',
  isTouchActive: false,
  spreadPx: 8,
  hitMarkerId: 0,
  hitMarkerCrit: false,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<FpsEngine | null>(null);
  const pickupPromptRef = useRef<HTMLButtonElement | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [editingHud, setEditingHud] = useState(false);
  const [orientation, setOrientation] = useState<HudOrientation>(() =>
    typeof window !== 'undefined'
      ? detectHudOrientation(window.innerWidth, window.innerHeight)
      : 'landscape'
  );
  const [touchLayout, setTouchLayout] = useState<MobileHudLayout>(() =>
    loadMobileHudLayout(
      typeof window !== 'undefined'
        ? detectHudOrientation(window.innerWidth, window.innerHeight)
        : 'landscape'
    )
  );

  useEffect(() => {
    const onResize = () => {
      const nextOri = detectHudOrientation(window.innerWidth, window.innerHeight);
      setOrientation((prev) => {
        if (prev !== nextOri) {
          setTouchLayout(loadMobileHudLayout(nextOri));
        }
        return nextOri;
      });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const autostart = new URLSearchParams(window.location.search).get('autostart') === '1';
    const engine = new FpsEngine(
      container,
      {
        onHudUpdate: (snapshot) => {
          setHud(snapshot);
        },
        onPickupPrompt: (proj) => {
          const el = pickupPromptRef.current;
          if (!el) return;
          if (!proj.visible || proj.opacity <= 0.01) {
            el.style.visibility = 'hidden';
            el.style.opacity = '0';
            el.style.pointerEvents = 'none';
            return;
          }
          const scale = 0.88 + proj.opacity * 0.12;
          el.style.visibility = 'visible';
          el.style.opacity = proj.opacity.toFixed(3);
          el.style.pointerEvents = proj.canPickup ? 'auto' : 'none';
          el.style.transform = `translate3d(${proj.x.toFixed(1)}px, ${proj.y.toFixed(1)}px, 0) translate(-50%, -100%) scale(${scale.toFixed(3)})`;
        },
      },
      autostart ? 'playing' : 'title'
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleOpenHudEditor = () => {
    setEditingHud(true);
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
  };

  const handleSaveHudLayout = (next: MobileHudLayout) => {
    setTouchLayout(next);
    saveMobileHudLayout(orientation, next);
    setEditingHud(false);
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#1b1f1a]">
      {/* Isolated WebGL canvas host outside re-rendering HUD siblings */}
      <div ref={mountRef} className="w-full h-full" />

      {hud.phase === 'title' && (
        <TitleScreen onStart={() => engineRef.current?.startGame()} />
      )}

      {hud.phase === 'playing' && (
        <>
          <PlayingHud
            hud={hud}
            weaponLayout={touchLayout.weapon}
            hideWeaponDisplay={editingHud}
            pickupPromptRef={pickupPromptRef}
            onToggleMute={() => engineRef.current?.toggleMute()}
            onTogglePause={() => engineRef.current?.togglePause()}
            onPickup={() => engineRef.current?.triggerPickupOrDrop()}
            onOpenHudEditor={handleOpenHudEditor}
          />
          {hud.isTouchActive && !editingHud && (
            <TouchControls
              hud={hud}
              layout={touchLayout}
              onMove={(nx, ny, sprint) => engineRef.current?.setTouchMove(nx, ny, sprint)}
              onLookDelta={(dx, dy) => engineRef.current?.addTouchLookDelta(dx, dy)}
              onTapWorld={(cx, cy) => engineRef.current?.tryTapPickupAtScreenPoint(cx, cy)}
              onFire={(active) => engineRef.current?.setTouchFire(active)}
              onToggleAds={() => engineRef.current?.toggleTouchAds()}
              onJump={() => engineRef.current?.triggerJump()}
              onToggleCrouch={() => engineRef.current?.toggleCrouch()}
              onReload={() => engineRef.current?.triggerReload()}
              onPickup={() => engineRef.current?.triggerPickupOrDrop()}
            />
          )}
        </>
      )}

      {hud.phase === 'paused' && !editingHud && (
        <PauseModal
          hud={hud}
          onResume={() => engineRef.current?.togglePause()}
          onRestart={() => engineRef.current?.resetRound()}
          onTitle={() => engineRef.current?.returnToTitle()}
          onQuality={(preset) => engineRef.current?.setQuality(preset)}
          onSensitivity={(val) => engineRef.current?.setSensitivity(val)}
          onControlMode={(mode) => engineRef.current?.setControlMode(mode)}
          onRespawnDummy={() => engineRef.current?.respawnDummyNow()}
          onOpenHudEditor={handleOpenHudEditor}
        />
      )}

      {editingHud && (
        <MobileHudEditor
          hud={hud}
          orientation={orientation}
          initialLayout={touchLayout}
          onSave={handleSaveHudLayout}
          onCancel={() => setEditingHud(false)}
        />
      )}
    </div>
  );
}
