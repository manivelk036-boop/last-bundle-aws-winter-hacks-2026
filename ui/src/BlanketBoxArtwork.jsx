import React from 'react';

export default function BlanketBoxArtwork({ className = 'hero-art-frame', showDivider = true }) {
  return (
    <div
      className={className}
      aria-label="Editorial illustration of folded winter blankets in a donation box"
    >
      <svg
        className="hero-art-svg"
        viewBox="0 0 640 520"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="Folded winter blankets packed neatly inside a kraft donation box under soft daylight"
      >
        <defs>
          <linearGradient id="sunlight" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FFF7E6" />
            <stop offset="55%" stopColor="#F4E7CF" />
            <stop offset="100%" stopColor="#E6D6BA" />
          </linearGradient>
          <linearGradient id="windowGlow" x1="0.8" y1="0" x2="0.2" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#FFF7E6" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="boxFront" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#D7B284" />
            <stop offset="100%" stopColor="#BA8F5D" />
          </linearGradient>
          <linearGradient id="boxSide" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#C19766" />
            <stop offset="100%" stopColor="#9C7346" />
          </linearGradient>
          <linearGradient id="boxInside" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#7A5732" />
            <stop offset="100%" stopColor="#946D42" />
          </linearGradient>
        </defs>

        <rect width="640" height="520" fill="url(#sunlight)" />
        <polygon points="360,0 640,0 640,380 180,520 90,520" fill="url(#windowGlow)" />
        <ellipse cx="365" cy="436" rx="200" ry="34" fill="#9E7E57" fillOpacity="0.24" />
        <line x1="0" y1="412" x2="640" y2="412" stroke="#D5C2A3" strokeWidth="2" />

        <polygon points="175,212 372,162 505,210 315,268" fill="url(#boxInside)" />
        <polygon points="175,212 132,168 332,118 372,162" fill="#CFA676" stroke="#A67D4F" strokeWidth="1.5" />
        <polygon points="372,162 414,122 544,170 505,210" fill="#DFBE92" stroke="#A67D4F" strokeWidth="1.5" />

        <g>
          <path
            d="M196 248 C196 232 212 222 232 222 L446 222 C466 222 480 232 480 248 L480 286 L196 286 Z"
            fill="#B85D43"
          />
          <path d="M196 246 Q338 256 480 246" stroke="#9B4932" strokeWidth="2.5" fill="none" />
          <path d="M214 234 L462 234" stroke="#CE775E" strokeWidth="2" strokeDasharray="6 6" />
        </g>

        <g>
          <path
            d="M204 202 C204 186 220 176 240 176 L442 176 C462 176 476 186 476 202 L476 238 L204 238 Z"
            fill="#EFE7D6"
            stroke="#D6C8AE"
            strokeWidth="1.5"
          />
          <path d="M204 204 Q340 214 476 204" stroke="#D1C2A6" strokeWidth="2" fill="none" />
          <path d="M222 190 L458 190" stroke="#FAF6EC" strokeWidth="2.5" strokeDasharray="5 7" />
        </g>

        <g>
          <path
            d="M214 156 C214 140 230 130 250 130 L430 130 C450 130 464 140 464 156 L464 190 L214 190 Z"
            fill="#1D5C3E"
          />
          <path d="M214 158 Q339 170 464 158" stroke="#14442D" strokeWidth="2.5" fill="none" />
          <path d="M234 145 L446 145" stroke="#458765" strokeWidth="2" strokeDasharray="5 6" />
          <path d="M332 128 L332 192" stroke="#E8D8B8" strokeWidth="4" />
          <path d="M342 128 L342 192" stroke="#DFC9A1" strokeWidth="3" />
        </g>

        <polygon points="175,212 315,268 315,432 175,374" fill="url(#boxSide)" stroke="#8E673D" strokeWidth="1.5" />
        <polygon points="315,268 505,210 505,374 315,432" fill="url(#boxFront)" stroke="#8E673D" strokeWidth="1.5" />

        <polygon points="315,268 505,210 526,260 338,318" fill="#E6C79C" stroke="#A67D4F" strokeWidth="1.5" />
        <polygon points="175,212 315,268 292,315 152,256" fill="#D5AE7C" stroke="#A67D4F" strokeWidth="1.5" />

        <g transform="translate(362 312) rotate(-16)">
          <rect width="108" height="62" rx="6" fill="#FAF6EE" stroke="#B79C79" strokeWidth="1.5" />
          <rect x="10" y="10" width="24" height="24" rx="4" fill="#1D5C3E" />
          <path d="M16 22 L21 27 L29 17" stroke="#FAF6EE" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <text x="42" y="21" fill="#15281F" fontFamily="system-ui, sans-serif" fontSize="10" fontWeight="700">
            BLANKET-001
          </text>
          <text x="42" y="34" fill="#4E6157" fontFamily="system-ui, sans-serif" fontSize="9" fontWeight="600">
            12 BLANKETS
          </text>
          <line x1="10" y1="45" x2="96" y2="45" stroke="#DDD2BF" strokeWidth="1.5" />
          <text x="10" y="55" fill="#1D5C3E" fontFamily="system-ui, sans-serif" fontSize="8" fontWeight="700">
            WINTER DRIVE DESK
          </text>
        </g>

        {showDivider && (
          <path
            className="curved-cream-divider"
            d="M0,0 L76,0 C22,145 96,355 0,520 Z"
            fill="#FAF6EE"
          />
        )}
      </svg>
    </div>
  );
}
