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
  background: '#05070e',
  primaryColor: '#141926', // node fill (raised)
  primaryTextColor: '#eef1f6', // suit
  primaryBorderColor: '#1c6b3c', // brand edge
  secondaryColor: '#10222e', // earth dim
  secondaryBorderColor: '#3f93c4',
  secondaryTextColor: '#eef1f6',
  tertiaryColor: '#0d1019',
  tertiaryBorderColor: '#313b4f',
  tertiaryTextColor: '#eef1f6',
  lineColor: '#9aa3b2', // moon
  textColor: '#eef1f6',
  mainBkg: '#141926',
  nodeBorder: '#1c6b3c',
  clusterBkg: '#0d1019',
  clusterBorder: '#313b4f',
  edgeLabelBackground: '#0d1019',
  actorBkg: '#141926',
  actorBorder: '#1c6b3c',
  actorTextColor: '#eef1f6',
  actorLineColor: '#69748a',
  signalColor: '#9aa3b2',
  signalTextColor: '#eef1f6',
  noteBkgColor: '#2a2112',
  noteTextColor: '#eef1f6',
  noteBorderColor: '#6b541f',
}

// Print/PDF: a per-diagram init directive that sets EVERY variable above to a
// light value, so nothing from the dark config bleeds onto paper.
const LIGHT_VARS = {
  darkMode: false,
  fontFamily: FONT,
  fontSize: '15px',
  background: '#ffffff',
  primaryColor: '#eef6f0',
  primaryTextColor: '#111111',
  primaryBorderColor: '#1c6b3c',
  secondaryColor: '#eaf3fa',
  secondaryBorderColor: '#3f93c4',
  secondaryTextColor: '#111111',
  tertiaryColor: '#f6f7f9',
  tertiaryBorderColor: '#9aa3b2',
  tertiaryTextColor: '#111111',
  lineColor: '#444444',
  textColor: '#111111',
  mainBkg: '#eef6f0',
  nodeBorder: '#1c6b3c',
  clusterBkg: '#f6f7f9',
  clusterBorder: '#9aa3b2',
  edgeLabelBackground: '#ffffff',
  actorBkg: '#eef6f0',
  actorBorder: '#1c6b3c',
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
