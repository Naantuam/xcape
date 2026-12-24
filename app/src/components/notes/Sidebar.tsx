import { useMemo, useState } from 'react'

type TreeNode = {
  name: string
  path?: string // set on leaves (files); undefined on folders
  children: Map<string, TreeNode>
}

const noExt = (n: string) => n.replace(/\.md$/, '')
const parentOf = (p: string) => {
  const i = p.lastIndexOf('/')
  return i === -1 ? '' : p.slice(0, i)
}

function buildTree(files: string[], folders: string[]): TreeNode {
  const root: TreeNode = { name: '', children: new Map() }
  const ensure = (parts: string[]) => {
    let node = root
    for (const part of parts) {
      let child = node.children.get(part)
      if (!child) {
        child = { name: part, children: new Map() }
        node.children.set(part, child)
      }
      node = child
    }
    return node
  }
  for (const f of folders) if (f) ensure(f.split('/'))
  for (const p of files) {
    const parts = p.split('/')
    const name = parts.pop()!
    ensure(parts).children.set(name, { name, path: p, children: new Map() })
  }
  return root
}

function sortNodes(a: TreeNode, b: TreeNode): number {
  const af = a.path === undefined
  const bf = b.path === undefined
  if (af !== bf) return af ? -1 : 1 // folders first
  return a.name.localeCompare(b.name)
}

type MenuState = { x: number; y: number; path: string; isFolder: boolean }

function Row({
  node,
  depth,
  fullPath,
  active,
  selectedFolder,
  onSelectFile,
  onSelectFolder,
  onMenu,
}: {
  node: TreeNode
  depth: number
  fullPath: string
  active: string | null
  selectedFolder: string | null
  onSelectFile: (p: string) => void
  onSelectFolder: (p: string) => void
  onMenu: (e: React.MouseEvent, path: string, isFolder: boolean) => void
}) {
  const [open, setOpen] = useState(true)
  const isFolder = node.path === undefined
  const pad = { paddingLeft: `${depth * 12 + 8}px` }

  if (isFolder) {
    const kids = [...node.children.values()].sort(sortNodes)
    const selected = fullPath === selectedFolder
    return (
      <div>
        <button
          onClick={() => {
            setOpen((v) => !v)
            onSelectFolder(fullPath)
          }}
          onContextMenu={(e) => onMenu(e, fullPath, true)}
          style={pad}
          className={`flex w-full items-center gap-1 py-1 pr-2 text-left text-xs font-semibold uppercase tracking-wide ${
            selected ? 'bg-brand-dim text-brand' : 'text-faint hover:text-moon'
          }`}
        >
          <span className={`transition-transform ${open ? 'rotate-90' : ''}`}>›</span>
          {node.name}
        </button>
        {open &&
          kids.map((c) => (
            <Row
              key={c.name}
              node={c}
              depth={depth + 1}
              fullPath={`${fullPath}/${c.name}`}
              active={active}
              selectedFolder={selectedFolder}
              onSelectFile={onSelectFile}
              onSelectFolder={onSelectFolder}
              onMenu={onMenu}
            />
          ))}
      </div>
    )
  }

  const isActive = active === node.path
  return (
    <div
      style={pad}
      onContextMenu={(e) => onMenu(e, node.path!, false)}
      className={`flex items-center rounded pr-1 ${
        isActive ? 'bg-brand-dim font-medium text-brand shadow-[inset_0.1875rem_0_0_var(--color-brand)]' : 'text-moon hover:bg-raised'
      }`}
    >
      <button
        onClick={() => onSelectFile(node.path!)}
        aria-current={isActive ? 'page' : undefined}
        className="flex-1 truncate py-1 text-left text-sm"
      >
        {noExt(node.name)}
      </button>
    </div>
  )
}

