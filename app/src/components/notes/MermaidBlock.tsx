import { useEffect, useState } from 'react'
import type mermaidNs from 'mermaid'

// Mermaid is large (~1 MB of chunks). Load it dynamically, only when a diagram
// actually appears, so it stays out of the initial bundle / startup path.
let mermaid: typeof mermaidNs | null = null
let seq = 0
async function getMermaid(): Promise<typeof mermaidNs> {
  if (!mermaid) {
    const m = await import('mermaid')
    m.default.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: 'base',
      darkMode: true,
      themeVariables: DARK_VARS,
      flowchart: { curve: 'basis', padding: 14 },
    })
    mermaid = m.default
  }
  return mermaid
}

// Diagrams in the app's own palette (index.css), large enough to read.
const FONT = 'ui-sans-serif, system-ui, sans-serif'
const DARK_VARS = {
  darkMode: true,
  fontFamily: FONT,
  fontSize: '15px',
  background: '#050609',
  primaryColor: '#131620', // node fill (raised)
  primaryTextColor: '#eef0f4', // suit
  primaryBorderColor: '#2c4a8c', // Earth-blue edge
  secondaryColor: '#121c30', // atmosphere dim
  secondaryBorderColor: '#8fb0f0',
  secondaryTextColor: '#eef0f4',
  tertiaryColor: '#0b0d14',
  tertiaryBorderColor: '#333845',
  tertiaryTextColor: '#eef0f4',
  lineColor: '#a6abb8', // moon
  textColor: '#eef0f4',
  mainBkg: '#131620',
  nodeBorder: '#2c4a8c',
  clusterBkg: '#0b0d14',
  clusterBorder: '#333845',
  edgeLabelBackground: '#0b0d14',
  actorBkg: '#131620',
  actorBorder: '#2c4a8c',
  actorTextColor: '#eef0f4',
  actorLineColor: '#6b7080',
  signalColor: '#a6abb8',
  signalTextColor: '#eef0f4',
  noteBkgColor: '#2a2112',
  noteTextColor: '#eef0f4',
  noteBorderColor: '#6b541f',
}

// Print/PDF: a per-diagram init directive that sets EVERY variable above to a
// light value, so nothing from the dark config bleeds onto paper.
const LIGHT_VARS = {
  darkMode: false,
  fontFamily: FONT,
  fontSize: '15px',
  background: '#ffffff',
  primaryColor: '#eef3fd',
  primaryTextColor: '#111111',
  primaryBorderColor: '#2c4a8c',
  secondaryColor: '#eaf3fa',
  secondaryBorderColor: '#5b8cf0',
  secondaryTextColor: '#111111',
  tertiaryColor: '#f6f7f9',
  tertiaryBorderColor: '#9aa3b2',
  tertiaryTextColor: '#111111',
  lineColor: '#444444',
  textColor: '#111111',
  mainBkg: '#eef3fd',
  nodeBorder: '#2c4a8c',
  clusterBkg: '#f6f7f9',
  clusterBorder: '#9aa3b2',
  edgeLabelBackground: '#ffffff',
  actorBkg: '#eef3fd',
  actorBorder: '#2c4a8c',
  actorTextColor: '#111111',
  actorLineColor: '#666666',
  signalColor: '#333333',
  signalTextColor: '#111111',
  noteBkgColor: '#fff7e0',
  noteTextColor: '#111111',
  noteBorderColor: '#c9a13a',
}
const LIGHT = `%%{init: ${JSON.stringify({ theme: 'base', themeVariables: LIGHT_VARS })}}%%\n`

export function MermaidBlock({ code, light = false }: { code: string; light?: boolean }) {
  const [svg, setSvg] = useState('')
  const [err, setErr] = useState('')
  const [big, setBig] = useState(false)
  // Unique render id. Not useId(): the note editor draws diagrams in its own React
  // root, whose ids repeat the app's, and Mermaid removes any element that already
  // has the id it renders with — so a note diagram could wipe a chat diagram.
  const [id] = useState(() => `mmd-${++seq}`)

  useEffect(() => {
    let cancelled = false
    getMermaid()
      .then((m) => m.render(id, light ? LIGHT + code : code))
      .then(({ svg }) => {
        if (!cancelled) {
          setSvg(svg)
          setErr('')
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) setErr(e instanceof Error ? e.message : String(e))
      })
    return () => {
      cancelled = true
    }
  }, [code, light, id])

  if (err) {
    return (
      <div data-mermaid="done" className="my-3 rounded border border-danger/50 bg-danger-dim p-2 text-xs text-danger">
        diagram error: {err}
      </div>
    )
  }
  return (
    <div className="group relative">
      <div
        data-mermaid={svg ? 'done' : 'pending'}
        className="my-3 flex justify-center overflow-x-auto rounded-md border border-edge bg-void p-3"
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      {svg && !light && (
        <button
          onClick={() => setBig(true)}
          className="absolute right-2 top-2 rounded-md border border-edge bg-raised/90 px-2 py-0.5 text-xs text-suit opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100 hover:border-brand-edge hover:text-brand"
        >
          ⤢ Full size
        </button>
      )}
      {big && <FullSize svg={svg} onClose={() => setBig(false)} />}
    </div>
  )
}

// A diagram at its natural size over the whole window, scrollable both ways.
function FullSize({ svg, onClose }: { svg: string; onClose: () => void }) {
  // Mermaid caps each diagram with an inline max-width: that is its natural width.
  const natural = /max-width:\s*([\d.]+)px/.exec(svg)?.[1]
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])
  return (
    <div role="dialog" aria-modal="true" aria-label="Diagram, full size" className="fixed inset-0 z-50 flex flex-col bg-void/95 backdrop-blur-sm">
      <div className="flex items-center justify-end px-4 py-3">
        <button autoFocus onClick={onClose} className="rounded-md border border-edge px-3 py-1 text-sm text-suit hover:border-brand-edge hover:text-brand">
          Close · Esc
        </button>
      </div>
      <div className="flex-1 overflow-auto p-6" onClick={(e) => e.target === e.currentTarget && onClose()}>
        <div
          className="mx-auto [&_svg]:h-auto [&_svg]:w-full [&_svg]:max-w-none!"
          style={{ width: natural ? `${Number(natural) / 16}rem` : '100%' }}
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      </div>
    </div>
  )
}
