import { useEffect, useId, useRef, useState } from 'react'
import type mermaidNs from 'mermaid'

// Mermaid is large (~1 MB of chunks). Load it dynamically, only when a diagram
// actually appears, so it stays out of the initial bundle / startup path.
let mermaid: typeof mermaidNs | null = null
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
  // Stable, deterministic render id (no Math.random in render).
  const id = useRef(`mmd-${useId().replace(/[^a-zA-Z0-9]/g, '')}`)

  useEffect(() => {
    let cancelled = false
    getMermaid()
      .then((m) => m.render(id.current, light ? LIGHT + code : code))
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
  }, [code, light])

  if (err) {
    return (
      <div data-mermaid="done" className="my-3 rounded border border-danger/50 bg-danger-dim p-2 text-xs text-danger">
        diagram error: {err}
      </div>
    )
  }
  return (
    <div
      data-mermaid={svg ? 'done' : 'pending'}
      className="my-3 flex justify-center overflow-x-auto rounded-md border border-edge bg-void p-3"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}
