import { useEffect, useId, useRef, useState } from 'react'
import type mermaidNs from 'mermaid'

// Mermaid is large (~1 MB of chunks). Load it dynamically, only when a diagram
// actually appears, so it stays out of the initial bundle / startup path.
let mermaid: typeof mermaidNs | null = null
async function getMermaid(): Promise<typeof mermaidNs> {
  if (!mermaid) {
    const m = await import('mermaid')
    m.default.initialize({ startOnLoad: false, theme: 'dark', securityLevel: 'strict', darkMode: true })
    mermaid = m.default
  }
  return mermaid
}

// Print/PDF uses mermaid's per-diagram init directive for a light theme, so
// the app's global dark config is untouched.
const LIGHT = '%%{init: {"theme": "default"}}%%\n'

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
