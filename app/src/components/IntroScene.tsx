// The introduction's background: an original space panorama (no photos) in
// the theme colours. Three layers wider than the screen slide sideways at
// different speeds as the slides change, so moving through the intro feels
// like travelling across the scene.
import type { ReactNode } from 'react'

// Deterministic "random" so the stars are the same on every render.
function rng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const FAR_W = 2240 // 1.4 screens
const MID_W = 3040 // 1.9 screens
const NEAR_W = 4160 // 2.6 screens
const H = 900

const r = rng(7)
const STARS = Array.from({ length: 260 }, () => ({ x: r() * FAR_W, y: r() * H * 0.8, s: r() * 1.6 + 0.3, o: r() * 0.7 + 0.2, tw: r() < 0.12 }))
const CRATERS = Array.from({ length: 34 }, () => ({ x: r() * NEAR_W, y: 800 + r() * 80, w: 20 + r() * 90 }))
const ROCKS = Array.from({ length: 40 }, () => ({ x: r() * NEAR_W, y: 790 + r() * 95, s: 3 + r() * 9 }))

function Layer({ width, k, step, steps, children }: { width: number; k: number; step: number; steps: number; children: ReactNode }) {
  // Slide 0 shows the left edge, the last slide the right edge.
  const shift = steps > 1 ? (step / (steps - 1)) * ((k - 1) / k) * 100 : 0
  return (
    <div className="xc-parallax absolute inset-y-0 left-0" style={{ width: `${k * 100}%`, transform: `translateX(-${shift}%)` }}>
      <svg viewBox={`0 0 ${width} ${H}`} preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden="true">
        {children}
      </svg>
    </div>
  )
}

