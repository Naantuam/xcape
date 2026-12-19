import { useState } from 'react'
import { NodeViewContent, NodeViewWrapper } from '@tiptap/react'
import type { ReactNodeViewProps } from '@tiptap/react'
import { MermaidBlock } from './MermaidBlock.tsx'

// Code blocks inside the rich editor. A ```mermaid block shows the drawn
// diagram; its source appears while the cursor is inside it (or via the
// button). Other code blocks are plain monospace.
export function CodeBlockView({ node, selectionInside }: ReactNodeViewProps) {
  const [open, setOpen] = useState(false)
  const lang = (node.attrs.language as string | null) ?? ''
  const isDiagram = lang === 'mermaid'
  const showSource = !isDiagram || open || !!selectionInside || !node.textContent.trim()

  return (
    <NodeViewWrapper className="rich-code my-3">
      {isDiagram && (
        <div contentEditable={false}>
          {node.textContent.trim() ? (
            <MermaidBlock code={node.textContent.trim()} />
          ) : (
            <div className="my-3 rounded-md border border-dashed border-edge p-4 text-center text-xs text-faint">
              Empty diagram — type Mermaid below
            </div>
          )}
          <div className="-mt-2 mb-1 flex justify-end">
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="rounded px-2 py-0.5 text-[11px] text-faint hover:bg-raised hover:text-suit"
            >
              {showSource ? 'Hide source' : 'Edit diagram'}
            </button>
          </div>
        </div>
      )}
      <pre className={`md-code ${showSource ? '' : 'rich-code-hidden'}`}>
        {lang && !isDiagram && (
          <span contentEditable={false} className="rich-code-lang">
            {lang}
          </span>
        )}
        <NodeViewContent<'code'> as="code" />
      </pre>
    </NodeViewWrapper>
  )
}