export function Sidebar({
  paths,
  folders,
  active,
  onSelect,
  onNewFile,
  onNewFolder,
  onRename,
  onDuplicate,
  onDelete,
  onCopyPath,
  query = '',
  onQuery,
  hits = null,
}: {
  paths: string[]
  folders: string[]
  active: string | null
  onSelect: (p: string) => void
  onNewFile: (folder: string) => void
  onNewFolder: (folder: string) => void
  onRename: (path: string, isFolder: boolean) => void
  onDuplicate: (path: string) => void
  onDelete: (path: string, isFolder: boolean) => void
  onCopyPath: (path: string, relative: boolean) => void
  /** Search (req #3): titles + text of every note, on this computer. */
  query?: string
  onQuery?: (q: string) => void
  hits?: { path: string; snippet: string }[] | null
}) {
  const tree = useMemo(() => buildTree(paths, folders), [paths, folders])
  const top = [...tree.children.values()].sort(sortNodes)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [selFolder, setSelFolder] = useState<string | null>(null)

  // Where New note / New folder will land: the selected folder, else the folder
  // of the open note, else the root.
  const targetDir = selFolder ?? (active ? parentOf(active) : '')
  const targetLabel = targetDir || 'root'

  // What the Rename / Duplicate / Delete icons act on: the selected folder, else
  // the open note.
  const sel: { path: string; isFolder: boolean } | null = selFolder
    ? { path: selFolder, isFolder: true }
    : active
      ? { path: active, isFolder: false }
      : null

  function selectFile(p: string) {
    setSelFolder(null)
    onSelect(p)
  }
  function openMenu(e: React.MouseEvent, path: string, isFolder: boolean) {
    e.preventDefault()
    e.stopPropagation()
    setMenu({ x: e.clientX, y: e.clientY, path, isFolder })
  }
  const close = () => setMenu(null)
  const run = (fn: () => void) => () => {
    close()
    fn()
  }

  return (
    <aside className="relative flex h-full min-h-0 flex-col border-r border-edge bg-panel">
      <div className="flex flex-wrap items-center gap-1 border-b border-edge px-2 py-2">
        <span
          className="min-w-0 flex-1 truncate text-xs font-semibold uppercase tracking-wide text-faint"
          title={`New items go in: ${targetLabel}`}
        >
          {selFolder || 'Notes'}
        </span>
        {sel && (
          <>
            <IconBtn title={`Rename ${sel.isFolder ? 'folder' : 'note'}`} onClick={() => onRename(sel.path, sel.isFolder)}>
              <Icon d={PENCIL} />
            </IconBtn>
            {!sel.isFolder && (
              <IconBtn title="Duplicate note" onClick={() => onDuplicate(sel.path)}>
                <Icon d={COPY} />
              </IconBtn>
            )}
            <IconBtn danger title={`Delete ${sel.isFolder ? 'folder' : 'note'}`} onClick={() => onDelete(sel.path, sel.isFolder)}>
              <Icon d={TRASH} />
            </IconBtn>
            <span className="mx-0.5 h-4 w-px bg-edge" />
          </>
        )}
        <IconBtn title={`New note in ${targetLabel}`} onClick={() => onNewFile(targetDir)}>
          <Icon d={NEW_NOTE} />
        </IconBtn>
        <IconBtn title={`New folder in ${targetLabel}`} onClick={() => onNewFolder(targetDir)}>
          <Icon d={NEW_FOLDER} />
        </IconBtn>
      </div>

      {onQuery && (
        <div className="border-b border-edge px-2 py-1.5">
          <input
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onQuery('')
            }}
            placeholder="Search notes"
            className="w-full rounded-md border border-edge bg-void px-2 py-1 text-xs text-suit placeholder:text-faint focus:border-brand-edge focus:outline-none"
          />
        </div>
      )}

      {hits ? (
        <div className="min-h-0 flex-1 overflow-y-auto py-1">
          {hits.length === 0 && <p className="px-3 py-2 text-xs text-faint">Nothing found.</p>}
          {hits.map((h) => (
            <button
              key={h.path}
              onClick={() => onSelect(h.path)}
              className={`block w-full px-3 py-1.5 text-left hover:bg-raised ${h.path === active ? 'bg-brand-dim' : ''}`}
            >
              <div className="truncate text-sm text-suit">{h.path.replace(/\.md$/, '')}</div>
              {h.snippet && <div className="line-clamp-2 text-xs text-faint">{h.snippet}</div>}
            </button>
          ))}
        </div>
      ) : (
      <div
        className="min-h-0 flex-1 overflow-y-auto py-1"
        onClick={(e) => {
          if (e.target === e.currentTarget) setSelFolder(null)
        }}
      >
        {top.length === 0 && <p className="px-3 py-2 text-xs text-faint">No notes yet.</p>}
        {top.map((n) => (
          <Row
            key={n.name}
            node={n}
            depth={0}
            fullPath={n.name}
            active={active}
            selectedFolder={selFolder}
            onSelectFile={selectFile}
            onSelectFolder={setSelFolder}
            onMenu={openMenu}
          />
        ))}
      </div>
      )}

      {menu && (
        <>
          <div className="fixed inset-0 z-40" onClick={close} onContextMenu={(e) => e.preventDefault()} />
          <div
            className="fixed z-50 min-w-[11rem] overflow-hidden rounded-md border border-edge bg-raised py-1 text-sm text-moon shadow-xl"
            style={{ left: Math.min(menu.x, window.innerWidth - 190), top: Math.min(menu.y, window.innerHeight - 260) }}
          >
            {menu.isFolder ? (
              <>
                <Item onClick={run(() => onNewFile(menu.path))}>New note here</Item>
                <Item onClick={run(() => onNewFolder(menu.path))}>New folder here</Item>
                <Sep />
                <Item onClick={run(() => onRename(menu.path, true))}>Rename</Item>
                <Item danger onClick={run(() => onDelete(menu.path, true))}>Delete folder</Item>
              </>
            ) : (
              <>
                <Item onClick={run(() => onSelect(menu.path))}>Open</Item>
                <Item onClick={run(() => onRename(menu.path, false))}>Rename</Item>
                <Item onClick={run(() => onDuplicate(menu.path))}>Duplicate</Item>
                <Item danger onClick={run(() => onDelete(menu.path, false))}>Delete</Item>
              </>
            )}
            <Sep />
            <Item onClick={run(() => onCopyPath(menu.path, false))}>Copy path</Item>
            <Item onClick={run(() => onCopyPath(menu.path, true))}>Copy relative path</Item>
          </div>
        </>
      )}
    </aside>
  )
}

