import { useRef, useState } from 'react';
import { ArrowUp, Crosshair, Focus, Hand, Lock, RotateCcw, RotateCw } from 'lucide-react';
import { CrouchIcon } from './MobileIcons';
import { M1GarandIcon } from './M1GarandIcon';
import {
  HUD_CONTROL_IDS,
  HUD_CONTROL_LABELS,
  HUD_OPACITY_MAX,
  HUD_OPACITY_MIN,
  HUD_SCALE_MAX,
  HUD_SCALE_MIN,
  clampHudControlOpacity,
  clampHudControlPos,
  clampHudControlScale,
  getDefaultHudLayout,
  type HudControlId,
  type HudOrientation,
  type MobileHudLayout,
} from '../game/mobileHudLayout';
import type { HudSnapshot } from '../game/types';

interface MobileHudEditorProps {
  hud: HudSnapshot;
  orientation: HudOrientation;
  initialLayout: MobileHudLayout;
  onSave: (layout: MobileHudLayout) => void;
  onCancel: () => void;
}

export function MobileHudEditor({
  hud,
  orientation,
  initialLayout,
  onSave,
  onCancel,
}: MobileHudEditorProps) {
  const [draft, setDraft] = useState<MobileHudLayout>(() => {
    const copy = {} as MobileHudLayout;
    for (const id of HUD_CONTROL_IDS) {
      copy[id] = { ...initialLayout[id] };
    }
    return copy;
  });
  const [selected, setSelected] = useState<HudControlId>('fire');
  const draggingRef = useRef<{
    id: HudControlId;
    pointerId: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  const selectedPlacement = draft[selected];

  const handleControlDown = (id: HudControlId, e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    setSelected(id);
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    const currentPxX = draft[id].xPct * w;
    const currentPxY = draft[id].yPct * h;
    draggingRef.current = {
      id,
      pointerId: e.pointerId,
      offsetX: currentPxX - e.clientX,
      offsetY: currentPxY - e.clientY,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleControlMove = (id: HudControlId, e: React.PointerEvent<HTMLDivElement>) => {
    const drag = draggingRef.current;
    if (!drag || drag.id !== id || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    const next = clampHudControlPos(
      (e.clientX + drag.offsetX) / w,
      (e.clientY + drag.offsetY) / h
    );
    setDraft((prev) => ({
      ...prev,
      [id]: { ...prev[id], xPct: next.xPct, yPct: next.yPct },
    }));
  };

  const handleControlUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = draggingRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    draggingRef.current = null;
  };

  const updateSelected = (patch: { scale?: number; opacity?: number }) => {
    setDraft((prev) => ({
      ...prev,
      [selected]: {
        ...prev[selected],
        scale:
          patch.scale !== undefined
            ? clampHudControlScale(patch.scale)
            : prev[selected].scale,
        opacity:
          patch.opacity !== undefined
            ? clampHudControlOpacity(patch.opacity)
            : prev[selected].opacity,
      },
    }));
  };

  const handleReset = () => {
    setDraft(getDefaultHudLayout(orientation));
  };

  const renderControlPreview = (id: HudControlId) => {
    switch (id) {
      case 'joystick':
        return (
          <div
            className="w-24 h-24 rounded-full flex items-center justify-center relative"
            style={{
              backgroundColor: 'rgba(18, 22, 16, 0.44)',
              border: '2px solid rgba(235, 238, 226, 0.38)',
            }}
          >
            <div className="absolute w-10 h-px bg-white/20" />
            <div className="absolute h-10 w-px bg-white/20" />
            <div
              className="w-9 h-9 rounded-full"
              style={{
                backgroundColor: 'rgba(238, 241, 232, 0.48)',
                border: '2px solid rgba(20, 24, 18, 0.5)',
              }}
            />
          </div>
        );
      case 'fire':
        return (
          <div
            className="w-14 h-14 rounded-full flex items-center justify-center text-[#171b14]"
            style={{
              backgroundColor: 'rgba(217, 178, 90, 0.9)',
              border: '2px solid rgba(248, 245, 232, 0.72)',
            }}
          >
            <Crosshair className="w-6 h-6 stroke-[2.2]" />
          </div>
        );
      case 'ads':
        return (
          <div
            className="w-11 h-11 rounded-full flex items-center justify-center text-[#eef1e8]"
            style={{
              backgroundColor: 'rgba(18, 22, 16, 0.65)',
              border: '1.5px solid rgba(235, 238, 226, 0.42)',
            }}
          >
            <Focus className="w-5 h-5" />
          </div>
        );
      case 'jump':
        return (
          <div
            className="w-11 h-11 rounded-full flex items-center justify-center text-[#eef1e8]"
            style={{
              backgroundColor: 'rgba(18, 22, 16, 0.65)',
              border: '1.5px solid rgba(235, 238, 226, 0.42)',
            }}
          >
            <ArrowUp className="w-5 h-5 stroke-[2.3]" />
          </div>
        );
      case 'crouch':
        return (
          <div
            className="w-11 h-11 rounded-full flex items-center justify-center text-[#eef1e8]"
            style={{
              backgroundColor: 'rgba(18, 22, 16, 0.65)',
              border: '1.5px solid rgba(235, 238, 226, 0.42)',
            }}
          >
            <CrouchIcon className="w-5 h-5" />
          </div>
        );
      case 'reload':
        return (
          <div
            className="w-11 h-11 rounded-full flex items-center justify-center text-[#eef1e8]"
            style={{
              backgroundColor: 'rgba(18, 22, 16, 0.65)',
              border: '1.5px solid rgba(235, 238, 226, 0.42)',
            }}
          >
            <RotateCw className="w-5 h-5" />
          </div>
        );
      case 'pickup':
        return (
          <div
            className="w-12 h-12 rounded-full flex items-center justify-center text-[#171b14] bg-[#d9b25a]"
            style={{ border: '2px solid rgba(248, 245, 232, 0.72)' }}
          >
            <Hand className="w-5 h-5 stroke-[2.2]" />
          </div>
        );
      case 'weapon':
        return (
          <div
            className="w-[116px] h-[58px] rounded-sm px-2.5 py-2 flex flex-col items-end justify-between text-[#f4f6ef]"
            style={{
              backgroundColor: 'rgba(18, 22, 16, 0.72)',
              border: '1.5px solid rgba(235, 238, 226, 0.42)',
            }}
          >
            <M1GarandIcon
              src={hud.weaponIconPath}
              alt={hud.weaponName}
              className="w-[78px] h-5"
            />
            <div className="flex items-baseline gap-1 leading-none">
              <span className="hud-num text-xl font-semibold">
                {hud.hasWeapon ? hud.ammo : 8}
              </span>
              <span className="hud-num text-[11px] text-[#d6dbc9]">
                / {hud.reserve}
              </span>
            </div>
          </div>
        );
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 select-none overflow-hidden"
      style={{ backgroundColor: 'rgba(14, 18, 12, 0.48)' }}
      data-testid="mobile-hud-editor"
      role="dialog"
      aria-modal="true"
      aria-label="Customize mobile HUD layout"
    >
      {/* Subtle alignment grid lines */}
      <div
        className="absolute inset-0 pointer-events-none opacity-20"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(255,255,255,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.22) 1px, transparent 1px)',
          backgroundSize: '10% 10%',
        }}
      />

      {/* Locked Health & KO reference block */}
      <div
        className="fixed top-4 left-4 flex items-center gap-2 px-2.5 py-1.5 rounded-sm pointer-events-none opacity-80"
        style={{
          backgroundColor: 'rgba(18, 22, 16, 0.72)',
          border: '1px dashed rgba(255,255,255,0.32)',
        }}
      >
        <Lock className="w-3.5 h-3.5 text-[#cfd4c5]" />
        <div className="text-[10px] uppercase tracking-wider text-[#eef1e8] whitespace-nowrap">
          Health · Locked ({hud.hp})
        </div>
      </div>

      {/* Compact floating editor bar centered cleanly clear of locked badges */}
      <div
        className="fixed left-1/2 top-16 [@media(max-height:520px)]:top-3 z-50 w-[min(94vw,470px)] [@media(max-height:520px)]:w-[min(64vw,420px)] rounded-sm px-3.5 py-2.5 [@media(max-height:520px)]:px-3 [@media(max-height:520px)]:py-2 text-[#eef1e8] shadow-xl"
        style={{
          transform: 'translateX(-50%)',
          backgroundColor: 'rgba(28, 34, 25, 0.94)',
          border: '1px solid rgba(217, 178, 90, 0.45)',
        }}
      >
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-baseline gap-2 min-w-0">
            <span className="display-font text-sm font-bold tracking-[0.1em] uppercase text-[#d9b25a] whitespace-nowrap">
              HUD Editor
            </span>
            <span className="text-[11px] text-[#d6dbc9] truncate">
              {HUD_CONTROL_LABELS[selected]} ({orientation})
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleReset}
              className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide rounded-xs bg-white/10 hover:bg-white/20 flex items-center gap-1 cursor-pointer"
              aria-label="Reset layout to default"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide rounded-xs bg-white/10 hover:bg-white/20 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onSave(draft)}
              className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide rounded-xs bg-[#d9b25a] hover:bg-[#e7c46f] text-[#171b14] cursor-pointer"
              data-testid="hud-editor-save"
            >
              Save
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-[11px]">
          <label className="flex flex-col gap-1">
            <span className="flex justify-between text-[#cfd4c5]">
              <span>Size</span>
              <span className="hud-num text-[#eef1e8]">
                {Math.round(selectedPlacement.scale * 100)}%
              </span>
            </span>
            <input
              type="range"
              min={HUD_SCALE_MIN}
              max={HUD_SCALE_MAX}
              step={0.05}
              value={selectedPlacement.scale}
              onChange={(e) => updateSelected({ scale: parseFloat(e.target.value) })}
              className="w-full accent-[#d9b25a] cursor-pointer"
              aria-label="Selected control size"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="flex justify-between text-[#cfd4c5]">
              <span>Opacity</span>
              <span className="hud-num text-[#eef1e8]">
                {Math.round(selectedPlacement.opacity * 100)}%
              </span>
            </span>
            <input
              type="range"
              min={HUD_OPACITY_MIN}
              max={HUD_OPACITY_MAX}
              step={0.05}
              value={selectedPlacement.opacity}
              onChange={(e) => updateSelected({ opacity: parseFloat(e.target.value) })}
              className="w-full accent-[#d9b25a] cursor-pointer"
              aria-label="Selected control opacity"
            />
          </label>
        </div>
      </div>

      {/* Draggable touch controls */}
      {HUD_CONTROL_IDS.map((id) => {
        const p = draft[id];
        const isSelected = selected === id;
        return (
          <div
            key={id}
            data-testid={`hud-edit-${id}`}
            onPointerDown={(e) => handleControlDown(id, e)}
            onPointerMove={(e) => handleControlMove(id, e)}
            onPointerUp={handleControlUp}
            onPointerCancel={handleControlUp}
            className="fixed touch-none cursor-grab active:cursor-grabbing flex flex-col items-center"
            style={{
              left: `${(p.xPct * 100).toFixed(2)}%`,
              top: `${(p.yPct * 100).toFixed(2)}%`,
              transform: `translate(-50%, -50%) scale(${p.scale})`,
              opacity: p.opacity,
              zIndex: isSelected ? 48 : 44,
            }}
          >
            <div
              className={id === 'weapon' ? 'rounded-sm p-1' : 'rounded-full p-1'}
              style={{
                outline: isSelected
                  ? '2px dashed rgba(217, 178, 90, 0.95)'
                  : '1px dashed rgba(255, 255, 255, 0.35)',
                outlineOffset: '3px',
              }}
            >
              {renderControlPreview(id)}
            </div>
            <span
              className="mt-1 px-1.5 py-0.5 rounded-xs text-[9px] uppercase tracking-wider font-semibold text-[#eef1e8] whitespace-nowrap"
              style={{ backgroundColor: 'rgba(16, 20, 14, 0.78)' }}
            >
              {HUD_CONTROL_LABELS[id]}
            </span>
          </div>
        );
      })}
    </div>
  );
}
