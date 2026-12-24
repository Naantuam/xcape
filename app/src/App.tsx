import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Panel, PanelGroup, PanelResizeHandle, type ImperativePanelHandle } from 'react-resizable-panels'
import { Engine, defaultSettings } from '@engine'
import type { Settings, Mode, PrepareResult } from '@engine'
import { OfflineEchoAdapter, OpenRouterAdapter } from './lib/model.ts'
import type { ModelAdapter } from './lib/model.ts'
import { loadAiConfig, saveAiConfig, DEFAULT_MODEL, MODEL_CHOICES } from './lib/aiConfig.ts'
import { AiSettings } from './components/AiSettings.tsx'
import { store } from './lib/store.ts'
import type { Workspace } from './lib/workspaces.ts'
import { workspacePrompt, actionParts, joinParts, planNote, ACTIONS, ASK_DECISION_INSTRUCTION, decisionContent } from './lib/purpose.ts'
import type { Goal, AiAction } from './lib/purpose.ts'
import { GoalDialog } from './components/GoalDialog.tsx'
import { CaptureDialog } from './components/CaptureDialog.tsx'
import { FloatingCapture } from './components/FloatingCapture.tsx'
import type { CaptureDest, CapturedImage } from './components/CaptureDialog.tsx'
import { TodayButton } from './components/TodayButton.tsx'
import { GoalInline } from './components/GoalInline.tsx'
import { appendCapture, searchNotes, INBOX } from './lib/capture.ts'
import { readImageText } from './lib/ocr.ts'
import { transcribe, startRecording } from './lib/voice.ts'
import type { NoteText } from './lib/capture.ts'
import {
  vaultStatus,
  createVault,
  unlockWithDevice,
  unlockWithPassphrase,
  unlockWithAccount,
  syncRecoveryCopy,
  accountHasPassphrase,
  saveMap,
  loadMap,
  saveConversations,
  loadConversations,
  savePrefs,
  loadPrefs,
  saveCommitments,
  loadCommitments,
  saveAttachment,
  loadAttachment,
  sweepAttachments,
} from './lib/vaultKeys.ts'
import {
  projectOf,
  openFor,
  isOverdue,
  placeholdersIn,
  accountabilityPrompt,
  parseReply,
  applyUpdate,
  moveCommitments,
  dropCommitments,
  WORKSPACE_PROJECT,
  reschedule,
  confirmDue,
  newCommitment,
  formatDue,
} from './lib/accountability.ts'
import { syncReminders, setOpenWorkspace, onReminder } from './lib/reminders.ts'
import { CalendarView } from './components/CalendarView.tsx'
import type { CalItem } from './components/CalendarView.tsx'
import { ReminderSetting } from './components/ReminderSetting.tsx'
import type { Commitment } from './lib/accountability.ts'
import { today } from './lib/accountability.ts'
import { labelPlaceholders, countHidden, exportPath, exportFooter, identityLine, shareText } from './lib/exportDoc.ts'
import type { Identity, Signature } from './lib/exportDoc.ts'
import { ExportDialog } from './components/ExportDialog.tsx'
import type { ExportFormat } from './components/ExportDialog.tsx'
import { Sidebar } from './components/notes/Sidebar.tsx'
import { NoteEditor } from './components/notes/NoteEditor.tsx'
import { RichEditor } from './components/notes/RichEditor.tsx'
import type { ProviderOption } from './components/notes/ModelPicker.tsx'
import { Preview } from './components/notes/Preview.tsx'
import { ConversationPane } from './components/notes/ConversationPane.tsx'
import type { ChatMessage, CheckInItem } from './components/notes/ConversationPane.tsx'
import { SettingsPanel } from './components/SettingsPanel.tsx'
import { TagManager } from './components/TagManager.tsx'
import type { UserTag } from './components/TagManager.tsx'
import { PreviewDialog } from './components/PreviewDialog.tsx'
import { IdeaOverlay } from './components/IdeaOverlay.tsx'
import { recentTurns, noteText, notePrompt } from './lib/chatContext.ts'
import { stripAttachments, setAttachmentResolver, newAttachmentId, attachmentMarkdown, shrinkImage, referencedAttachments } from './lib/attachments.ts'
import type { Turn } from './lib/model.ts'
import { AccountPassphrase } from './components/AccountPassphrase.tsx'
import { ScreenshotSetting } from './components/ScreenshotSetting.tsx'
import { GlowIcon } from './components/GlowIcon.tsx'
import { titleFromIdea, titleFromReply, splitGoal, noteFromReply, IDEA_START_INSTRUCTION } from './lib/idea.ts'

const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: 'general', label: 'Standard', hint: 'Sensible defaults for everyday drafting' },
  { id: 'ultra', label: 'Ultra privacy', hint: 'Redact everything — for sensitive / pentest work' },
]

const TAG_TYPES = ['TERM', 'CLIENT', 'PERSON', 'PROJECT']

type Dialog =
  | { kind: 'new-file'; base: string } // base = parent folder ('' = root)
  | { kind: 'new-folder'; base: string }
  | { kind: 'rename'; path: string; isFolder: boolean }

const joinPath = (base: string, name: string) => (base ? `${base}/${name}` : name)
const parentOf = (p: string) => {
  const i = p.lastIndexOf('/')
  return i === -1 ? '' : p.slice(0, i)
}
const baseName = (p: string) => p.split('/').pop() ?? p
const stripMd = (n: string) => n.replace(/\.md$/, '')

