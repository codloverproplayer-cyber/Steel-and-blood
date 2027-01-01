import { useRef, useState } from 'react';
import { Crosshair, Hand, RotateCw } from 'lucide-react';
import type { HudSnapshot } from '../game/types';

interface TouchControlsProps {
  hud: HudSnapshot;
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

const STICK_RADIUS = 46;

export function TouchControls({
  hud,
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

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (movePointerId.current !== null) return;
    movePointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    moveOrigin.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    updateStick(e.clientX, e.clientY);
  };

  const updateStick = (cx: number, cy: number) => {
    let dx = cx - moveOrigin.current.x;
    let dy = cy - moveOrigin.current.y;
    const dist = Math.hypot(dx, dy);
    if (dist > STICK_RADIUS) {
      dx = (dx / dist) * STICK_RADIUS;
      dy = (dy / dist) * STICK_RADIUS;
    }
    setKnob({ x: dx, y: dy, active: true });
    const nx = dx / STICK_RADIUS;
    const ny = dy / STICK_RADIUS;
    const sprint = dist > STICK_RADIUS * 0.86 && ny < -0.55;
    onMove(nx, ny, sprint);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== movePointerId.current) return;
    e.stopPropagation();
    updateStick(e.clientX, e.clientY);
  };

  const handleStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== movePointerId.current) return;
    e.stopPropagation();
    movePointerId.current = null;
    setKnob({ x: 0, y: 0, active: false });
    onMove(0, 0, false);
  };

  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== null) return;
    lookPointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    lastLook.current = { x: e.clientX, y: e.clientY };
    lookStart.current = { x: e.clientX, y: e.clientY, time: performance.now(), moved: 0 };
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== lookPointerId.current) return;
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

  const stopBubble = (e: React.PointerEvent) => e.stopPropagation();

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none" data-testid="touch-controls">
      {/* Full play-area touch look / tap-to-pickup surface (under thumb buttons) */}
      <div
        className="absolute top-12 right-0 bottom-0 left-0 pointer-events-auto"
        onPointerDown={handleLookDown}
        onPointerMove={handleLookMove}
        onPointerUp={handleLookUp}
        onPointerCancel={handleLookUp}
        aria-label="Touch look and weapon tap area"
      />

      {/* Left thumb virtual movement joystick (compacts neatly in phone landscape) */}
      <div
        className="absolute bottom-5 left-5 [@media(max-height:520px)]:bottom-3 [@media(max-height:520px)]:left-4 w-28 h-28 [@media(max-height:520px)]:w-24 [@media(max-height:520px)]:h-24 rounded-full pointer-events-auto flex items-center justify-center"
        style={{
          backgroundColor: 'rgba(18, 22, 16, 0.34)',
          border: '2px solid rgba(235, 238, 226, 0.30)',
          marginBottom: 'env(safe-area-inset-bottom)',
          marginLeft: 'env(safe-area-inset-left)',
        }}
        onPointerDown={handleStickDown}
        onPointerMove={handleStickMove}
        onPointerUp={handleStickUp}
        onPointerCancel={handleStickUp}
        role="group"
        aria-label="Movement joystick"
      >
        <div className="absolute w-12 h-px bg-white/15" />
        <div className="absolute h-12 w-px bg-white/15" />
        <div
          className="w-11 h-11 [@media(max-height:520px)]:w-9 [@media(max-height:520px)]:h-9 rounded-full transition-colors"
          style={{
            transform: `translate(${knob.x}px, ${knob.y}px)`,
            backgroundColor: knob.active ? 'rgba(217, 178, 90, 0.88)' : 'rgba(238, 241, 232, 0.44)',
            border: '2px solid rgba(20, 24, 18, 0.5)',
          }}
        />
      </div>

      {/* Right thumb tactical action cluster (compact horizontal ergonomics in landscape) */}
      <div
        className="absolute bottom-5 right-5 [@media(max-height:520px)]:bottom-3 [@media(max-height:520px)]:right-4 flex flex-col items-end gap-2.5 [@media(max-height:520px)]:gap-1.5 pointer-events-none"
        style={{
          marginBottom: 'env(safe-area-inset-bottom)',
          marginRight: 'env(safe-area-inset-right)',
        }}
      >
        {/* Contextual quick pickup button alongside tapping directly on the 3D weapon */}
        {hud.canPickup && !hud.hasWeapon && (
          <button
            type="button"
            onPointerDown={stopBubble}
            onClick={onPickup}
            className="pointer-events-auto flex items-center gap-2 px-4 h-11 rounded-sm font-semibold text-xs tracking-wider uppercase text-[#171b14] bg-[#d9b25a] active:bg-[#e7c46f] shadow-md"
            aria-label="Pick up M1 Carbine"
          >
            <Hand className="w-4 h-4" />
            <span>Pick Up</span>
          </button>
        )}

        <div className="flex items-end gap-2.5 [@media(max-height:520px)]:gap-2">
          {/* Secondary utility stack (Crouch + Reload) */}
          <div className="flex flex-col [@media(max-height:520px)]:flex-row gap-2">
            {hud.hasWeapon && (
              <button
                type="button"
                onPointerDown={stopBubble}
                onClick={onReload}
                className="pointer-events-auto w-11 h-11 rounded-full flex items-center justify-center text-[#eef1e8] active:scale-95"
                style={{
                  backgroundColor: 'rgba(18, 22, 16, 0.56)',
                  border: '1.5px solid rgba(235, 238, 226, 0.34)',
                }}
                aria-label="Reload"
              >
                <RotateCw className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onPointerDown={stopBubble}
              onClick={onToggleCrouch}
              className="pointer-events-auto px-3 h-11 rounded-full flex items-center justify-center text-[10px] font-semibold uppercase tracking-wide active:scale-95"
              style={{
                backgroundColor: hud.crouching ? 'rgba(217, 178, 90, 0.9)' : 'rgba(18, 22, 16, 0.62)',
                color: hud.crouching ? '#171b14' : '#eef1e8',
                border: '1.5px solid rgba(235, 238, 226, 0.36)',
              }}
              aria-label="Toggle crouch"
            >
              {hud.crouching ? 'Stand' : 'Crouch'}
            </button>
          </div>

          {/* Primary Jump + ADS + Fire cluster */}
          <div className="flex flex-col items-end gap-2 [@media(max-height:520px)]:gap-1.5">
            <div className="flex gap-2">
              {hud.hasWeapon && (
                <button
                  type="button"
                  onPointerDown={stopBubble}
                  onClick={onToggleAds}
                  className="pointer-events-auto w-12 h-12 [@media(max-height:520px)]:w-11 [@media(max-height:520px)]:h-11 rounded-full flex items-center justify-center text-[10px] font-semibold uppercase tracking-wide active:scale-95"
                  style={{
                    backgroundColor: hud.ads ? 'rgba(217, 178, 90, 0.9)' : 'rgba(18, 22, 16, 0.56)',
                    color: hud.ads ? '#171b14' : '#eef1e8',
                    border: '1.5px solid rgba(235, 238, 226, 0.36)',
                  }}
                  aria-label="Toggle aim down sights"
                >
                  ADS
                </button>
              )}
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onJump();
                }}
                className="pointer-events-auto w-12 h-12 [@media(max-height:520px)]:w-11 [@media(max-height:520px)]:h-11 rounded-full flex items-center justify-center text-[10px] font-semibold uppercase tracking-wide text-[#eef1e8] active:scale-95"
                style={{
                  backgroundColor: 'rgba(18, 22, 16, 0.56)',
                  border: '1.5px solid rgba(235, 238, 226, 0.36)',
                }}
                aria-label="Jump"
              >
                Jump
              </button>
            </div>

            {hud.hasWeapon && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  onFire(true);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  onFire(false);
                }}
                onPointerCancel={(e) => {
                  e.stopPropagation();
                  onFire(false);
                }}
                className="pointer-events-auto w-16 h-16 [@media(max-height:520px)]:w-14 [@media(max-height:520px)]:h-14 rounded-full flex items-center justify-center text-[#171b14] active:scale-95 shadow-lg"
                style={{
                  backgroundColor: 'rgba(217, 178, 90, 0.88)',
                  border: '2px solid rgba(248, 245, 232, 0.65)',
                }}
                aria-label="Fire weapon"
              >
                <Crosshair className="w-6 h-6 stroke-[2.2]" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