function IconBtn({
  children,
  title,
  onClick,
  danger,
}: {
  children: React.ReactNode
  title: string
  onClick: () => void
  danger?: boolean
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={`shrink-0 rounded px-1.5 py-0.5 text-sm text-moon hover:bg-raised ${danger ? 'hover:text-danger' : 'hover:text-brand'}`}
    >
      {children}
    </button>
  )
}

function Item({ children, onClick, danger }: { children: React.ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={`block w-full px-3 py-1.5 text-left hover:bg-void ${danger ? 'text-danger hover:text-danger' : 'hover:text-suit'}`}
    >
      {children}
    </button>
  )
}

function Sep() {
  return <div className="my-1 border-t border-edge" />
}

// One consistent line-icon set (24-unit grid, stroke = currentColor) instead of mixed emoji.
const PENCIL = 'M4 20h4L19 9l-4-4L4 16v4z M13.5 6.5l4 4'
const COPY = 'M9 9h10v11H9z M5 15V4h10'
const TRASH = 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v6 M14 11v6'
const NEW_NOTE = 'M6 3h8l4 4v14H6z M14 3v4h4 M12 11v6 M9 14h6'
const NEW_FOLDER = 'M3 6h6l2 2h10v11H3z M12 11v5 M9.5 13.5h5'

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}