// Validate a user-entered name/path. "/" is allowed (it nests), but reject empty
// segments, "." / "..", leading-dot (hidden, would vanish from the tree and could
// collide with .xcape), and control chars / backslashes.
function invalidName(raw: string): string | null {
  for (const seg of raw.split('/')) {
    if (seg === '') return 'Remove empty path parts — no leading, trailing, or doubled “/”.'
    if (seg === '.' || seg === '..') return '“.” and “..” are not allowed in names.'
    if (seg.startsWith('.')) return 'Names can’t start with “.” — those are hidden.'
    // Backslash, control chars, and the characters Windows forbids in file
    // names — rejected everywhere so a vault stays portable across OSes.
    // eslint-disable-next-line no-control-regex
    if (/[\\:*?"<>|\u0000-\u001f]/.test(seg)) return 'Names can’t contain \\ : * ? " < > | or control characters.'
  }
  return null
}

// Conversations are keyed by note path, so they must follow renames and be
// dropped on delete — otherwise a renamed note "loses" its thread and deleted
// notes leave orphaned (encrypted) threads behind.
type Threads = Record<string, ChatMessage[]>
const underPath = (k: string, path: string, isFolder: boolean) => k === path || (isFolder && k.startsWith(path + '/'))
function moveThreads(m: Threads, from: string, to: string, isFolder: boolean): Threads {
  const out: Threads = {}
  for (const [k, v] of Object.entries(m)) out[underPath(k, from, isFolder) ? to + k.slice(from.length) : k] = v
  return out
}
function dropThreads(m: Threads, path: string, isFolder: boolean): Threads {
  const out: Threads = {}
  for (const [k, v] of Object.entries(m)) if (!underPath(k, path, isFolder)) out[k] = v
  return out
}

// Stateless offline stand-in — one shared instance (no per-render ref read).
const ECHO = new OfflineEchoAdapter()

// The passphrase is the recovery factor and (once sync exists) the only thing
// guarding the server-side ciphertext against an offline guess. Require length.

export default function App({ workspace, onClose }: { workspace: Workspace; onClose: (canReturn: boolean) => void }) {
  // --- notes ---
  const [paths, setPaths] = useState<string[]>([])
  const [folders, setFolders] = useState<string[]>([])
  const [activePath, setActivePath] = useState<string | null>(null)
  // Idea-first overlay (req #14): opens by itself in a new, empty workspace.
  const [ideaOpen, setIdeaOpen] = useState(false)
  // A note started from an idea gets its title from the AI's first reply (like a
  // chat tab name). Holds that note's path until then; any manual rename wins.
  const autoTitlePath = useRef<string | null>(null)
  // A brand-new workspace opens on the idea screen, before the passphrase. The
  // idea waits here until the workspace is protected, then becomes its goal
  // and its first note.
  // A new workspace's idea, talked through with the AI before any note exists.
  // The conversation lives under the note's future path; the AI's first reply
  // sets the goal and creates the note there.
  const [starting, setStarting] = useState<{ idea: string; path: string } | null>(null)
  const [pendingPath, setPendingPath] = useState<string | null>(null) // the thread a reviewed send belongs to
  // The open note right now (a reply can land after the user switched notes).
  const activeRef = useRef<string | null>(null)
  useEffect(() => {
    activeRef.current = activePath
  }, [activePath])
  const [content, setContent] = useState('')
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [dialogValue, setDialogValue] = useState('')
  const saveTimer = useRef<number | null>(null)

  // --- redaction ---
  const [settings, setSettings] = useState<Settings>(() => defaultSettings('general'))
  const [tags, setTags] = useState<UserTag[]>([])
  const [preview, setPreview] = useState<PrepareResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [showPrivacy, setShowPrivacy] = useState(false)
  const [selection, setSelection] = useState('')
  const [flash, setFlash] = useState('')

  // --- AI conversation (right pane) ---
  const [messages, setMessages] = useState<Record<string, ChatMessage[]>>({}) // keyed by note path
  const [draft, setDraft] = useState('')
  const [pendingDraft, setPendingDraft] = useState('') // what the current preview-gate is about to send
  const [pendingLabel, setPendingLabel] = useState('') // set when a job button (not typing) started it
  // Xcape's own instruction for a job button: sent, but shown behind "Show everything" in the review screen.
  const [pendingInstruction, setPendingInstruction] = useState('')
  const [centerView, setCenterView] = useState<'today' | 'write' | 'markdown'>('write')

  // --- daily-driver home + capture + search (req #4, #3) ---
  // Per-workspace, on this computer only: recently opened note paths and the
  // last day Today was shown. (Paths only — never note text.)
  const recentKey = `xcape.ws.${workspace.id}.recent`
  const homeDayKey = `xcape.ws.${workspace.id}.homeDay`
  const [recent, setRecent] = useState<string[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(recentKey) || '[]') as string[]
      return Array.isArray(v) ? v : []
    } catch {
      return []
    }
  })
  const [captureNotes, setCaptureNotes] = useState<NoteText[] | null>(null) // non-null = capture open
  const [query, setQuery] = useState('')
  const [searchIndex, setSearchIndex] = useState<NoteText[] | null>(null)

  // --- accountability memory (redacted commitments, encrypted at rest) ---
  const [commitments, setCommitments] = useState<Commitment[]>([])
  const commitmentsRef = useRef(commitments) // for the reminder clock (reads the latest)
  useEffect(() => {
    commitmentsRef.current = commitments
  }, [commitments])

  // --- purpose: this workspace's goal (encrypted in prefs; asked once) ---
  const [goal, setGoal] = useState<Goal | null>(null)
  // The goal as the AI will see it for the request under review (redacted), or null.
  const [pendingGoal, setPendingGoal] = useState<string | null>(null)
  // Context for typed messages (like an IDE's current file + chat history), redacted.
  const [noteAttached, setNoteAttached] = useState(true)
  const [pendingNote, setPendingNote] = useState<{ name: string; text: string } | null>(null)
  const [pendingHistory, setPendingHistory] = useState<Turn[]>([])

  // --- identity for shares (req #11): saved encrypted, used only when ticked ---
  const [identity, setIdentity] = useState<Identity>({ name: '', company: '' })

  // --- export (Demo polish) ---
  const [exportPrep, setExportPrep] = useState<{ safe: PrepareResult; hidden: number } | null>(null)
  const [printJob, setPrintJob] = useState<{ text: string; footer: string; title: string } | null>(null)

  // --- vault keys (encrypted-at-rest map) ---
  const [masterKey, setMasterKey] = useState<string | null>(null)
  const [vaultGate, setVaultGate] = useState<'none' | 'unlock' | 'corrupt' | 'error'>('none')
  const [gatePass, setGatePass] = useState('')
  const [gateError, setGateError] = useState('')
  const [gateBusy, setGateBusy] = useState(false)

  // --- model (BYOK) ---
  const [aiConfig, setAiConfig] = useState(loadAiConfig)
  const [provider, setProvider] = useState<'echo' | 'openrouter'>(() => (loadAiConfig().apiKey.trim() ? 'openrouter' : 'echo'))
  useEffect(() => saveAiConfig(aiConfig), [aiConfig])
  const hasKey = aiConfig.apiKey.trim().length > 0
  const adapter = useMemo<ModelAdapter>(() => {
    if (provider === 'openrouter' && hasKey) {
      return new OpenRouterAdapter(aiConfig.apiKey.trim(), aiConfig.model.trim() || DEFAULT_MODEL)
    }
    return ECHO
  }, [provider, hasKey, aiConfig.apiKey, aiConfig.model])
  // Picker entries: offline echo, then each curated model (plus the saved model
  // if it's a custom id). Picking a model switches to OpenRouter and remembers it.
  const currentModel = aiConfig.model.trim() || DEFAULT_MODEL
  // Every model is listed; without a key the cloud models are shown greyed
  // out with the reason, so users can see what's available.
  const noKeyReason = 'Add your OpenRouter key in Privacy → AI model'
  const providers: ProviderOption[] = [
    { id: 'echo', label: 'Offline echo', note: 'Nothing leaves this computer' },
    ...MODEL_CHOICES.map((m) => ({
      id: `or:${m.id}`,
      label: m.name,
      note: m.note,
      disabled: hasKey ? undefined : noKeyReason,
    })),
    ...(hasKey && !MODEL_CHOICES.some((m) => m.id === currentModel)
      ? [{ id: `or:${currentModel}`, label: currentModel, note: 'custom model' }]
      : []),
  ]
  const activeProvider = provider === 'openrouter' && hasKey ? `or:${currentModel}` : 'echo'
  const pickProvider = (id: string) => {
    if (id === 'echo') return setProvider('echo')
    setAiConfig((c) => ({ ...c, model: id.slice(3) }))
    setProvider('openrouter')
  }

  // Resizable/collapsible side panes.
  const sidebarPanel = useRef<ImperativePanelHandle>(null)
  const convoPanel = useRef<ImperativePanelHandle>(null)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [convoOpen, setConvoOpen] = useState(true)
  function toggleSidebar() {
    const p = sidebarPanel.current
    if (!p) return
    if (p.isCollapsed()) p.expand()
    else p.collapse()
  }
  function toggleConvo() {
    const p = convoPanel.current
    if (!p) return
    if (p.isCollapsed()) p.expand()
    else p.collapse()
  }

  // One mutable engine for the session (its map keeps placeholders stable across
  // sends). Lazy-init via a helper so it's never constructed or read during render.
  // Held in state (created once) so render-time reads — e.g. rehydrating the
  // check-in card — are allowed; the instance itself is mutated, never replaced.
  const [engineInstance] = useState(() => new Engine(settings))
  function getEngine(): Engine {
    return engineInstance
  }

  // Load the note list on first mount.
  useEffect(() => {
    void (async () => {
      // A very big folder (e.g. one picked with "Use it anyway") takes a while to scan.
      const slow = window.setTimeout(() => setFlash('Looking for notes in every folder… a big folder can take a while.'), 1500)
      const list = await refresh().finally(() => {
        window.clearTimeout(slow)
        setFlash((f) => (f.startsWith('Looking for notes') ? '' : f))
      })
      if (!list.length) setIdeaOpen(true)
      const resume = recent.find((p) => list.includes(p)) ?? list[0]
      if (resume) {
        setActivePath(resume)
        setContent(await store.read(resume))
      }
      // The first time a workspace is opened each day, start on Today.
      if (localStorage.getItem(homeDayKey) !== today() && list.length) {
        localStorage.setItem(homeDayKey, today())
        setCenterView('today')
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Unlock the encrypted redaction map on first mount: open silently on a known
  // device, else prompt (setup on first run, passphrase on a new device).
  useEffect(() => {
    void (async () => {
      let status
      try {
        status = await vaultStatus()
      } catch (e) {
        // Never leave the user on a blank workspace with no question and no
        // explanation (e.g. the folder became unreadable).
        setGateError(e instanceof Error ? e.message : String(e))
        setVaultGate('error')
        return
      }
      // Workspaces open without a prompt; the account passphrase is only asked
      // on a computer that has never opened this workspace or the account.
      const mk =
        status === 'device-ready'
          ? await unlockWithDevice()
          : status === 'account-ready'
            ? await unlockWithAccount()
            : status === 'absent'
              ? await createVault().catch((e: unknown) => {
                  setGateError(e instanceof Error ? e.message : String(e))
                  return null
                })
              : null
      if (mk) {
        await applyMasterKey(mk)
        void syncRecoveryCopy().catch(() => {})
        return
      }
      if (status === 'absent') {
        setVaultGate('error')
      } else if (status === 'corrupt') {
        setVaultGate('corrupt') // never offer setup over damaged keys — that would destroy the vault
      } else {
        setVaultGate('unlock')
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Adopt a master key: load the stored map + conversations (if any), then set
  // the key last so the persist effect sees the loaded threads, not empty state.
  async function applyMasterKey(mk: string) {
    const mapJSON = await loadMap(mk)
    if (mapJSON) getEngine().importMap(mapJSON)
    const convJSON = await loadConversations(mk)
    if (convJSON) {
      try {
        setMessages(JSON.parse(convJSON) as Record<string, ChatMessage[]>)
      } catch {
        /* ignore corrupt conversation blob */
      }
    }
    const commitJSON = await loadCommitments(mk)
    if (commitJSON) {
      try {
        const list = JSON.parse(commitJSON) as Commitment[]
        if (Array.isArray(list)) setCommitments(list)
      } catch {
        /* ignore corrupt memory blob */
      }
    }
    const prefsJSON = await loadPrefs(mk)
    if (prefsJSON) {
      try {
        const p = JSON.parse(prefsJSON) as { tags?: UserTag[]; settings?: Settings; goal?: Goal; identity?: Identity }
        if (p.identity && typeof p.identity.name === 'string') setIdentity(p.identity)
        if (Array.isArray(p.tags)) setTags(p.tags)
        if (p.settings) setSettings(p.settings)
        if (p.goal && typeof p.goal.text === 'string') setGoal(p.goal)
      } catch {
        /* ignore corrupt prefs blob */
      }
    }
    setAttachmentResolver((id) => loadAttachment(id, mk)) // notes can now show their encrypted images
    setMasterKey(mk)
  }
  useEffect(() => () => setAttachmentResolver(null), []) // forget the key when this workspace closes
  // Images removed from notes since last time: delete their encrypted files.
  useEffect(() => {
    void sweepAttachments()
  }, [])

  // Persist the (possibly newly-interned) map, encrypted. No-op until unlocked.
  function persistMap() {
    if (!masterKey) return
    void saveMap(getEngine().exportMap(), masterKey)
  }

  // Persist conversations (encrypted) whenever they change, debounced.
  useEffect(() => {
    if (!masterKey) return
    const t = window.setTimeout(() => void saveConversations(JSON.stringify(messages), masterKey), 500)
    return () => clearTimeout(t)
  }, [messages, masterKey])

  // Persist the accountability memory (encrypted) whenever it changes, debounced.
  useEffect(() => {
    if (!masterKey) return
    const t = window.setTimeout(() => void saveCommitments(JSON.stringify(commitments), masterKey), 500)
    return () => clearTimeout(t)
  }, [commitments, masterKey])

  // Check-in card for the open note's project: open commitments, rehydrated for
  // display only (the stored + sent form stays redacted). Built locally — no network.
  // masterKey is a dep because unlocking imports the map the rehydration needs.
  const checkIn = useMemo<CheckInItem[]>(
    () =>
      activePath && masterKey
        ? openFor(commitments, projectOf(activePath)).map((c) => ({
            id: c.id,
            text: engineInstance.rehydrateReply(c.text, placeholdersIn(c.text)),
            due: c.due,
            time: c.time,
            confirmed: c.confirmed,
            overdue: isOverdue(c),
            since: c.createdAt.slice(0, 10),
          }))
        : [],
    [commitments, activePath, masterKey, engineInstance],
  )

  // Today + calendar: every commitment with its status, rehydrated for display only.
  const calItems = useMemo<CalItem[]>(
    () =>
      masterKey && centerView === 'today'
        ? commitments.map((c) => ({
            id: c.id,
            text: engineInstance.rehydrateReply(c.text, placeholdersIn(c.text)),
            due: c.due,
            time: c.time,
            confirmed: c.confirmed,
            status: c.status,
            overdue: isOverdue(c),
            note: c.note,
          }))
        : [],
    [commitments, masterKey, engineInstance, centerView],
  )

  // Header date badge: missed (past due, still open) and due today. Counts only, no text.
  // Re-counted every minute so a time that passes turns "due today" into "missed".
  const [clock, setClock] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setClock((n) => n + 1), 60_000)
    return () => clearInterval(t)
  }, [])
  const dayCounts = useMemo(() => {
    const t = today()
    let missed = 0
    let dueToday = 0
    for (const c of commitments) {
      if (c.status !== 'open' || !c.due) continue
      if (isOverdue(c)) missed++
      else if (c.due === t) dueToday++
    }
    return { missed, dueToday }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- clock forces a re-count
  }, [commitments, clock])

  // Reminders: keep this workspace's part of the schedule (ids + times only, no
  // text) up to date, and lend the decrypted text while it is open and unlocked.
  useEffect(() => {
    if (!masterKey) return
    syncReminders(workspace.id, workspace.name, commitments)
  }, [commitments, masterKey, workspace.id, workspace.name])
  useEffect(() => {
    if (!masterKey) return
    setOpenWorkspace(workspace.id, (id) => {
      const c = commitmentsRef.current.find((x) => x.id === id)
      return c ? { text: engineInstance.rehydrateReply(c.text, placeholdersIn(c.text)), due: c.due, time: c.time } : null
    })
    return () => setOpenWorkspace(null)
  }, [masterKey, workspace.id, engineInstance])
  useEffect(() => onReminder((title) => showFlash(`🔔 ${title}`)), [])

  function rescheduleCommitment(id: string, due: string, time: string) {
    try {
      setCommitments((all) => reschedule(all, id, due, time))
      // The goal's deadline is a commitment: moving it in the calendar moves the goal's date too.
      if (goal && goal.commitmentId === id) setGoal({ ...goal, due })
      showFlash(due ? `Due ${formatDue(due, time)}` : 'Date removed')
    } catch (e) {
      showFlash(e instanceof Error ? e.message : String(e))
    }
  }

  // "Ask AI" in the calendar: the AI checks one decision against the goal and
  // what else is due around then. Through the review gate like every send; the
  // reply lands in the open note's conversation and you stay on Today.
  async function askAboutCommitment(item: CalItem) {
    const path = activePath ?? (item.note && paths.includes(item.note) ? item.note : (recent.find((p) => paths.includes(p)) ?? paths[0]))
    if (!path) return showFlash('Start a note first, so the AI has a conversation to answer in')
    if (path !== activePath) {
      await flush()
      setActivePath(path)
      setContent(await store.read(path))
      rememberRecent(path)
    }
    convoPanel.current?.expand()
    const content = decisionContent(item, calItems)
    review(joinParts({ instruction: ASK_DECISION_INSTRUCTION, content }), 'Ask AI · check this decision', path, ASK_DECISION_INSTRUCTION)
  }

  function confirmCommitment(id: string) {
    setCommitments((all) => confirmDue(all, id))
  }

  // A commitment typed in the calendar: stored redacted, like every commitment.
  async function addCommitment(text: string, due: string, time: string) {
    const engine = getEngine()
    engine.settings = settings
    const red = engine.prepareForSend(text, { userTags: tags })
    if (red.redacted == null) {
      showFlash('That can’t be saved: it looks like it holds a secret Xcape won’t store.')
      return
    }
    persistMap()
    const project = activePath ? projectOf(activePath) : WORKSPACE_PROJECT
    setCommitments((all) => [...all, newCommitment(red.redacted!, due, time, { project, note: activePath ?? '' })])
    showFlash(due ? `Added for ${formatDue(due, time)}` : 'Added')
  }

  function markCommitment(id: string, status: 'done' | 'dropped') {
    const now = new Date().toISOString()
    setCommitments((all) => all.map((c) => (c.id === id ? { ...c, status, updatedAt: now } : c)))
    showFlash(status === 'done' ? 'Marked done' : 'Dropped')
  }

  function notYet(item: CheckInItem) {
    setDraft(`About "${item.text}" — not done yet. `)
  }

  // Persist privacy tags + redaction settings (encrypted — tags hold secret values).
  // Without this, a restart silently drops tags and resets Ultra → Standard.
  useEffect(() => {
    if (!masterKey) return
    const t = window.setTimeout(() => void savePrefs(JSON.stringify({ tags, settings, goal, identity }), masterKey), 500)
    return () => clearTimeout(t)
  }, [tags, settings, goal, identity, masterKey])

  async function submitGate() {
    if (!gatePass.trim()) return
    // Count only meaningful characters — "a" + nine spaces must not pass.
    // Count only real characters: spaces anywhere don't add strength.
    setGateBusy(true)
    setGateError('')
    try {
      const mk = await unlockWithPassphrase(gatePass)
      await applyMasterKey(mk)
      setVaultGate('none')
      setGatePass('')
    } catch {
      setGateError('Wrong passphrase — try again.')
    } finally {
      setGateBusy(false)
    }
  }

  async function refresh(): Promise<string[]> {
    const [p, f] = await Promise.all([store.list(), store.folders()])
    setPaths(p)
    setFolders(f)
    return p
  }

  function scheduleSave(path: string, value: string) {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    // Bind the store now: if the user switches workspace before the timer fires,
    // the write must still land in THIS workspace, never the next one.
    const s = store
    saveTimer.current = window.setTimeout(() => void s.write(path, value), 500)
  }

  async function flush() {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current)
      saveTimer.current = null
    }
    if (activePath) await store.write(activePath, content)
  }

  function rememberRecent(path: string) {
    setRecent((r) => {
      const next = [path, ...r.filter((p) => p !== path)].slice(0, 8)
      localStorage.setItem(recentKey, JSON.stringify(next))
      return next
    })
  }

  async function selectNote(path: string) {
    if (centerView === 'today') setCenterView('write')
    if (path === activePath) return
    await flush()
    setActivePath(path)
    setContent(await store.read(path))
    rememberRecent(path)
  }

  function onEdit(v: string) {
    setContent(v)
    if (activePath) scheduleSave(activePath, v)
  }

  async function openNote(path: string) {
    if (centerView === 'today') setCenterView('write')
    setActivePath(path)
    setContent(await store.read(path))
    rememberRecent(path)
  }

  // --- capture (req #2, #3) ---
  async function loadAllNotes(): Promise<NoteText[]> {
    const list = paths.filter((p) => !p.startsWith('exports/'))
    return Promise.all(list.map(async (path) => ({ path, content: path === activePath ? content : await store.read(path) })))
  }

  async function openCapture() {
    setCaptureNotes(await loadAllNotes())
  }

  async function saveCapture(target: CaptureDest, text: string, images: CapturedImage[]) {
    setCaptureNotes(null)
    const d = new Date()
    const stamp = `${today()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
    try {
      // Images: shrunk, encrypted with this workspace's key, linked from the note.
      const imageLines: string[] = []
      if (images.length) {
        if (!masterKey) throw new Error('this workspace is locked, so images can’t be stored')
        for (const img of images) {
          const id = newAttachmentId()
          await saveAttachment(id, await shrinkImage(img.blob), masterKey)
          imageLines.push(attachmentMarkdown(id, img.label))
        }
      }
      text = [...imageLines, text.trim()].filter(Boolean).join('\n\n')
      let dest = target.path
      if (target.new) {
        const stem = dest.replace(/\.md$/, '')
        for (let n = 2; paths.includes(dest); n++) dest = `${stem} ${n}.md`
        await store.create(dest, `# ${stem}\n`)
      }
      if (dest === activePath) {
        if (saveTimer.current) {
          clearTimeout(saveTimer.current)
          saveTimer.current = null
        }
        const next = appendCapture(content, text, stamp)
        setContent(next)
        await store.write(dest, next)
      } else {
        const existing = paths.includes(dest) || target.new ? await store.read(dest) : dest === INBOX ? '# Inbox\n' : ''
        await store.write(dest, appendCapture(existing, text, stamp))
        await refresh()
      }
      setSearchIndex(null) // contents changed
      showFlash(`Captured to ${dest.replace(/\.md$/, '')}`)
    } catch (e) {
      showFlash(`Capture failed: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  // --- search (req #3): titles + text, on this computer ---
  async function onSearch(q: string) {
    setQuery(q)
    if (q.trim() && !searchIndex) setSearchIndex(await loadAllNotes())
    if (!q.trim()) setSearchIndex(null) // rebuild fresh next time
  }
  const searchHits = query.trim() && searchIndex ? searchNotes(query, searchIndex) : null

  // --- Today (req #4) ---
  // Open the new-file / new-folder / rename dialog prefilled appropriately.
  function startDialog(d: Dialog) {
    setDialog(d)
    setDialogValue(d.kind === 'rename' ? (d.isFolder ? baseName(d.path) : stripMd(baseName(d.path))) : '')
  }

  async function submitDialog() {
    if (!dialog) return
    const raw = dialogValue.trim()
    if (!raw) return
    const bad = invalidName(raw)
    if (bad) {
      alert(bad)
      return
    }
    try {
      if (dialog.kind === 'new-file') {
        const rel = joinPath(dialog.base, raw.endsWith('.md') ? raw : `${raw}.md`)
        await store.create(rel, `# ${stripMd(baseName(rel))}\n\n`)
        await flush()
        await refresh()
        await openNote(rel)
      } else if (dialog.kind === 'new-folder') {
        await store.mkdir(joinPath(dialog.base, raw))
        await refresh()
      } else {
        // rename, within the same parent folder
        const to = joinPath(parentOf(dialog.path), dialog.isFolder ? raw : raw.endsWith('.md') ? raw : `${raw}.md`)
        if (to === dialog.path) {
          setDialog(null)
          return
        }
        const from = dialog.path
        if (dialog.isFolder) {
          await store.renameFolder(from, to)
          setMessages((m) => moveThreads(m, from, to, true))
          setCommitments((c) => moveCommitments(c, from, to, true))
          if (activePath && (activePath === dialog.path || activePath.startsWith(dialog.path + '/'))) {
            setActivePath(to + activePath.slice(dialog.path.length))
          }
        } else {
          if (activePath === dialog.path) await flush()
          if (autoTitlePath.current === from) autoTitlePath.current = null // the user named it
          await store.rename(from, to)
          setMessages((m) => moveThreads(m, from, to, false))
          setCommitments((c) => moveCommitments(c, from, to, false))
          if (activePath === from) setActivePath(to)
        }
        await refresh()
      }
    } catch (e) {
      alert(e instanceof Error ? e.message : String(e))
      return
    }
    setDialog(null)
    setDialogValue('')
  }

  async function duplicateNote(path: string) {
    const dir = parentOf(path)
    const stem = stripMd(baseName(path))
    // find a free "name copy.md"
    let n = 1
    let to = joinPath(dir, `${stem} copy.md`)
    while (paths.includes(to)) to = joinPath(dir, `${stem} copy ${++n}.md`)
    await store.copy(path, to)
    await refresh()
    showFlash(`Duplicated to “${stripMd(baseName(to))}”`)
  }

  async function deleteEntry(path: string, isFolder: boolean) {
    const label = isFolder ? `folder "${path}" and everything in it` : `"${stripMd(baseName(path))}"`
    if (!confirm(`Delete ${label}? This can't be undone.`)) return
    const hitActive = activePath === path || (isFolder && activePath?.startsWith(path + '/'))
    if (hitActive && saveTimer.current) {
      clearTimeout(saveTimer.current)
      saveTimer.current = null
    } else if (activePath) {
      await flush()
    }
    // The images these notes hold: once no other note uses them, their files go too.
    const gone = new Set<string>()
    for (const p of isFolder ? paths.filter((q) => q.startsWith(path + '/')) : [path]) {
      for (const id of referencedAttachments(p === activePath ? content : await store.read(p).catch(() => ''))) gone.add(id)
    }
    try {
      if (isFolder) await store.removeFolder(path)
      else await store.remove(path)
    } catch (e) {
      showFlash(`Delete failed: ${e instanceof Error ? e.message : String(e)}`)
      return
    }
    if (gone.size) void sweepAttachments(gone)
    setMessages((m) => dropThreads(m, path, isFolder))
    setCommitments((c) => dropCommitments(c, path, isFolder))
    const list = await refresh()
    if (hitActive) {
      if (list.length) await openNote(list[0])
      else {
        setActivePath(null)
        setContent('')
      }
    }
  }

  async function copyPath(path: string, relative: boolean) {
    let text = path
    if (!relative) {
      const abs = await store.absolutePath(path)
      text = abs ?? path
    }
    try {
      await navigator.clipboard.writeText(text)
      showFlash(`Copied ${relative ? 'relative path' : 'path'}`)
    } catch {
      showFlash(text)
    }
  }

  // --- tagging ---
  function showFlash(msg: string) {
    setFlash(msg)
    window.setTimeout(() => setFlash(''), 2200)
  }

  // Add the selected text as a tag, or keep the existing one with the same name
  // (declared aliases/type are edited in the Privacy panel). Applies on next send.
  function addTag(value: string, type: string) {
    const val = value.trim()
    if (!val) return
    setTags((prev) =>
      prev.some((x) => x.value.toLowerCase() === val.toLowerCase())
        ? prev
        : [...prev, { value: val, type, aliases: [] }],
    )
    setSelection('')
    showFlash(`Tagged “${val}” as ${type} — redacted on next send`)
  }

  // --- conversation / redaction flow ---
  // Sending a chat message: redact the draft, show the preview gate. On approve,
  // the guarded reply becomes an assistant message (never auto-written to the doc).
  // `path` is passed when a note was just opened and state hasn't caught up yet.
  function review(typedText = draft, typedLabel = '', path = activePath ?? starting?.path ?? null, typedInstruction = '') {
    if (!path || !typedText.trim()) return
    let text = typedText
    const label = typedLabel
    let instruction = typedInstruction
    // The first message of a new workspace asks the AI for the goal and the note's title too.
    if (starting && path === starting.path && !(messages[path]?.length) && !instruction) {
      instruction = IDEA_START_INSTRUCTION
      text = joinParts({ instruction, content: typedText.trim() })
    }
    setPendingPath(path)
    setPendingLabel(label)
    setPendingInstruction(instruction)
    const engine = getEngine()
    engine.settings = settings
    const p = engine.prepareForSend(text, { userTags: tags })
    // The goal goes out with every request, through the SAME wall: redacted
    // with the current tags, and its warnings join the ones the user approves.
    const g = goal ? engine.prepareForSend(goal.text, { userTags: tags }) : null
    const goalOut = g && !g.blocked ? g.redacted : null
    if (g && g.blocked) showFlash('Your goal couldn’t be redacted, so it won’t be sent this time')
    setPendingGoal(goalOut)
    // The chat shows what you typed; the start instruction travels with it (and is shown in the review).
    setPendingDraft(instruction === IDEA_START_INSTRUCTION ? typedText.trim() : text)

    // A typed message (not a job button, which already carries the note) also
    // takes the open note — if its chip is on — and the recent conversation.
    // Each piece goes through the same wall; a piece that can't be redacted is
    // left out, never sent raw.
    const typed = !instruction && !label
    let noteOut: { name: string; text: string } | null = null
    let n: typeof p | null = null
    const raw = typed && noteAttached && path === activePath ? noteText(stripAttachments(content)) : ''
    if (raw) {
      n = engine.prepareForSend(raw, { userTags: tags })
      if (n.blocked || n.redacted == null) {
        n = null
        showFlash('This note couldn’t be redacted, so it won’t be sent this time')
      } else noteOut = { name: stripMd(baseName(path)), text: n.redacted }
    }
    const hist: Turn[] = []
    const histParts: (typeof p)[] = []
    let droppedTurn = false
    if (typed) {
      for (const t of recentTurns(messages[path] ?? [])) {
        const h = engine.prepareForSend(t.content, { userTags: tags })
        if (h.blocked || h.redacted == null) droppedTurn = true
        else {
          hist.push({ role: t.role, content: h.redacted })
          histParts.push(h)
        }
      }
    }
    if (droppedTurn) showFlash('An earlier message couldn’t be redacted, so it was left out')
    setPendingNote(noteOut)
    setPendingHistory(hist)

    const extra = [...(g && goalOut != null ? [g] : []), ...(n ? [n] : []), ...histParts]
    setPreview(
      extra.length
        ? {
            ...p,
            needsApproval: p.needsApproval || extra.some((x) => x.needsApproval),
            warnings: [...p.warnings, ...extra.flatMap((x) => x.warnings)],
            // The note's hidden values are listed too; earlier messages were reviewed when first sent.
            detections: [...p.detections, ...(n ? n.detections : [])],
            placeholders: [...new Set([...p.placeholders, ...extra.flatMap((x) => x.placeholders)])],
          }
        : p,
    )
    persistMap() // new placeholders may have been interned
  }

  // Job buttons: the selection if there is one, else the whole note.
  function runAction(action: AiAction, source?: string, path = activePath) {
    if (!path || busy) return
    const parts = actionParts(action, stripAttachments(source ?? (selection || content)), goal?.text ?? '') // images never go to the AI
    const text = joinParts(parts)
    const { label } = ACTIONS.find((a) => a.id === action)!
    const scope =
      action === 'checkin' ? '' : !parts.content ? ' · from your goal' : source === undefined && selection ? ' · selection' : source === undefined ? ' · whole note' : ''
    review(text, label + scope, path, parts.instruction) // leaves whatever the user was typing untouched
  }

  // --- goal ---
  // First commitment = the goal's deadline. Stored redacted, like every commitment.
  function saveGoal(next: { text: string; due: string }) {
    const engine = getEngine()
    engine.settings = settings
    const red = engine.prepareForSend(next.text, { userTags: tags })
    persistMap()
    const now = new Date().toISOString()
    let commitmentId = goal?.commitmentId
    const existing = commitments.find((c) => c.id === commitmentId && c.status === 'open')
    if (red.redacted != null && next.due) {
      if (existing) {
        setCommitments((all) => all.map((c) => (c.id === existing.id ? { ...c, text: red.redacted!, due: next.due, updatedAt: now } : c)))
      } else {
        commitmentId = `c${Date.now().toString(36)}g`
        setCommitments((all) => [
          ...all,
          {
            id: commitmentId!,
            project: WORKSPACE_PROJECT,
            note: '',
            text: red.redacted!,
            due: next.due,
            status: 'open',
            createdAt: now,
            updatedAt: now,
          },
        ])
      }
    } else if (existing && !next.due) {
      setCommitments((all) => all.map((c) => (c.id === existing.id ? { ...c, text: red.redacted ?? c.text, due: '', updatedAt: now } : c)))
    }
    const first = !goal
    if (first) setIdeaOpen(false) // the goal's Plan note is the first note — don't ask for an idea too
    setGoal({ text: next.text, due: next.due, commitmentId })
    if (first) void startPlan({ text: next.text, due: next.due })
  }

  // A new goal opens on a plan for it, never on a blank page.
  async function startPlan(g: { text: string; due: string }) {
    let path = 'Plan.md'
    for (let n = 2; paths.includes(path); n++) path = `Plan ${n}.md`
    try {
      await flush()
      await store.create(path, planNote(g))
      await refresh()
      await openNote(path)
      runAction('plan', planNote(g), path) // the AI starts on the goal straight away
    } catch (e) {
      showFlash(`Couldn't create the plan: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  // Idea-first start (req #14): one sentence → a note built around it, with the
  // AI already on it (the review gate opens; nothing is sent without approval).
  async function startFromIdea(idea: string) {
    const text = idea.trim()
    if (!text) return
    setIdeaOpen(false)
    const stem = titleFromIdea(text) || 'Idea' // provisional; the AI's first reply names it
    let path = `${stem}.md`
    for (let n = 2; paths.includes(path); n++) path = `${stem} ${n}.md`
    try {
      await flush()
      const body = `# ${stem}\n\n${text}\n`
      await store.create(path, body)
      await refresh()
      await openNote(path)
      setCenterView('write')
      convoPanel.current?.expand() // the idea continues in the AI pane
      autoTitlePath.current = path
      runAction('plan', text, path) // the idea itself (the heading would only repeat it)
    } catch (e) {
      showFlash(`Couldn't create the note: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  /** canReturn: the start screen offers a Back button to this workspace (not after a failed unlock). */
  async function closeWorkspace(canReturn = false) {
    await flush()
    await sweepAttachments().catch(() => 0) // images removed from notes this session
    onClose(canReturn)
  }

  async function confirmSend() {
    if (!preview || preview.blocked || preview.redacted == null || !pendingPath) return
    const key = pendingPath
    const userText = pendingDraft
    const label = pendingLabel
    setBusy(true)
    // Close the gate immediately; the user message goes into the thread now and
    // the reply (or an error) lands when the model answers.
    setPreview(null)
    if (!label || (starting && key === starting.path)) setDraft('') // a job button never consumed the typed draft
    setPendingDraft('')
    setPendingLabel('')
    const base = Date.now()
    const userMsg: ChatMessage = { id: base, role: 'user', text: userText, ...(label ? { label } : {}) }
    setMessages((m) => ({ ...m, [key]: [...(m[key] ?? []), userMsg] }))
    // Accountability context: this project's open commitments (already redacted).
    // Their placeholders join the allowed set — they are the user's own earlier
    // values — so the reply can name them; anything else stays foreign.
    const project = projectOf(key)
    const open = openFor(commitments, project)
    const allow = new Set([...preview.placeholders, ...open.flatMap((c) => placeholdersIn(c.text))])
    const context =
      workspacePrompt(pendingGoal, goal?.due ?? '') +
      accountabilityPrompt(open, aiConfig.tone) +
      (pendingNote ? notePrompt(pendingNote.name, pendingNote.text) : '')
    const history = pendingHistory
    setPendingGoal(null)
    setPendingNote(null)
    setPendingHistory([])
    try {
      const reply = await adapter.send(preview.redacted, context, history)
      const parsed = parseReply(reply.text, allow, new Set(open.map((c) => c.id)))
      const { check, rehydrated } = getEngine().rehydrateReplyGuarded(parsed.body, allow)
      const { next, summary } = applyUpdate(commitments, parsed, { project, note: key })
      if (summary.added || summary.done || summary.dropped) setCommitments(next)
      const asstMsg: ChatMessage = {
        id: base + 1,
        role: 'assistant',
        text: rehydrated,
        issues: check.issues,
        memo: { ...summary, ignored: parsed.rejected },
      }
      setMessages((m) => ({ ...m, [key]: [...(m[key] ?? []), asstMsg] }))
      if (starting && key === starting.path) await finishStart(key, starting.idea, rehydrated)
      if (autoTitlePath.current === key) {
        autoTitlePath.current = null // one shot, whatever happens
        const t = titleFromReply(rehydrated)
        if (t) await applyAutoTitle(key, t)
      }
    } catch (e) {
      const detail = e instanceof Error ? e.message : String(e)
      const errMsg: ChatMessage = { id: base + 1, role: 'assistant', text: `⚠️ Couldn't reach the model.\n\n${detail}` }
      setMessages((m) => ({ ...m, [key]: [...(m[key] ?? []), errMsg] }))
    } finally {
      setBusy(false)
    }
  }

  // A new workspace's idea: no note yet. The conversation starts in the AI pane
  // (through the review gate, as always); the first reply makes the goal and the note.
  function beginFromIdea(idea: string) {
    const text = idea.trim()
    if (!text) return
    const stem = titleFromIdea(text) || 'Idea'
    let path = `${stem}.md`
    for (let n = 2; paths.includes(path); n++) path = `${stem} ${n}.md`
    setIdeaOpen(false)
    setStarting({ idea: text, path })
    setCenterView('write')
    convoPanel.current?.expand()
    setDraft(text) // stays in the message box if the review is cancelled
    review(text, '', path)
  }

  // The AI answered the first message: its "Goal:" line becomes the workspace
  // goal (your idea if it gave none; you can edit it), its plan becomes the note,
  // named after its heading.
  async function finishStart(provisional: string, idea: string, reply: string) {
    const { goal: aiGoal, rest } = splitGoal(reply)
    setGoal({ text: aiGoal ?? idea, due: '' })
    const { title, body } = noteFromReply(stripMd(baseName(provisional)), rest)
    try {
      const list = await store.list()
      let path = `${title}.md`
      for (let n = 2; list.includes(path); n++) path = `${title} ${n}.md`
      await store.create(path, body)
      if (path !== provisional) {
        // The conversation (and anything it committed to) moves to the note's real name.
        setMessages((m) => moveThreads(m, provisional, path, false))
        setCommitments((c) => moveCommitments(c, provisional, path, false))
      }
      await refresh()
      await openNote(path)
      setCenterView('write')
      setStarting(null)
    } catch (e) {
      showFlash(`Couldn't create the note: ${e instanceof Error ? e.message : String(e)}`)
    }
  }


  // Rename an idea note to the AI's title: file name + its H1 (only if the H1 is
  // still the provisional one, so nothing the user typed is overwritten).
  async function applyAutoTitle(from: string, title: string) {
    const dir = parentOf(from)
    const oldStem = stripMd(baseName(from))
    if (title === oldStem) return
    let to = joinPath(dir, `${title}.md`)
    const list = await store.list()
    if (!list.includes(from)) return // renamed or deleted meanwhile
    for (let n = 2; list.includes(to); n++) to = joinPath(dir, `${title} ${n}.md`)
    try {
      const wasOpen = activeRef.current === from
      if (wasOpen) await flush()
      const body = await store.read(from)
      const firstLine = `# ${oldStem}`
      const next = body.startsWith(firstLine + '\n') ? `# ${title}` + body.slice(firstLine.length) : body
      if (next !== body) await store.write(from, next)
      await store.rename(from, to)
      setMessages((m) => moveThreads(m, from, to, false))
      setCommitments((c) => moveCommitments(c, from, to, false))
      await refresh()
      // Reopen under the new name if it's still the open note (reloads the new H1).
      if (wasOpen && activeRef.current === from) await openNote(to)
    } catch {
      /* keep the provisional title */
    }
  }

  // Deliberate: pull an assistant message into the center document (never auto).
  async function insertIntoNote(text: string) {
    if (!activePath) return
    // Cancel any pending autosave — it holds pre-insert text and would overwrite
    // this write on disk ~500ms later.
    if (saveTimer.current) {
      clearTimeout(saveTimer.current)
      saveTimer.current = null
    }
    const next = `${content.replace(/\s*$/, '')}\n\n${text}\n`
    setContent(next)
    await store.write(activePath, next)
    showFlash('Inserted into note')
  }

  const title = activePath ? activePath.replace(/\.md$/, '').split('/').pop() : null

  // Export: compute the share-safe version with the SAME engine as the AI path,
  // so the dialog can show what will be hidden (or that it failed closed).
  function openExport() {
    if (!activePath) return
    const engine = getEngine()
    engine.settings = settings
    const safe = engine.prepareForSend(stripAttachments(content), { userTags: tags }) // images never go into a shared copy
    persistMap() // labels must stay stable for later exports / sends
    setExportPrep({ safe, hidden: countHidden(safe.redacted ?? '') })
  }

  async function doExport(format: ExportFormat, shareSafe: boolean, sig: Signature) {
    if (!activePath || !exportPrep) return
    const { safe, hidden } = exportPrep
    // Fail closed: a share-safe export must never fall back to the original.
    if (shareSafe && (safe.blocked || safe.redacted == null)) {
      setExportPrep(null)
      showFlash('Export stopped: a share-safe copy couldn’t be made, so nothing was saved')
      return
    }
    const text = shareSafe ? labelPlaceholders(safe.redacted!) : stripAttachments(content)
    const date = today()
    const footer = exportFooter(shareSafe, hidden, date, identityLine(identity, sig))
    setExportPrep(null)
    if (format === 'copy') {
      try {
        await navigator.clipboard.writeText(shareText(text, footer))
        showFlash(shareSafe ? `Copied share-safe text · ${hidden} value${hidden === 1 ? '' : 's'} hidden` : 'Copied the original text')
      } catch {
        showFlash('Couldn’t reach the clipboard — try Markdown instead')
      }
      return
    }
    if (format === 'md') {
      const path = exportPath(activePath, shareSafe, date)
      try {
        await store.write(path, shareText(text, footer))
        await refresh()
        showFlash(`Saved ${path}`)
      } catch (e) {
        showFlash(`Export failed: ${e instanceof Error ? e.message : String(e)}`)
      }
      return
    }
    setPrintJob({ text, footer, title: `${title ?? 'note'}${shareSafe ? ' (share-safe)' : ''}` })
  }

  // PDF: wait until every diagram in the off-screen print copy has rendered,
  // then open the system print dialog ("Save as PDF"). The document title
  // becomes the suggested file name. Cleared on afterprint.
  useEffect(() => {
    if (!printJob) return
    let cancelled = false
    const prevTitle = document.title
    const done = () => {
      document.title = prevTitle
      setPrintJob(null)
    }
    window.addEventListener('afterprint', done, { once: true })
    const started = Date.now()
    const tick = () => {
      if (cancelled) return
      const pending = document.querySelector('#print-root [data-mermaid="pending"]')
      if (pending && Date.now() - started < 6000) {
        window.setTimeout(tick, 120)
        return
      }
      document.title = printJob.title
      window.print()
    }
    const t = window.setTimeout(tick, 150)
    return () => {
      cancelled = true
      clearTimeout(t)
      window.removeEventListener('afterprint', done)
      document.title = prevTitle
    }
  }, [printJob])

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      {/* header */}
      <header className="flex shrink-0 items-center gap-2 border-b border-edge px-3 py-3 whitespace-nowrap lg:gap-4 lg:px-5">
        <button
          onClick={toggleSidebar}
          title={sidebarOpen ? 'Hide notes' : 'Show notes'}
          className={`shrink-0 rounded-md border px-2 py-1 text-xs transition ${
            sidebarOpen ? 'border-edge text-moon hover:text-suit' : 'border-brand-edge bg-brand-dim text-brand'
          }`}
        >
          ☰
        </button>
        <span className="shrink-0 text-lg font-semibold tracking-tight text-suit">Xcape</span>
        <button
          onClick={() => void closeWorkspace(true)}
          title="Switch workspace"
          className="flex min-w-[3.5rem] max-w-[12rem] shrink items-center gap-1 truncate rounded-md border border-edge px-2 py-1 text-xs text-moon transition hover:border-edge-strong hover:text-suit"
        >
          <span className="truncate">{workspace.name}</span>
          <span className="text-faint">⇄</span>
        </button>
        <div className="ml-auto flex shrink-0 items-center gap-1 rounded-lg border border-edge bg-panel p-1">
          {MODES.map((m) => {
            const active = settings.mode === m.id
            return (
              <button
                key={m.id}
                onClick={() => setSettings((s) => ({ ...s, mode: m.id }))}
                title={m.hint}
                className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                  active
                    ? m.id === 'ultra'
                      ? 'bg-raised text-suit ring-1 ring-edge-strong'
                      : 'bg-brand-dim text-brand ring-1 ring-brand-edge'
                    : 'text-faint hover:text-moon'
                }`}
              >
                {m.label}
              </button>
            )
          })}
        </div>

        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${
            'border-brand-edge bg-brand-dim text-brand'
          }`}
          title={adapter.note}
        >
          <span className="h-1.5 w-1.5 rounded-full bg-brand" />
          {adapter.offline ? 'Offline' : 'Online'}
        </span>
        <button
          onClick={() => setShowPrivacy(true)}
          className="shrink-0 rounded-md border border-edge bg-panel px-3 py-1 text-xs font-medium text-moon hover:text-suit"
        >
          Privacy {tags.length > 0 && <span className="text-brand">· {tags.length}</span>}
        </button>
      </header>

      {/* three resizable, collapsible panes */}
      <PanelGroup
        direction="horizontal"
        autoSaveId="xcape-layout"
        className="min-h-0 flex-1 overflow-hidden"
      >
        <Panel
          ref={sidebarPanel}
          collapsible
          collapsedSize={0}
          defaultSize={20}
          minSize={12}
          onCollapse={() => setSidebarOpen(false)}
          onExpand={() => setSidebarOpen(true)}
          className="min-w-0"
        >
          <Sidebar
            paths={paths}
            folders={folders}
            active={activePath}
            onSelect={selectNote}
            onNewFile={(folder) => startDialog({ kind: 'new-file', base: folder })}
            onNewFolder={(folder) => startDialog({ kind: 'new-folder', base: folder })}
            onRename={(path, isFolder) => startDialog({ kind: 'rename', path, isFolder })}
            onDuplicate={duplicateNote}
            onDelete={deleteEntry}
            onCopyPath={copyPath}
            query={query}
            onQuery={(q) => void onSearch(q)}
            hits={searchHits}
          />
        </Panel>

        <PanelResizeHandle className="w-1 cursor-col-resize bg-edge transition-colors hover:bg-brand-edge data-[resize-handle-state=drag]:bg-brand" />

        {/* editor */}
        <Panel minSize={30} className="min-w-0">
          <section className="flex h-full min-h-0 flex-col">
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-edge px-3 py-1.5">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <TodayButton
                  today={today()}
                  missed={dayCounts.missed}
                  dueToday={dayCounts.dueToday}
                  active={centerView === 'today'}
                  onClick={() => setCenterView(centerView === 'today' ? 'write' : 'today')}
                />
                {goal && <GoalInline text={goal.text} due={goal.due} onSave={(text) => saveGoal({ text, due: goal.due })} />}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <div className="flex items-center gap-0.5 rounded-md border border-edge p-0.5 text-xs">
                  {(['write', 'markdown'] as const).map((v) => (
                    <button
                      key={v}
                      onClick={() => {
                        setCenterView(v)
                        setSelection('')
                      }}
                      className={`rounded px-2 py-0.5 transition ${
                        centerView === v ? 'bg-brand-dim text-brand' : 'text-faint hover:text-moon'
                      }`}
                    >
                      {v === 'write' ? 'Write' : 'Markdown'}
                    </button>
                  ))}
                </div>
                <button
                  onClick={openExport}
                  disabled={!activePath}
                  title="Share: copy share-safe text, or save a PDF or Markdown file"
                  aria-label="Share"
                  className="rounded-md border border-edge p-1.5 transition hover:border-brand-edge disabled:opacity-40"
                >
                  <GlowIcon name="share" />
                </button>
                <button
                  onClick={toggleConvo}
                  title={convoOpen ? 'Hide AI conversation' : 'Show AI conversation'}
                  aria-label={convoOpen ? 'Hide AI conversation' : 'Show AI conversation'}
                  aria-pressed={convoOpen}
                  className={`rounded-md border p-1.5 transition ${
                    convoOpen ? 'border-brand-edge bg-brand-dim' : 'border-edge hover:border-brand-edge'
                  }`}
                >
                  <GlowIcon name={convoOpen ? 'paneOpen' : 'paneClosed'} glow={convoOpen} />
                </button>
              </div>
            </div>
            {selection && (
              <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-edge bg-raised px-4 py-1.5 text-xs">
                <span className="text-faint">Tag</span>
                <span className="max-w-[18rem] truncate rounded bg-void px-1.5 py-0.5 font-mono text-moon">{selection}</span>
                <span className="text-faint">as</span>
                {TAG_TYPES.map((t) => (
                  <button
                    key={t}
                    onClick={() => addTag(selection, t)}
                    className="rounded border border-edge px-2 py-0.5 text-moon transition hover:border-brand-edge hover:text-brand"
                  >
                    {t}
                  </button>
                ))}
              </div>
            )}
            <div className="relative min-h-0 flex-1 overflow-hidden bg-panel">
              <FloatingCapture onCapture={() => void openCapture()} />
              {centerView === 'today' ? (
                <CalendarView
                  // Recovery reminder for users; never shown while building (dev builds).
                  onSetPassphrase={import.meta.env.PROD && !accountHasPassphrase() ? () => setShowPrivacy(true) : undefined}
                  today={today()}
                  items={calItems}
                  onReschedule={rescheduleCommitment}
                  onConfirm={confirmCommitment}
                  onMark={markCommitment}
                  onAdd={addCommitment}
                  onOpenNote={(p) => void selectNote(p)}
                  onAsk={(c) => void askAboutCommitment(c)}
                  goalDue={goal?.due ?? ''}
                  onSetDeadline={
                    goal
                      ? (due) => {
                          saveGoal({ text: goal.text, due })
                          showFlash(due ? `Goal deadline: ${formatDue(due)}` : 'Goal deadline removed')
                        }
                      : undefined
                  }
                />
              ) : !activePath ? (
                <div className="flex h-full items-center justify-center p-6 text-center text-sm text-faint">
                  {starting ? 'Your note opens here once the AI has answered.' : 'Type your idea in the AI pane to start a note around it.'}
                </div>
              ) : centerView === 'write' ? (
                <RichEditor value={content} onChange={onEdit} onSelectionChange={setSelection} />
              ) : (
                <NoteEditor value={content} onChange={onEdit} onSelectionChange={setSelection} />
              )}
            </div>
          </section>
        </Panel>

        <PanelResizeHandle className="w-1 cursor-col-resize bg-edge transition-colors hover:bg-brand-edge data-[resize-handle-state=drag]:bg-brand" />

        {/* AI conversation */}
        <Panel
          ref={convoPanel}
          collapsible
          collapsedSize={0}
          defaultSize={34}
          minSize={20}
          onCollapse={() => setConvoOpen(false)}
          onExpand={() => setConvoOpen(true)}
          className="min-w-0"
        >
          <ConversationPane
            messages={messages[activePath ?? starting?.path ?? ''] ?? []}
            draft={draft}
            onDraft={setDraft}
            onSend={() => review()}
            onAction={runAction}
            goal={goal?.text ?? null}
            hasSelection={!!selection}
            onInsert={insertIntoNote}
            busy={busy}
            disabled={!activePath && !starting}
            onNewNote={() => setIdeaOpen(true)}
            readImage={readImageText}
            transcribe={transcribe}
            record={startRecording}
            noteName={activePath ? stripMd(baseName(activePath)) : null}
            noteAttached={noteAttached}
            onToggleNote={() => setNoteAttached((v) => !v)}
            providers={providers}
            activeProvider={activeProvider}
            onProvider={pickProvider}
            online={!adapter.offline}
            checkIn={checkIn}
            onConfirm={confirmCommitment}
            onReschedule={rescheduleCommitment}
            onMark={markCommitment}
            onNotYet={notYet}
          />
        </Panel>
      </PanelGroup>

      {exportPrep && activePath && (
        <ExportDialog
          noteTitle={title ?? 'note'}
          safe={exportPrep.safe}
          hidden={exportPrep.hidden}
          onCancel={() => setExportPrep(null)}
          identity={identity}
          onIdentity={setIdentity}
          onExport={(f, s, sig) => void doExport(f, s, sig)}
        />
      )}
      {printJob &&
        createPortal(
          <div id="print-root">
            <Preview content={printJob.text} light />
            <div className="print-footer">{printJob.footer}</div>
          </div>,
          document.body,
        )}

      {/* Idea first: an empty, brand-new workspace opens here; the idea becomes
          its goal and first note. Later it opens from New idea / + Start a note. */}
      {ideaOpen && masterKey && vaultGate === 'none' && !preview && (
        <IdeaOverlay
          onStart={(idea) => {
            // Brand-new workspace: talk it through with the AI first; the goal and note follow.
            if (!goal) beginFromIdea(idea)
            else void startFromIdea(idea)
          }}
          onBlank={() => {
            setIdeaOpen(false)
            // Brand-new workspace: the goal question comes next (it opens a Plan note).
            if (goal) startDialog({ kind: 'new-file', base: '' })
          }}
          onClose={() => setIdeaOpen(false)}
        />
      )}

      {/* send chokepoint */}
      {preview && (
        <PreviewDialog
          result={preview}
          adapter={adapter}
          busy={busy}
          onCancel={() => {
            setPreview(null)
            setPendingGoal(null)
            setPendingNote(null)
            setPendingHistory([])
          }}
          onConfirm={confirmSend}
          memory={activePath ? openFor(commitments, projectOf(activePath)).map((c) => c.text + (c.due ? ` (due ${c.due})` : '')) : []}
          goal={pendingGoal}
          label={pendingLabel}
          instruction={pendingInstruction}
          note={pendingNote}
          history={pendingHistory}
        />
      )}

      {/* new-file / new-folder / rename dialog */}
      {dialog && (
        <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-black/50 p-4" onClick={() => setDialog(null)}>
          <div className="my-auto w-full max-w-sm rounded-xl border border-edge bg-panel p-4" onClick={(e) => e.stopPropagation()}>
            <h2 className="mb-2 text-sm font-semibold text-suit">
              {dialog.kind === 'new-file'
                ? `New note${dialog.base ? ` in ${dialog.base}` : ''}`
                : dialog.kind === 'new-folder'
                  ? `New folder${dialog.base ? ` in ${dialog.base}` : ''}`
                  : `Rename ${dialog.isFolder ? 'folder' : 'note'}`}
            </h2>
            <input
              autoFocus
              value={dialogValue}
              onChange={(e) => setDialogValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void submitDialog()
                if (e.key === 'Escape') setDialog(null)
              }}
              placeholder={dialog.kind === 'new-folder' ? 'Folder name' : 'Name — e.g. startup/pitch'}
              className="w-full rounded-md border border-edge bg-void px-3 py-2 text-sm text-suit placeholder:text-faint focus:border-brand-edge focus:outline-none"
            />
            {dialog.kind !== 'rename' && (
              <p className="mt-1 text-xs text-faint">
                Use "/" for nested folders.{dialog.kind === 'new-file' ? ' ".md" is added automatically.' : ''}
              </p>
            )}
            <div className="mt-3 flex justify-end gap-2">
              <button onClick={() => setDialog(null)} className="rounded-md px-3 py-1.5 text-xs text-moon hover:text-suit">
                Cancel
              </button>
              <button
                onClick={() => void submitDialog()}
                disabled={!dialogValue.trim()}
                className="rounded-md bg-brand px-3 py-1.5 text-xs font-medium text-void hover:bg-brand/90 disabled:opacity-50"
              >
                {dialog.kind === 'rename' ? 'Rename' : 'Create'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* privacy slide-over */}
      {showPrivacy && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/40" onClick={() => setShowPrivacy(false)}>
          <div
            className="flex h-full w-full max-w-sm flex-col gap-4 overflow-y-auto border-l border-edge bg-panel p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-suit">Privacy &amp; tags</h2>
              <button onClick={() => setShowPrivacy(false)} className="text-faint hover:text-suit">
                ×
              </button>
            </div>
            <AccountPassphrase />
            <ScreenshotSetting />
            <ReminderSetting />
            <AiSettings config={aiConfig} onChange={setAiConfig} />
            <SettingsPanel settings={settings} onChange={setSettings} />
            <TagManager tags={tags} onChange={setTags} pendingValue="" onConsumePending={() => {}} />
          </div>
        </div>
      )}

      {/* vault gate — only on a computer that has never opened this workspace (account passphrase) */}
      {vaultGate !== 'none' && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-void/80 p-4">
          <div className="my-auto w-full max-w-md rounded-xl border border-edge bg-panel p-5">
            <h2 className={`text-base font-semibold ${vaultGate === 'corrupt' || vaultGate === 'error' ? 'text-danger' : 'text-suit'}`}>
              {vaultGate === 'error'
                  ? `Can’t open “${workspace.name}”`
                  : vaultGate === 'corrupt'
                  ? 'This workspace’s keys are damaged'
                  : `Unlock “${workspace.name}”`}
            </h2>
            <p className="mt-1 text-xs text-faint">
              {vaultGate === 'error'
                  ? `Xcape couldn’t read this workspace’s folder. Nothing was changed. Go back and open it again with Open folder. (${gateError})`
                  : vaultGate === 'corrupt'
                  ? 'The vault’s key file (.xcape/keys.json) exists but can’t be read. To protect your encrypted map and conversations, Xcape will not create a new vault over it. Restore keys.json from a backup, then restart. Your notes are unaffected.'
                  : 'This workspace was set up on another computer. Enter your account passphrase (older workspaces: the passphrase you gave this workspace). This computer will open it without asking next time.'}
            </p>
            {vaultGate !== 'corrupt' && vaultGate !== 'error' && (
            <>
            <input
              autoFocus
              type="password"
              value={gatePass}
              onChange={(e) => setGatePass(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !gateBusy) void submitGate()
              }}
              placeholder="Passphrase"
              autoComplete="off"
              className="mt-4 w-full rounded-md border border-edge bg-void px-3 py-2 text-sm text-suit placeholder:text-faint focus:border-brand-edge focus:outline-none"
            />
            {gateError && <p className="mt-2 text-xs text-danger">{gateError}</p>}
            <button
              onClick={() => void submitGate()}
              disabled={!gatePass.trim() || gateBusy}
              className="mt-4 w-full rounded-md bg-brand px-3 py-2 text-sm font-medium text-void hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {gateBusy ? 'Working…' : 'Unlock'}
            </button>
            </>
            )}
            <button onClick={() => void closeWorkspace()} className="mt-3 w-full text-center text-xs text-faint hover:text-suit">
              ← Back to workspaces
            </button>
          </div>
        </div>
      )}

      {captureNotes && (
        <CaptureDialog notes={captureNotes} activePath={activePath} readImage={readImageText} onSave={(d, t, i) => void saveCapture(d, t, i)} onCancel={() => setCaptureNotes(null)} />
      )}

      {/* the first question in every workspace, then editable from the header */}
      {masterKey && vaultGate === 'none' && !goal && !ideaOpen && !starting && (
        <GoalDialog
          workspaceName={workspace.name}
          initial={null}
          onSave={saveGoal}
        />
      )}

      {flash && (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full border border-brand-edge bg-brand-dim px-4 py-1.5 text-xs text-brand shadow-lg">
          {flash}
        </div>
      )}
    </div>
  )
}
