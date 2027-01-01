import { useRef, useState } from 'react';
import { ArrowUp, Crosshair, Focus, Hand, RotateCw } from 'lucide-react';
import type { MobileHudLayout } from '../game/mobileHudLayout';
import type { HudSnapshot } from '../game/types';
import { CrouchIcon, StandIcon } from './MobileIcons';

interface TouchControlsProps {
  hud: HudSnapshot;
  layout: MobileHudLayout;
  onMove: (nx: number, ny: number, sprint: boolean) => void;
  onLookDelta: (dx: number, dy: number) => void;
  onTapWorld: (clientX: number, clientY: number) => void;
  onFire: (active: boolean) => void;
  onToggleAds: () => void;
  onJump: () => void;
  onToggleCrouch: () => void;
  onReload: () => void;
  onPickup: () => void;
}

const STICK_RADIUS = 44;

export function TouchControls({
  hud,
  layout,
  onMove,
  onLookDelta,
  onTapWorld,
  onFire,
  onToggleAds,
  onJump,
  onToggleCrouch,
  onReload,
  onPickup,
}: TouchControlsProps) {
  const [knob, setKnob] = useState({ x: 0, y: 0, active: false });
  const movePointerId = useRef<number | null>(null);
  const moveOrigin = useRef({ x: 0, y: 0 });
  const lookPointerId = useRef<number | null>(null);
  const lookStart = useRef({ x: 0, y: 0, time: 0, moved: 0 });
  const lastLook = useRef({ x: 0, y: 0 });
  const firePointerId = useRef<number | null>(null);
  const lastFireLook = useRef({ x: 0, y: 0 });

  const safeCapture = (el: HTMLElement, pointerId: number) => {
    try {
      el.setPointerCapture(pointerId);
    } catch {
      // Synthetic/virtual pointers in some browsers may skip capture gracefully
    }
  };

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (movePointerId.current !== null) return;
    movePointerId.current = e.pointerId;
    safeCapture(e.currentTarget, e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    moveOrigin.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    updateStick(e.clientX, e.clientY, rect.width / 2);
  };

  const updateStick = (cx: number, cy: number, visualRadius = STICK_RADIUS) => {
    const maxR = Math.max(24, visualRadius * 0.88);
    let dx = cx - moveOrigin.current.x;
    let dy = cy - moveOrigin.current.y;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setKnob({
      x: dx / (layout.joystick.scale || 1),
      y: dy / (layout.joystick.scale || 1),
      active: true,
    });
    const nx = dx / maxR;
    const ny = dy / maxR;
    const sprint = dist > maxR * 0.86 && ny < -0.55;
    onMove(nx, ny, sprint);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== movePointerId.current) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    updateStick(e.clientX, e.clientY, rect.width / 2);
  };

  const handleStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== movePointerId.current) return;
    e.preventDefault();
    e.stopPropagation();
    movePointerId.current = null;
    setKnob({ x: 0, y: 0, active: false });
    onMove(0, 0, false);
  };

  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (lookPointerId.current !== null) return;
    lookPointerId.current = e.pointerId;
    safeCapture(e.currentTarget, e.pointerId);
    lastLook.current = { x: e.clientX, y: e.clientY };
    lookStart.current = { x: e.clientX, y: e.clientY, time: performance.now(), moved: 0 };
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== lookPointerId.current) return;
    e.preventDefault();
    const dx = e.clientX - lastLook.current.x;
    const dy = e.clientY - lastLook.current.y;
    lastLook.current = { x: e.clientX, y: e.clientY };
    lookStart.current.moved += Math.hypot(dx, dy);
    onLookDelta(dx, dy);
  };

  const handleLookUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== lookPointerId.current) return;
    lookPointerId.current = null;
    const elapsed = performance.now() - lookStart.current.time;
    if (lookStart.current.moved < 14 && elapsed < 320) {
      onTapWorld(e.clientX, e.clientY);
    }
  };

  const handleFireDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (firePointerId.current !== null) return;
    firePointerId.current = e.pointerId;
    lastFireLook.current = { x: e.clientX, y: e.clientY };
    safeCapture(e.currentTarget, e.pointerId);
    onFire(true);
  };

  const handleFireMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerId !== firePointerId.current) return;
    e.preventDefault();
    e.stopPropagation();
    // Allow subtle aim tracking while holding the fire button (COD:M feel)
    const dx = e.clientX - lastFireLook.current.x;
    const dy = e.clientY - lastFireLook.current.y;
    lastFireLook.current = { x: e.clientX, y: e.clientY };
    if (lookPointerId.current === null && (dx !== 0 || dy !== 0)) {
      onLookDelta(dx, dy);
    }
  };

  const handleFireUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerId !== firePointerId.current) return;
    e.preventDefault();
    e.stopPropagation();
    firePointerId.current = null;
    onFire(false);
  };

  // Trigger instant actions on pointerDown so multi-touch never suppresses/delays them behind synthetic click events
  const instantTap =
    (action: () => void) => (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      action();
    };

  const placeStyle = (id: keyof MobileHudLayout): React.CSSProperties => {
    const p = layout[id];
    return {
      left: `${(p.xPct * 100).toFixed(2)}%`,
      top: `${(p.yPct * 100).toFixed(2)}%`,
      transform: `translate(-50%, -50%) scale(${p.scale})`,
      opacity: p.opacity,
    };
  };

  return (
    <div
      className="fixed inset-0 z-10 pointer-events-none select-none touch-none"
      data-testid="touch-controls"
    >
      {/* Full play-area touch look / tap-to-pickup surface (under thumb buttons) */}
      <div
        className="absolute top-12 right-0 bottom-0 left-0 pointer-events-auto touch-none"
        onPointerDown={handleLookDown}
        onPointerMove={handleLookMove}
        onPointerUp={handleLookUp}
        onPointerCancel={handleLookUp}
        onLostPointerCapture={handleLookUp}
        aria-label="Touch look and weapon tap area"
      />

      {/* Customizable movement joystick */}
      <div
        className="fixed w-24 h-24 rounded-full pointer-events-auto flex items-center justify-center touch-none"
        data-testid="touch-btn-joystick"
        style={{
          ...placeStyle('joystick'),
          backgroundColor: 'rgba(18, 22, 16, 0.34)',
          border: '2px solid rgba(235, 238, 226, 0.30)',
        }}
        onPointerDown={handleStickDown}
        onPointerMove={handleStickMove}
        onPointerUp={handleStickUp}
        onPointerCancel={handleStickUp}
        onLostPointerCapture={handleStickUp}
        role="group"
        aria-label="Movement joystick"
      >
        <div className="absolute w-10 h-px bg-white/15" />
        <div className="absolute h-10 w-px bg-white/15" />
        <div
          className="w-9 h-9 rounded-full transition-colors"
          style={{
            transform: `translate(${knob.x}px, ${knob.y}px)`,
            backgroundColor: knob.active ? 'rgba(217, 178, 90, 0.88)' : 'rgba(238, 241, 232, 0.44)',
            border: '2px solid rgba(20, 24, 18, 0.5)',
          }}
        />
      </div>

      {/* Icon-only contextual pickup button (instant multi-touch safe) */}
      {hud.canPickup && !hud.hasWeapon && (
        <button
          type="button"
          data-testid="touch-btn-pickup"
          onPointerDown={instantTap(onPickup)}
          className="fixed pointer-events-auto touch-none w-12 h-12 rounded-full flex items-center justify-center text-[#171b14] bg-[#d9b25a] active:bg-[#e7c46f] shadow-md"
          style={{
            ...placeStyle('pickup'),
            border: '2px solid rgba(248, 245, 232, 0.65)',
          }}
          aria-label={`Pick up ${hud.pickupLabel}`}
        >
          <Hand className="w-5 h-5 stroke-[2.2]" />
        </button>
      )}

      {/* Icon-only Reload button (instant multi-touch safe) */}
      {hud.hasWeapon && (
        <button
          type="button"
          data-testid="touch-btn-reload"
          onPointerDown={instantTap(onReload)}
          className="fixed pointer-events-auto touch-none w-11 h-11 rounded-full flex items-center justify-center text-[#eef1e8] active:scale-95"
          style={{
            ...placeStyle('reload'),
            backgroundColor: 'rgba(18, 22, 16, 0.58)',
            border: '1.5px solid rgba(235, 238, 226, 0.36)',
          }}
          aria-label="Reload"
        >
          <RotateCw className="w-5 h-5" />
        </button>
      )}

      {/* Icon-only Crouch / Stand toggle button (instant multi-touch safe) */}
      <button
        type="button"
        data-testid="touch-btn-crouch"
        onPointerDown={instantTap(onToggleCrouch)}
        className="fixed pointer-events-auto touch-none w-11 h-11 rounded-full flex items-center justify-center active:scale-95"
        style={{
          ...placeStyle('crouch'),
          backgroundColor: hud.crouching ? 'rgba(217, 178, 90, 0.9)' : 'rgba(18, 22, 16, 0.62)',
          color: hud.crouching ? '#171b14' : '#eef1e8',
          border: '1.5px solid rgba(235, 238, 226, 0.36)',
        }}
        aria-label={hud.crouching ? 'Stand up' : 'Crouch'}
      >
        {hud.crouching ? <StandIcon className="w-5 h-5" /> : <CrouchIcon className="w-5 h-5" />}
      </button>

      {/* Icon-only ADS button (instant multi-touch safe) */}
      {hud.hasWeapon && (
        <button
          type="button"
          data-testid="touch-btn-ads"
          onPointerDown={instantTap(onToggleAds)}
          className="fixed pointer-events-auto touch-none w-11 h-11 rounded-full flex items-center justify-center active:scale-95"
          style={{
            ...placeStyle('ads'),
            backgroundColor: hud.ads ? 'rgba(217, 178, 90, 0.9)' : 'rgba(18, 22, 16, 0.58)',
            color: hud.ads ? '#171b14' : '#eef1e8',
            border: '1.5px solid rgba(235, 238, 226, 0.36)',
          }}
          aria-label="Toggle aim down sights"
        >
          <Focus className="w-5 h-5" />
        </button>
      )}

      {/* Icon-only Jump button (instant multi-touch safe) */}
      <button
        type="button"
        data-testid="touch-btn-jump"
        onPointerDown={instantTap(onJump)}
        className="fixed pointer-events-auto touch-none w-11 h-11 rounded-full flex items-center justify-center text-[#eef1e8] active:scale-95"
        style={{
          ...placeStyle('jump'),
          backgroundColor: 'rgba(18, 22, 16, 0.58)',
          border: '1.5px solid rgba(235, 238, 226, 0.36)',
        }}
        aria-label="Jump"
      >
        <ArrowUp className="w-5 h-5 stroke-[2.3]" />
      </button>

      {/* Icon-only Fire button (independent pointerId + aim-while-firing support) */}
      {hud.hasWeapon && (
        <button
          type="button"
          data-testid="touch-btn-fire"
          onPointerDown={handleFireDown}
          onPointerMove={handleFireMove}
          onPointerUp={handleFireUp}
          onPointerCancel={handleFireUp}
          onLostPointerCapture={handleFireUp}
          className="fixed pointer-events-auto touch-none w-14 h-14 rounded-full flex items-center justify-center text-[#171b14] active:scale-95 shadow-lg"
          style={{
            ...placeStyle('fire'),
            backgroundColor: 'rgba(217, 178, 90, 0.88)',
            border: '2px solid rgba(248, 245, 232, 0.65)',
          }}
          aria-label="Fire weapon"
        >
          <Crosshair className="w-6 h-6 stroke-[2.2]" />
        </button>
      )}
    </div>
  );
}
