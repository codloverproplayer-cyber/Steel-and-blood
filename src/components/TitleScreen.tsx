interface TitleScreenProps {
  onStart: () => void;
}

export function TitleScreen({ onStart }: TitleScreenProps) {
  return (
    <div
      className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-5 sm:p-10 md:p-14 [@media(max-height:480px)]:py-4 [@media(max-height:480px)]:px-6"
      style={{
        paddingTop: 'max(1rem, env(safe-area-inset-top))',
        paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(1.25rem, env(safe-area-inset-left))',
        paddingRight: 'max(1.25rem, env(safe-area-inset-right))',
      }}
    >
      {/* Subtle top-left / left-edge scrim for reliable contrast over sunlit sky & plain */}
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(105deg, rgba(18, 22, 16, 0.72) 0%, rgba(18, 22, 16, 0.34) 40%, rgba(18, 22, 16, 0.04) 72%)',
        }}
      />

      <div className="relative z-10 flex-1 flex items-center">
        <div className="max-w-md pointer-events-auto">
          {/* Custom inline SVG tactical stencil emblem + wordmark */}
          <svg
            viewBox="0 0 380 86"
            className="w-60 sm:w-88 [@media(max-height:480px)]:w-56 h-auto mb-4 sm:mb-5 [@media(max-height:480px)]:mb-3"
            role="img"
            aria-label="Fieldline"
          >
            <g fill="none" stroke="#d9b25a" strokeWidth="3">
              <circle cx="30" cy="43" r="18" />
              <line x1="30" y1="16" x2="30" y2="28" />
              <line x1="30" y1="58" x2="30" y2="70" />
              <line x1="3" y1="43" x2="15" y2="43" />
              <line x1="45" y1="43" x2="57" y2="43" />
              <circle cx="30" cy="43" r="2.6" fill="#d9b25a" stroke="none" />
            </g>
            <text
              x="72"
              y="58"
              fill="#f3f4ed"
              fontFamily="Barlow Condensed, Arial Narrow, sans-serif"
              fontSize="58"
              fontWeight="700"
              letterSpacing="4"
            >
              FIELDLINE
            </text>
            <line x1="72" y1="70" x2="296" y2="70" stroke="rgba(217, 178, 90, 0.65)" strokeWidth="2" />
          </svg>

          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="display-font inline-flex items-center justify-center px-8 py-3 sm:px-9 sm:py-3.5 [@media(max-height:480px)]:px-7 [@media(max-height:480px)]:py-2.5 text-lg sm:text-xl font-bold tracking-[0.14em] uppercase text-[#171b14] bg-[#d9b25a] hover:bg-[#e7c46f] active:scale-[0.98] transition-transform cursor-pointer rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f3f4ed]"
          >
            Deploy
          </button>
        </div>
      </div>

      {/* Single flat borderless inline control hint along bottom safe margin */}
      <div className="relative z-10 text-[11px] sm:text-[13px] tracking-wide text-[#e8ece0]/85 hud-text-shadow leading-snug">
        <span className="hidden md:inline">
          WASD Move · Shift Sprint · Space Jump · C Crouch · E Pick up · Click Fire · Right-Click ADS · R Reload · Esc Pause
        </span>
        <span className="md:hidden">
          Left Stick Move · Right Area Look · Tap Buttons to Fire &amp; ADS
        </span>
      </div>
    </div>
  );
}
