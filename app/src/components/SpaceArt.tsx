// Original space illustrations for Xcape (drawn here, not cut from any image):
// a helmet with Earth reflected in the visor, drifting meteors, a starfield.
// Palette: deep-space black, suit white, lunar grey, Earth blue.

/** Astronaut helmet — the logo placeholder. */
export function Helmet({ size = 72, className = '' }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true">
      <defs>
        <radialGradient id="xh-shell" cx="35%" cy="30%" r="75%">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.55" stopColor="#d9dde6" />
          <stop offset="1" stopColor="#8d93a2" />
        </radialGradient>
        <radialGradient id="xh-visor" cx="40%" cy="35%" r="80%">
          <stop offset="0" stopColor="#1b2233" />
          <stop offset="1" stopColor="#050609" />
        </radialGradient>
        <radialGradient id="xh-earth" cx="40%" cy="35%" r="70%">
          <stop offset="0" stopColor="#8fb0f0" />
          <stop offset="0.6" stopColor="#5b8cf0" />
          <stop offset="1" stopColor="#2c4a8c" />
        </radialGradient>
        <clipPath id="xh-visor-clip">
          <rect x="15" y="20" width="34" height="24" rx="12" />
        </clipPath>
      </defs>
      {/* neck ring */}
      <rect x="18" y="50" width="28" height="7" rx="3.5" fill="#6b7080" />
      <rect x="18" y="50" width="28" height="2.5" rx="1.25" fill="#a6abb8" />
      {/* shell */}
      <circle cx="32" cy="31" r="22" fill="url(#xh-shell)" />
      <circle cx="32" cy="31" r="22" fill="none" stroke="#6b7080" strokeOpacity="0.5" />
      {/* side lamp */}
      <rect x="8.5" y="27" width="4" height="9" rx="2" fill="#a6abb8" />
      {/* visor */}
      <rect x="15" y="20" width="34" height="24" rx="12" fill="url(#xh-visor)" />
      <g clipPath="url(#xh-visor-clip)">
        <circle cx="38" cy="38" r="9" fill="url(#xh-earth)" opacity="0.9" />
        <path d="M31 36c3-2 6-1 7 1s4 2 6 0" stroke="#eef0f4" strokeOpacity="0.5" strokeWidth="1.2" fill="none" />
        <circle cx="22" cy="26" r="0.7" fill="#eef0f4" />
        <circle cx="27" cy="31" r="0.5" fill="#eef0f4" opacity="0.7" />
        <circle cx="44" cy="25" r="0.6" fill="#eef0f4" opacity="0.8" />
      </g>
      {/* visor glare */}
      <path d="M20 26c2-3 6-4.5 10-4.5" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="1.6" strokeLinecap="round" fill="none" />
      <rect x="15" y="20" width="34" height="24" rx="12" fill="none" stroke="#333845" strokeWidth="1.2" />
    </svg>
  )
}

/** One meteor with a faint trail. */
function Meteor({ x, y, s, r }: { x: number; y: number; s: number; r: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
      <path d="M-30 -3 L-6 -1 M-24 3 L-6 1" stroke="#8fb0f0" strokeOpacity="0.35" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M-5 -4 L1 -6 L6 -3 L7 2 L3 6 L-3 5 L-6 1 Z" fill="#6b7080" />
      <path d="M-3 -3 L1 -5 L4 -3 L1 -1 Z" fill="#a6abb8" opacity="0.8" />
      <circle cx="3" cy="2" r="1.2" fill="#333845" />
    </g>
  )
}

/** A quiet backdrop: starfield + a few slowly drifting meteors. Decorative only. */
export function SpaceBackdrop() {
  const stars = [
    [12, 18, 0.9], [38, 64, 0.6], [70, 22, 0.8], [88, 70, 0.5], [22, 82, 0.7], [55, 40, 0.4],
    [80, 45, 0.7], [6, 50, 0.5], [64, 88, 0.6], [94, 10, 0.8], [46, 12, 0.5], [30, 35, 0.4],
  ]
  // a dimmer far layer that drifts the other way, for a little parallax depth
  const far = [
    [18, 28], [42, 76], [60, 8], [76, 58], [8, 92], [90, 34], [34, 50], [52, 94], [84, 86], [26, 6],
  ]
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <svg className="xc-starfield-far absolute -inset-[5%] h-[110%] w-[110%]" preserveAspectRatio="none" viewBox="0 0 100 100">
        {far.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="0.15" fill="#a6abb8" opacity={0.35} />
        ))}
      </svg>
      <svg className="xc-starfield absolute -inset-[5%] h-[110%] w-[110%]" preserveAspectRatio="none" viewBox="0 0 100 100">
        {stars.map(([x, y, o], i) => (
          <circle key={i} cx={x} cy={y} r="0.25" fill="#eef0f4" opacity={o} className="xc-twinkle" style={{ animationDelay: `${i * 0.7}s` }} />
        ))}
      </svg>
      <svg className="xc-drift absolute left-[8%] top-[14%]" width="90" height="40" viewBox="-35 -10 50 20">
        <Meteor x={0} y={0} s={1} r={-12} />
      </svg>
      <svg className="xc-drift-slow absolute right-[10%] top-[62%]" width="70" height="32" viewBox="-35 -10 50 20">
        <Meteor x={0} y={0} s={0.8} r={-20} />
      </svg>
      <svg className="xc-drift absolute bottom-[18%] left-[18%]" width="50" height="24" viewBox="-35 -10 50 20" style={{ animationDelay: '-9s' }}>
        <Meteor x={0} y={0} s={0.6} r={-6} />
      </svg>
    </div>
  )
}
