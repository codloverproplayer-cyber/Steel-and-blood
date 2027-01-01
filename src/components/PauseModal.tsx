import type { ControlMode, HudSnapshot, QualityPreset } from '../game/types';

interface PauseModalProps {
  hud: HudSnapshot;
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
  onQuality: (preset: QualityPreset) => void;
  onSensitivity: (value: number) => void;
  onControlMode: (mode: ControlMode) => void;
  onRespawnDummy: () => void;
  onOpenHudEditor: () => void;
}

export function PauseModal({
  hud,
  onResume,
  onRestart,
  onTitle,
  onQuality,
  onSensitivity,
  onControlMode,
  onRespawnDummy,
  onOpenHudEditor,
}: PauseModalProps) {
  const accuracy =
    hud.shotsFired > 0 ? Math.round((hud.shotsHit / hud.shotsFired) * 100) : 0;

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      style={{
        backgroundColor: 'rgba(16, 20, 14, 0.72)',
        paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
      }}
      data-testid="pause-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Paused"
    >
      <div
        className="w-full max-w-[min(94vw,430px)] [@media(max-height:540px)]:max-w-[min(94vw,640px)] max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-sm p-4 sm:p-6 [@media(max-height:540px)]:p-3.5 text-[#eef1e8]"
        style={{
          backgroundColor: '#232820',
          border: '1px solid rgba(217, 178, 90, 0.35)',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.5)',
        }}
      >
        {/* Header */}
        <div className="flex items-baseline justify-between mb-3 sm:mb-4 [@media(max-height:540px)]:mb-2.5">
          <h2 className="display-font text-2xl sm:text-3xl [@media(max-height:540px)]:text-xl font-bold tracking-[0.1em] uppercase">
            Paused
          </h2>
          <span className="hud-num text-xs text-[#cfd4c5]">{hud.fps} FPS</span>
        </div>

        {/* Portrait & desktop: stacked single column. Mobile landscape: balanced 2-column grid so everything fits cleanly without clipping */}
        <div className="grid grid-cols-1 [@media(max-height:540px)]:grid-cols-2 gap-3.5 sm:gap-5 [@media(max-height:540px)]:gap-4 items-start">
          {/* Left column in landscape / top + bottom split on portrait */}
          <div className="flex flex-col gap-3.5 sm:gap-4 [@media(max-height:540px)]:gap-3 [@media(max-height:540px)]:h-full [@media(max-height:540px)]:justify-between">
            {/* Compact range summary */}
            <div className="grid grid-cols-3 gap-2 sm:gap-3 py-2.5 sm:py-3.5 [@media(max-height:540px)]:py-2 border-y border-white/10 text-center">
              <div>
                <div className="hud-num text-xl sm:text-2xl [@media(max-height:540px)]:text-lg font-semibold text-[#d9b25a]">
                  {hud.kos}
                </div>
                <div className="text-[10px] sm:text-[11px] uppercase tracking-wider text-[#cfd4c5]">
                  KOs
                </div>
              </div>
              <div>
                <div className="hud-num text-xl sm:text-2xl [@media(max-height:540px)]:text-lg font-semibold">
                  {hud.headshots}
                </div>
                <div className="text-[10px] sm:text-[11px] uppercase tracking-wider text-[#cfd4c5]">
                  Headshots
                </div>
              </div>
              <div>
                <div className="hud-num text-xl sm:text-2xl [@media(max-height:540px)]:text-lg font-semibold">
                  {accuracy}%
                </div>
                <div className="text-[10px] sm:text-[11px] uppercase tracking-wider text-[#cfd4c5]">
                  Accuracy
                </div>
              </div>
            </div>

            {/* Actions (hidden on tall viewports here so they stay at bottom; visible in landscape left column) */}
            <div className="hidden [@media(max-height:540px)]:block space-y-1.5">
              <button
                type="button"
                onClick={onResume}
                className="display-font w-full py-2 text-base font-bold tracking-[0.12em] uppercase bg-[#d9b25a] hover:bg-[#e7c46f] text-[#171b14] rounded-sm cursor-pointer"
              >
                Resume
              </button>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={onRespawnDummy}
                  className="py-2 px-1 text-[11px] font-semibold uppercase tracking-wide bg-white/10 hover:bg-white/18 rounded-sm cursor-pointer"
                >
                  Dummy
                </button>
                <button
                  type="button"
                  onClick={onRestart}
                  className="py-2 px-1 text-[11px] font-semibold uppercase tracking-wide bg-white/10 hover:bg-white/18 rounded-sm cursor-pointer"
                >
                  Restart
                </button>
                <button
                  type="button"
                  onClick={onTitle}
                  className="py-2 px-1 text-[11px] font-semibold uppercase tracking-wide bg-white/10 hover:bg-white/18 rounded-sm cursor-pointer"
                >
                  Title
                </button>
              </div>
            </div>
          </div>

          {/* Settings column */}
          <div className="space-y-3 sm:space-y-4 [@media(max-height:540px)]:space-y-2.5 text-sm">
            <div>
              <div className="flex justify-between text-[11px] sm:text-xs uppercase tracking-wider text-[#cfd4c5] mb-1">
                <span>Graphics Preset</span>
                <span className="text-[#eef1e8]">{hud.quality}</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['low', 'balanced', 'high'] as QualityPreset[]).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onQuality(preset)}
                    className={`py-2 [@media(max-height:540px)]:py-1.5 text-[11px] sm:text-xs font-semibold uppercase tracking-wide rounded-sm cursor-pointer transition-colors ${
                      hud.quality === preset
                        ? 'bg-[#d9b25a] text-[#171b14]'
                        : 'bg-white/8 text-[#dde1d5] hover:bg-white/15'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex justify-between text-[11px] sm:text-xs uppercase tracking-wider text-[#cfd4c5] mb-1">
                <span>Look Sensitivity</span>
                <span className="hud-num text-[#eef1e8]">{hud.sensitivity.toFixed(1)}x</span>
              </div>
              <input
                type="range"
                min="0.3"
                max="2.5"
                step="0.1"
                value={hud.sensitivity}
                onChange={(e) => onSensitivity(parseFloat(e.target.value))}
                aria-label="Look sensitivity"
                className="w-full accent-[#d9b25a] cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] sm:text-xs uppercase tracking-wider text-[#cfd4c5] mb-1">
                <span>Controls Layout</span>
                <span className="text-[#eef1e8]">{hud.controlMode}</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['auto', 'desktop', 'touch'] as ControlMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onControlMode(mode)}
                    className={`py-2 [@media(max-height:540px)]:py-1.5 text-[11px] sm:text-xs font-semibold uppercase tracking-wide rounded-sm cursor-pointer transition-colors ${
                      hud.controlMode === mode
                        ? 'bg-[#d9b25a] text-[#171b14]'
                        : 'bg-white/8 text-[#dde1d5] hover:bg-white/15'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={onOpenHudEditor}
                className="mt-2 [@media(max-height:540px)]:mt-1.5 w-full py-2 [@media(max-height:540px)]:py-1.5 text-[11px] sm:text-xs font-semibold uppercase tracking-wide rounded-sm bg-white/10 hover:bg-white/18 text-[#d9b25a] cursor-pointer transition-colors"
              >
                Customize Mobile HUD
              </button>
            </div>
          </div>

          {/* Actions row for portrait mobile & desktop */}
          <div className="[@media(max-height:540px)]:hidden space-y-2 pt-1">
            <button
              type="button"
              onClick={onResume}
              className="display-font w-full py-2.5 text-lg font-bold tracking-[0.12em] uppercase bg-[#d9b25a] hover:bg-[#e7c46f] text-[#171b14] rounded-sm cursor-pointer"
            >
              Resume
            </button>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={onRespawnDummy}
                className="py-2 text-[11px] sm:text-xs font-semibold uppercase tracking-wide bg-white/10 hover:bg-white/18 rounded-sm cursor-pointer"
              >
                Reset Dummy
              </button>
              <button
                type="button"
                onClick={onRestart}
                className="py-2 text-[11px] sm:text-xs font-semibold uppercase tracking-wide bg-white/10 hover:bg-white/18 rounded-sm cursor-pointer"
              >
                Restart
              </button>
              <button
                type="button"
                onClick={onTitle}
                className="py-2 text-[11px] sm:text-xs font-semibold uppercase tracking-wide bg-white/10 hover:bg-white/18 rounded-sm cursor-pointer"
              >
                Title
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