export function IntroScene({ step, steps }: { step: number; steps: number }) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden bg-[radial-gradient(ellipse_at_30%_20%,#0c1530_0%,#05060a_60%)]" aria-hidden="true">
      {/* far: nebula glow and stars */}
      <Layer width={FAR_W} k={1.4} step={step} steps={steps}>
        <defs>
          <filter id="xc-neb" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="70" />
          </filter>
        </defs>
        <g filter="url(#xc-neb)" opacity="0.55">
          <ellipse cx="420" cy="260" rx="360" ry="160" fill="#1d3f8f" />
          <ellipse cx="1180" cy="180" rx="420" ry="140" fill="#2a2f7a" />
          <ellipse cx="1900" cy="320" rx="380" ry="170" fill="#16408a" />
          <ellipse cx="900" cy="520" rx="300" ry="110" fill="#0f2c66" />
        </g>
        {STARS.map((s, i) => (
          <circle key={i} cx={s.x} cy={s.y} r={s.s} fill="#eef0f4" opacity={s.o} className={s.tw ? 'xc-twinkle' : undefined} style={s.tw ? { animationDelay: `${(i % 9) * 0.6}s` } : undefined} />
        ))}
      </Layer>

      {/* mid: a ringed planet and Earth rising */}
      <Layer width={MID_W} k={1.9} step={step} steps={steps}>
        <defs>
          <radialGradient id="xc-earth" cx="38%" cy="35%" r="70%">
            <stop offset="0%" stopColor="#8fb0f0" />
            <stop offset="35%" stopColor="#3f6fd6" />
            <stop offset="75%" stopColor="#123070" />
            <stop offset="100%" stopColor="#060d22" />
          </radialGradient>
          <radialGradient id="xc-glow" cx="50%" cy="50%" r="50%">
            <stop offset="70%" stopColor="#5b8cf0" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#5b8cf0" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="xc-planet" cx="35%" cy="30%" r="75%">
            <stop offset="0%" stopColor="#a6abb8" />
            <stop offset="60%" stopColor="#4b5163" />
            <stop offset="100%" stopColor="#151821" />
          </radialGradient>
          <radialGradient id="xc-night" cx="28%" cy="22%" r="95%">
            <stop offset="45%" stopColor="#05060a" stopOpacity="0" />
            <stop offset="85%" stopColor="#05060a" stopOpacity="0.7" />
            <stop offset="100%" stopColor="#05060a" stopOpacity="0.9" />
          </radialGradient>
          <clipPath id="xc-ring-front">
            <rect x="300" y="190" width="260" height="40" />
          </clipPath>
          <clipPath id="xc-earth-clip">
            <circle cx="1560" cy="300" r="190" />
          </clipPath>
        </defs>
        {/* ringed planet */}
        <g transform="rotate(-14 430 190)">
          <ellipse cx="430" cy="190" rx="120" ry="26" fill="none" stroke="#8fb0f0" strokeOpacity="0.3" strokeWidth="5" />
          <circle cx="430" cy="190" r="62" fill="url(#xc-planet)" />
          {/* the near half of the ring passes in front of the planet */}
          <ellipse cx="430" cy="190" rx="120" ry="26" fill="none" stroke="#8fb0f0" strokeOpacity="0.6" strokeWidth="5" clipPath="url(#xc-ring-front)" />
        </g>
        {/* Earth */}
        <circle cx="1560" cy="300" r="260" fill="url(#xc-glow)" />
        <circle cx="1560" cy="300" r="190" fill="url(#xc-earth)" />
        <g clipPath="url(#xc-earth-clip)" fill="none" stroke="#eef0f4" strokeLinecap="round" opacity="0.5">
          <path d="M1400 230 q60 -30 120 -6 t130 4" strokeWidth="10" />
          <path d="M1430 300 q80 -26 150 0 t110 -10" strokeWidth="7" opacity="0.7" />
          <path d="M1390 370 q70 22 150 4" strokeWidth="9" opacity="0.6" />
          <path d="M1580 200 q50 -14 90 10" strokeWidth="6" opacity="0.6" />
        </g>
        {/* night side: shading from the lit upper left into dark */}
        <circle cx="1560" cy="300" r="190" fill="url(#xc-night)" />
        {/* a small moon far off */}
        <circle cx="2620" cy="150" r="26" fill="url(#xc-planet)" />
        {/* satellite */}
        <g transform="translate(2200 520) rotate(-18)" opacity="0.8">
          <rect x="-8" y="-6" width="16" height="12" rx="2" fill="#a6abb8" />
          <rect x="-46" y="-4" width="34" height="8" fill="#2c4a8c" />
          <rect x="12" y="-4" width="34" height="8" fill="#2c4a8c" />
        </g>
      </Layer>

      {/* near: the moon's surface */}
      <Layer width={NEAR_W} k={2.6} step={step} steps={steps}>
        <defs>
          <linearGradient id="xc-ground" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3a3f4c" />
            <stop offset="35%" stopColor="#1c1f28" />
            <stop offset="100%" stopColor="#07080c" />
          </linearGradient>
        </defs>
        <path
          d={`M0 ${H} L0 800 C 300 770, 520 790, 820 772 S 1400 760, 1700 784 S 2300 800, 2600 770 S 3300 760, 3600 786 S 4000 790, ${NEAR_W} 772 L${NEAR_W} ${H} Z`}
          fill="url(#xc-ground)"
        />
        <path
          d={`M0 800 C 300 770, 520 790, 820 772 S 1400 760, 1700 784 S 2300 800, 2600 770 S 3300 760, 3600 786 S 4000 790, ${NEAR_W} 772`}
          fill="none"
          stroke="#8fb0f0"
          strokeOpacity="0.25"
          strokeWidth="2"
        />
        {CRATERS.map((c, i) => (
          <g key={i}>
            <ellipse cx={c.x} cy={c.y} rx={c.w} ry={c.w * 0.18} fill="#0b0d12" opacity="0.7" />
            <ellipse cx={c.x} cy={c.y - c.w * 0.04} rx={c.w} ry={c.w * 0.18} fill="none" stroke="#5a6070" strokeOpacity="0.35" strokeWidth="1.5" />
          </g>
        ))}
        {ROCKS.map((k, i) => (
          <ellipse key={i} cx={k.x} cy={k.y} rx={k.s} ry={k.s * 0.6} fill="#4b5163" opacity="0.7" />
        ))}
      </Layer>

      {/* shooting star */}
      <div className="xc-meteor absolute left-[60%] top-[12%] h-px w-32 bg-gradient-to-r from-transparent via-white to-transparent" />
      {/* keep text legible */}
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(5,6,10,0.25),rgba(5,6,10,0)_30%,rgba(5,6,10,0)_70%,rgba(5,6,10,0.5))]" />
    </div>
  )
}
