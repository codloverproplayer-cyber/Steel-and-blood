import { Hand, Pause, SlidersHorizontal, Smartphone, Volume2, VolumeX } from 'lucide-react';
import { type RefObject, useEffect, useState } from 'react';
import type { HudControlPlacement } from '../game/mobileHudLayout';
import type { HudSnapshot } from '../game/types';
import { M1GarandIcon } from './M1GarandIcon';

interface PlayingHudProps {
  hud: HudSnapshot;
  weaponLayout: HudControlPlacement;
  hideWeaponDisplay?: boolean;
  pickupPromptRef: RefObject<HTMLButtonElement | null>;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onPickup: () => void;
  onOpenHudEditor: () => void;
}

export function PlayingHud({
  hud,
  weaponLayout,
  hideWeaponDisplay = false,
  pickupPromptRef,
  onToggleMute,
  onTogglePause,
  onPickup,
  onOpenHudEditor,
}: PlayingHudProps) {
  const [markerVisible, setMarkerVisible] = useState(false);

  useEffect(() => {
    if (hud.hitMarkerId <= 0) return;
    setMarkerVisible(true);
    const timer = window.setTimeout(() => setMarkerVisible(false), 140);
    return () => window.clearTimeout(timer);
  }, [hud.hitMarkerId]);

  const gap = hud.spreadPx;
  const lineColor = hud.hasWeapon ? 'rgba(246, 248, 240, 0.92)' : 'rgba(246, 248, 240, 0.65)';
  const markerColor = hud.hitMarkerCrit ? '#e05236' : '#f7f8f0';

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none hud-text-shadow">
      {/* Top-Left minimal perimeter readout: KOs & Dummy range */}
      <div
        className="absolute top-4 left-4 sm:top-5 sm:left-6 flex items-center gap-3.5 px-3 py-2 rounded-sm min-w-[116px]"
        style={{
          backgroundColor: 'rgba(18, 22, 16, 0.56)',
          marginTop: 'env(safe-area-inset-top)',
          marginLeft: 'env(safe-area-inset-left)',
        }}
      >
        <div className="leading-none">
          <div
            className="hud-num text-2xl sm:text-3xl font-semibold leading-none text-[#f4f6ef]"
            data-testid="ko-count"
          >
            {hud.kos}
          </div>
          <div className="text-[10px] tracking-[0.14em] uppercase text-[#d9b25a] mt-1">
            KO
          </div>
        </div>
        <div className="h-7 w-px bg-white/15" aria-hidden="true" />
        <div className="flex flex-col text-xs leading-tight text-[#eef1e8]">
          <span className="hud-num font-semibold">{hud.dummyDistance}m</span>
          <span className="text-[#d6dbc9] whitespace-nowrap">
            {hud.dummyAlive ? `${hud.dummyHp} HP` : `${hud.dummyRespawnSec.toFixed(1)}s`}
          </span>
        </div>
      </div>

      {/* Top-Right compact utility buttons */}
      <div
        className="absolute top-4 right-4 sm:top-5 sm:right-6 flex items-center gap-2"
        style={{
          marginTop: 'env(safe-area-inset-top)',
          marginRight: 'env(safe-area-inset-right)',
        }}
      >
        {hud.isTouchActive && (
          <>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenHudEditor();
              }}
              className="pointer-events-auto w-9 h-9 rounded-sm flex items-center justify-center text-[#f4f6ef] hover:bg-white/20 cursor-pointer"
              style={{ backgroundColor: 'rgba(18, 22, 16, 0.62)' }}
              aria-label="Customize mobile HUD layout"
              title="Customize HUD"
              data-testid="open-hud-editor"
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                void (async () => {
                  try {
                    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
                      await document.documentElement.requestFullscreen();
                    }
                    const ori = screen.orientation as unknown as {
                      lock?: (mode: string) => Promise<void>;
                    };
                    if (ori?.lock) {
                      await ori.lock('landscape');
                    }
                  } catch {
                    // Ignore browsers/iframes that disallow orientation lock
                  }
                })();
              }}
              className="pointer-events-auto w-9 h-9 rounded-sm flex items-center justify-center text-[#f4f6ef] hover:bg-white/20 cursor-pointer"
              style={{ backgroundColor: 'rgba(18, 22, 16, 0.62)' }}
              aria-label="Lock landscape mode"
              title="Landscape mode"
            >
              <Smartphone className="w-4 h-4 rotate-90" />
            </button>
          </>
        )}
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMute();
          }}
          className="pointer-events-auto w-9 h-9 rounded-sm flex items-center justify-center text-[#f4f6ef] hover:bg-white/20 cursor-pointer"
          style={{ backgroundColor: 'rgba(18, 22, 16, 0.62)' }}
          aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
        >
          {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onTogglePause();
          }}
          className="pointer-events-auto w-9 h-9 rounded-sm flex items-center justify-center text-[#f4f6ef] hover:bg-white/20 cursor-pointer"
          style={{ backgroundColor: 'rgba(18, 22, 16, 0.62)' }}
          aria-label="Pause game"
        >
          <Pause className="w-4 h-4" />
        </button>
      </div>

      {/* Exact (0, 0) center crosshair & hitmarker (dark stroke backing for bright skies) */}
      <div
        className="fixed left-1/2 top-1/2 pointer-events-none"
        style={{ transform: 'translate(-50%, -50%)' }}
      >
        {!hud.ads && (
          <svg width="144" height="144" viewBox="-72 -72 144 144" className="overflow-visible">
            <circle cx="0" cy="0" r={hud.hasWeapon ? 2.6 : 3.0} fill="rgba(16, 20, 14, 0.72)" />
            <circle cx="0" cy="0" r={hud.hasWeapon ? 1.8 : 2.1} fill={lineColor} />
            {hud.hasWeapon && (
              <>
                <g stroke="rgba(16, 20, 14, 0.72)" strokeWidth="3.6" strokeLinecap="round">
                  <line x1={-gap - 8} y1="0" x2={-gap} y2="0" />
                  <line x1={gap} y1="0" x2={gap + 8} y2="0" />
                  <line x1="0" y1={-gap - 8} x2="0" y2={-gap} />
                  <line x1="0" y1={gap} x2="0" y2={gap + 8} />
                </g>
                <g stroke={lineColor} strokeWidth="1.8" strokeLinecap="round">
                  <line x1={-gap - 8} y1="0" x2={-gap} y2="0" />
                  <line x1={gap} y1="0" x2={gap + 8} y2="0" />
                  <line x1="0" y1={-gap - 8} x2="0" y2={-gap} />
                  <line x1="0" y1={gap} x2="0" y2={gap + 8} />
                </g>
              </>
            )}
          </svg>
        )}

        {markerVisible && (
          <svg
            width="44"
            height="44"
            viewBox="-22 -22 44 44"
            className="absolute left-1/2 top-1/2"
            style={{ transform: 'translate(-50%, -50%)' }}
          >
            <g stroke="rgba(12,14,10,0.7)" strokeWidth={hud.hitMarkerCrit ? '4.4' : '3.6'} strokeLinecap="round">
              <line x1="-11" y1="-11" x2="-4" y2="-4" />
              <line x1="11" y1="-11" x2="4" y2="-4" />
              <line x1="-11" y1="11" x2="-4" y2="4" />
              <line x1="11" y1="11" x2="4" y2="4" />
            </g>
            <g stroke={markerColor} strokeWidth={hud.hitMarkerCrit ? '2.6' : '2'} strokeLinecap="round">
              <line x1="-11" y1="-11" x2="-4" y2="-4" />
              <line x1="11" y1="-11" x2="4" y2="-4" />
              <line x1="-11" y1="11" x2="-4" y2="4" />
              <line x1="11" y1="11" x2="4" y2="4" />
            </g>
          </svg>
        )}
      </div>

      {/* World-anchored diegetic pickup prompt riding directly over the grounded rifle (sideview icon) */}
      <button
        ref={pickupPromptRef}
        type="button"
        tabIndex={-1}
        data-testid="gun-pickup-prompt"
        aria-label="Pick up M1 Garand"
        onClick={(e) => {
          e.currentTarget.blur();
          onPickup();
        }}
        className="fixed left-0 top-0 flex items-center gap-2 whitespace-nowrap px-1.5 py-0.5 text-[#f4f6ef] cursor-pointer will-change-transform drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)]"
        style={{
          opacity: 0,
          visibility: 'hidden',
          pointerEvents: 'none',
          transform: 'translate3d(-999px, -999px, 0) translate(-50%, -100%)',
        }}
      >
        {hud.canPickup &&
          (hud.isTouchActive ? (
            <span className="p-1 bg-[#d9b25a] text-[#171b14] rounded-xs shadow-sm flex items-center justify-center">
              <Hand className="w-3.5 h-3.5" />
            </span>
          ) : (
            <span className="hud-num px-1.5 py-0.5 text-[11px] leading-none bg-[#d9b25a] text-[#171b14] rounded-xs font-semibold shadow-sm">
              E
            </span>
          ))}
        <M1GarandIcon
          src={hud.weaponIconPath}
          alt={hud.pickupLabel}
          className="w-20 h-6"
        />
      </button>

      {/* Brief subtle click-to-aim cue when pointer unlocked on desktop */}
      {!hud.isTouchActive && !hud.pointerLocked && hud.phase === 'playing' && (
        <div
          className="fixed left-1/2 top-5 pointer-events-none text-[11px] tracking-wide px-3 py-1 rounded-sm text-[#f0f2ea]"
          style={{
            transform: 'translateX(-50%)',
            backgroundColor: 'rgba(18, 22, 16, 0.5)',
          }}
        >
          Click canvas to lock mouse · or drag to look
        </div>
      )}

      {/* Bottom-Left player vitality + small FPS readout directly beneath the card */}
      {!hud.isTouchActive ? (
        <div
          className="absolute bottom-3 left-6 flex flex-col items-start gap-1"
          style={{
            marginBottom: 'env(safe-area-inset-bottom)',
            marginLeft: 'env(safe-area-inset-left)',
          }}
        >
          <div
            className="flex flex-col gap-1.5 px-3.5 py-2.5 rounded-sm w-[176px]"
            style={{ backgroundColor: 'rgba(18, 22, 16, 0.58)' }}
          >
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1.5">
                <span className="hud-num text-3xl font-semibold leading-none text-[#f4f6ef]">
                  {hud.hp}
                </span>
                <span className="text-[11px] uppercase tracking-[0.14em] text-[#dde1d5]">
                  HP
                </span>
              </div>
              <span className="text-[11px] uppercase tracking-wider text-[#cfd4c5]">
                {hud.crouching ? 'Crouch' : hud.sprinting ? 'Sprint' : 'Stand'}
              </span>
            </div>
            <div className="w-full h-1.5 bg-black/50 overflow-hidden rounded-xs">
              <div
                className="h-full bg-[#e6ebe0] transition-[width] duration-75"
                style={{ width: `${Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100))}%` }}
              />
            </div>
          </div>
          <div
            className="hud-num text-[11px] leading-none tracking-wider text-[#e2e6da]/80 px-0.5"
            data-testid="fps-counter"
          >
            {hud.fps} FPS
          </div>
        </div>
      ) : (
        <div
          className="absolute bottom-1.5 left-3 hud-num text-[10px] leading-none tracking-wider text-[#e2e6da]/80"
          style={{
            marginBottom: 'env(safe-area-inset-bottom)',
            marginLeft: 'env(safe-area-inset-left)',
          }}
          data-testid="fps-counter"
        >
          {hud.fps} FPS
        </div>
      )}

      {/* Weapon & ammo readout — fixed height with always-reserved reload bar slot so reloading NEVER shifts layout */}
      {!hideWeaponDisplay && (
      <div
        data-testid="weapon-display"
        className={`absolute ${
          hud.isTouchActive ? '' : 'bottom-5 right-6'
        } flex flex-col items-end justify-between px-3.5 py-2.5 [@media(max-height:520px)]:px-2.5 [@media(max-height:520px)]:py-2 rounded-sm ${
          hud.isTouchActive
            ? 'w-[126px] h-[68px] [@media(max-height:520px)]:w-[116px] [@media(max-height:520px)]:h-[58px]'
            : 'w-[164px] h-[94px]'
        }`}
        style={
          hud.isTouchActive
            ? {
                backgroundColor: 'rgba(18, 22, 16, 0.58)',
                left: `${(weaponLayout.xPct * 100).toFixed(2)}%`,
                top: `${(weaponLayout.yPct * 100).toFixed(2)}%`,
                transform: `translate(-50%, -50%) scale(${weaponLayout.scale})`,
                opacity: weaponLayout.opacity,
              }
            : { backgroundColor: 'rgba(18, 22, 16, 0.58)' }
        }
      >
        {/* Top row: side-profile M1 Garand icon (or subtle unarmed placeholder) */}
        <div className="flex items-center justify-end w-full h-6 [@media(max-height:520px)]:h-5">
          {hud.hasWeapon ? (
            <M1GarandIcon
              src={hud.weaponIconPath}
              alt={hud.weaponName}
              className={`${
                hud.isTouchActive ? 'w-[88px] h-6 [@media(max-height:520px)]:w-[78px] [@media(max-height:520px)]:h-5' : 'w-[116px] h-7'
              }`}
            />
          ) : (
            <span className="text-[10px] uppercase tracking-[0.16em] text-[#cfd4c5]/80">
              Unarmed
            </span>
          )}
        </div>

        {/* Middle row: ammo count (keeps stable height even when unarmed) */}
        <div className="flex items-baseline justify-end gap-1.5 leading-none w-full">
          {hud.hasWeapon ? (
            <>
              <span
                className={`hud-num ${
                  hud.isTouchActive ? 'text-2xl [@media(max-height:520px)]:text-xl' : 'text-3xl'
                } font-semibold ${hud.ammo <= 3 ? 'text-[#e05236]' : 'text-[#f4f6ef]'}`}
                data-testid="ammo-count"
              >
                {hud.ammo}
              </span>
              <span className="hud-num text-xs sm:text-sm text-[#d6dbc9]">
                / {hud.reserve}
              </span>
            </>
          ) : (
            <span className="hud-num text-lg text-[#cfd4c5]/45">—</span>
          )}
        </div>

        {/* Always-reserved reload progress bar slot (zero layout shift!) */}
        <div
          className={`w-full h-1 rounded-xs overflow-hidden bg-black/50 transition-opacity duration-100 ${
            hud.hasWeapon && hud.reloading ? 'opacity-100' : 'opacity-0'
          }`}
          aria-hidden={!hud.reloading}
        >
          <div
            className="h-full bg-[#d9b25a]"
            style={{ width: `${Math.round((hud.reloading ? hud.reloadProgress : 0) * 100)}%` }}
          />
        </div>
      </div>
      )}
    </div>
  );
}
