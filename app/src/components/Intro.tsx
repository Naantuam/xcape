// The Dream Slides (req #18): five slides on what Xcape does. Each slide is one
// clear message: a large glowing icon, a big title, one sentence and three
// short points, all in white and blue over the drawn space scene. Shown once
// before the start screen; "What is Xcape?" on the start screen replays it.
import { useEffect, useState } from 'react'
import { Helmet } from './SpaceArt.tsx'
import { IntroScene } from './IntroScene.tsx'

// Original line drawings on a 64×64 grid, one per slide.
const ICONS = {
  dream: [
    'M32 8l4.5 13.5L50 26l-13.5 4.5L32 44l-4.5-13.5L14 26l13.5-4.5z', // a four-point spark
    'M49 41l2 6l6 2l-6 2l-2 6l-2-6l-6-2l6-2z', // a small spark
    'M14 44l1.4 4.2L19.6 49.6l-4.2 1.4L14 55.2l-1.4-4.2L8.4 49.6l4.2-1.4z',
  ],
  understand: [
    'M32 8a24 24 0 1 0 0.01 0z', // compass ring
    'M42 22l-6.5 13.5L22 42l6.5-13.5z', // needle
    'M32 30a2 2 0 1 0 0.01 0z',
  ],
  remembers: [
    'M18 10h28a3 3 0 0 1 3 3v43l-17-10l-17 10V13a3 3 0 0 1 3-3z', // bookmark
    'M24 27l6 6l11-12', // tick
  ],
  reminds: [
    'M20 44V30a12 12 0 0 1 24 0v14l4 5H16z', // bell
    'M28 54a4 4 0 0 0 8 0',
    'M32 14v4',
    'M10 22a24 24 0 0 1 6-10 M54 22a24 24 0 0 0-6-10', // ringing
  ],
  yours: [
    'M32 7l20 7v15c0 13-8.5 23-20 28C20.5 52 12 42 12 29V14z', // shield
    'M25 31v-4a7 7 0 0 1 14 0v4', // lock shackle
    'M23 31h18v12H23z', // lock body
  ],
} as const

function SlideIcon({ name }: { name: keyof typeof ICONS }) {
  return (
    <div className="relative flex h-44 w-44 items-center justify-center md:h-56 md:w-56">
      <div className="absolute inset-0 rounded-full bg-[radial-gradient(circle,rgba(91,140,240,0.35)_0%,rgba(91,140,240,0.08)_55%,transparent_70%)]" />
      <div className="absolute inset-4 rounded-full border border-brand/40 bg-void/70 backdrop-blur-sm shadow-[0_0_2.5rem_rgba(91,140,240,0.35),inset_0_0_2rem_rgba(91,140,240,0.25)]" />
      <svg
        viewBox="0 0 64 64"
        className="relative h-24 w-24 text-white drop-shadow-[0_0_0.75rem_rgba(143,176,240,0.95)] md:h-28 md:w-28"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {ICONS[name].map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
    </div>
  )
}

const SLIDES: { icon: keyof typeof ICONS; title: string; line: string; points: [string, string, string] }[] = [
  {
    icon: 'dream',
    title: 'Dream it',
    line: 'Turn one sentence into a real plan.',
    points: ['Type your idea in plain words', 'No templates, no blank page', 'Start in seconds'],
  },
  {
    icon: 'understand',
    title: 'Understand it',
    line: 'Your AI turns the idea into a clear goal and a plan.',
    points: ['Your goal, always in view', 'A step-by-step plan you can edit', 'Every answer stays on your goal'],
  },
  {
    icon: 'remembers',
    title: 'It remembers',
    line: 'Your decisions and promises are kept, with their dates.',
    points: ['Nothing gets lost between chats', 'Mark things done as you go', 'Ask the AI to check any decision'],
  },
  {
    icon: 'reminds',
    title: 'It reminds you',
    line: 'A calendar that keeps you on track.',
    points: ['See what’s due and what you missed', 'Drag to move a date', 'Get a reminder when it’s time'],
  },
  {
    icon: 'yours',
    title: 'It stays yours',
    line: 'Private by design.',
    points: ['Names and emails are hidden from the AI', 'You approve every message before it’s sent', 'Your notes stay encrypted on your computer'],
  },
]

export function Intro({ onDone }: { onDone: () => void }) {
  const [i, setI] = useState(0)
  const last = i === SLIDES.length - 1
  const next = () => (last ? onDone() : setI(i + 1))
  const back = () => setI(Math.max(0, i - 1))

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') next() // Enter presses the focused Next button itself
      else if (e.key === 'ArrowLeft') back()
      else if (e.key === 'Escape') onDone()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  const slide = SLIDES[i]
  return (
    <div className="relative flex h-full min-h-screen flex-col overflow-y-auto bg-void">
      <IntroScene step={i} steps={SLIDES.length} />
      <div className="relative z-10 flex items-center justify-between px-6 py-4">
        <span className="flex items-center gap-2 text-sm font-semibold text-white">
          <Helmet size={24} /> Xcape <span className="font-medium text-brand">· Dream Slides</span>
        </span>
        {!last && (
          <button onClick={onDone} className="rounded-md px-3 py-1 text-sm text-white/90 hover:text-white">
            Skip
          </button>
        )}
      </div>

      <main className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center gap-8 px-6 pb-6 md:flex-row md:gap-16">
        <div key={`icon-${i}`} className="xc-slide-in flex shrink-0 justify-center">
          <SlideIcon name={slide.icon} />
        </div>
        <div key={`text-${i}`} className="xc-slide-in w-full max-w-lg rounded-2xl border border-white/10 bg-void/60 p-7 backdrop-blur-md">
          <p className="text-sm font-semibold uppercase tracking-wider text-brand">
            {i === 0 ? 'Welcome to Xcape' : `Step ${i + 1} of ${SLIDES.length}`}
          </p>
          <h1 className="mt-2 text-5xl font-bold tracking-tight text-white drop-shadow-[0_0_1.25rem_rgba(91,140,240,0.5)]">{slide.title}</h1>
          <p className="mt-4 text-xl font-medium leading-snug text-white">{slide.line}</p>
          <ul className="mt-6 space-y-3">
            {slide.points.map((p) => (
              <li key={p} className="flex items-center gap-3 text-base text-white">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-bold text-void shadow-[0_0_0.75rem_rgba(91,140,240,0.7)]">
                  ✓
                </span>
                {p}
              </li>
            ))}
          </ul>
        </div>
      </main>

      <footer className="relative z-10 flex items-center justify-between gap-4 px-6 pb-8">
        <button
          onClick={back}
          disabled={i === 0}
          className="rounded-lg px-3 py-2 text-sm font-medium text-white transition hover:text-brand disabled:invisible"
        >
          ← Back
        </button>
        <div className="flex gap-2" role="tablist" aria-label="Dream Slides">
          {SLIDES.map((s, n) => (
            <button
              key={s.title}
              role="tab"
              aria-selected={n === i}
              aria-label={s.title}
              onClick={() => setI(n)}
              className={`h-2.5 rounded-full transition-all ${n === i ? 'w-8 bg-brand shadow-[0_0_0.5rem_rgba(91,140,240,0.8)]' : 'w-2.5 bg-white/40 hover:bg-white/70'}`}
            />
          ))}
        </div>
        <button onClick={next} autoFocus className="rounded-lg bg-brand px-6 py-2.5 text-base font-semibold text-void transition hover:bg-brand/90">
          {last ? 'Start' : 'Next →'}
        </button>
      </footer>
    </div>
  )
}
