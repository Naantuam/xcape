import { useEffect, useRef, useState } from 'react'
import { GlowIcon } from '../GlowIcon.tsx'
import type { ReplyIssue } from '@engine'
import { Preview } from './Preview.tsx'
import { ModelPicker } from './ModelPicker.tsx'
import { Helmet, SpaceBackdrop } from '../SpaceArt.tsx'
import type { ProviderOption } from './ModelPicker.tsx'
import { ACTIONS } from '../../lib/purpose.ts'
import { DueLine } from '../DuePicker.tsx'
import { today } from '../../lib/accountability.ts'
import type { AiAction } from '../../lib/purpose.ts'

export type ChatMessage = {
  id: number
  role: 'user' | 'assistant'
  text: string
  /** Job-button sends show this short label instead of the full message (which includes the note). */
  label?: string
  issues?: ReplyIssue[]
  /** What this reply changed in the accountability memory. */
  memo?: { added: number; done: number; dropped: number; ignored: boolean }
}

export type CheckInItem = { id: string; text: string; due: string; time?: string; confirmed?: boolean; overdue: boolean; since: string }

function Memo({ memo }: { memo: NonNullable<ChatMessage['memo']> }) {
  const parts = [
    memo.added && `📌 saved ${memo.added} commitment${memo.added > 1 ? 's' : ''}`,
    memo.done && `✓ ${memo.done} done`,
    memo.dropped && `✕ ${memo.dropped} dropped`,
    memo.ignored && 'some commitment data was ignored (unsafe or malformed)',
  ].filter(Boolean)
  if (!parts.length) return null
  return <div className="mt-1 text-[11px] text-brand">{parts.join(' · ')}</div>
}

function CheckIn({
  items,
  onMark,
  onNotYet,
  onConfirm,
  onReschedule,
}: {
  items: CheckInItem[]
  onMark: (id: string, status: 'done' | 'dropped') => void
  onNotYet: (item: CheckInItem) => void
  onConfirm: (id: string) => void
  onReschedule: (id: string, due: string, time: string) => void
}) {
  const overdue = items.filter((i) => i.overdue).length
  return (
    <div className="rounded-lg border border-brand-edge bg-brand-dim/60 px-3 py-2">
      <div className="text-xs font-semibold text-brand">
        Check-in · {items.length} open commitment{items.length > 1 ? 's' : ''}
        {overdue ? ` · ${overdue} overdue` : ''}
      </div>
      <ul className="mt-1 space-y-2">
        {items.map((c) => (
          <li key={c.id} className="text-sm text-suit">
            <div>
              {c.overdue ? 'You said you would' : 'You committed to'}: <span className="font-medium">{c.text}</span>
              <span className="ml-1 text-xs text-faint">
                <DueLine
                  due={c.due}
                  time={c.time}
                  confirmed={c.confirmed}
                  overdue={c.overdue}
                  today={today()}
                  onConfirm={() => onConfirm(c.id)}
                  onReschedule={(d, t) => onReschedule(c.id, d, t)}
                />{' '}
                · since {c.since}
              </span>
            </div>
            <div className="mt-1 flex gap-1">
              <button onClick={() => onMark(c.id, 'done')} className="rounded border border-brand-edge px-2 py-0.5 text-xs text-brand hover:bg-brand-dim">
                ✓ Done
              </button>
              <button onClick={() => onNotYet(c)} className="rounded border border-edge px-2 py-0.5 text-xs text-moon hover:text-suit">
                Not yet — tell the AI
              </button>
              <button onClick={() => onMark(c.id, 'dropped')} className="rounded border border-edge px-2 py-0.5 text-xs text-faint hover:text-danger">
                ✕ Drop
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Issues({ issues }: { issues: ReplyIssue[] }) {
  if (!issues.length) return null
  const serious = issues.some((i) => i.kind === 'leak' || i.kind === 'exfil')
  return (
    <div
      className={`mt-2 rounded border px-2 py-1 text-xs ${
        serious ? 'border-danger/50 bg-danger-dim text-danger' : 'border-visor-edge bg-visor-dim text-visor'
      }`}
    >
      <div className="font-medium">reply check — {issues.length} issue(s)</div>
      <ul className="mt-0.5 space-y-0.5">
        {issues.map((i, n) => (
          <li key={n}>
            <span className="font-mono">{i.kind}</span> <span className="opacity-80">{i.token}</span> — {i.detail}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function ConversationPane({
  messages,
  draft,
  onDraft,
  onSend,
  onAction,
  goal,
  hasSelection,
  onInsert,
  busy,
  disabled,
  providers,
  activeProvider,
  onProvider,
  online,
  checkIn = [],
  onMark,
  onConfirm,
  onReschedule,
  onNotYet,
  onNewNote,
  onStartIdea,
  readImage,
  transcribe,
  record,
  noteName = null,
  noteAttached = true,
  onToggleNote,
}: {
  messages: ChatMessage[]
  draft: string
  onDraft: (v: string) => void
  onSend: () => void
  /** A job button: builds the message from the note/selection and opens the review gate. */
  onAction: (action: AiAction) => void
  /** This workspace's goal (shown in the empty state). */
  goal: string | null
  hasSelection: boolean
  onInsert: (text: string) => void
  busy: boolean
  disabled: boolean
  providers: ProviderOption[]
  activeProvider: string
  onProvider: (id: string) => void
  online: boolean
  checkIn?: CheckInItem[]
  onMark: (id: string, status: 'done' | 'dropped') => void
  onConfirm: (id: string) => void
  onReschedule: (id: string, due: string, time: string) => void
  onNotYet: (item: CheckInItem) => void
  /** Shown in the empty state when no note is open: starts a new note. */
  onNewNote?: () => void
  /** Idea-first start: shown while no note is open. */
  onStartIdea?: (idea: string) => void
  /** Local OCR (req #1): image → text on this computer. */
  readImage?: (img: Blob) => Promise<string>
  /** Local speech-to-text (req #2): audio → text on this computer. */
  transcribe?: (audio: Blob) => Promise<string>
  record?: () => Promise<{ stop: () => Promise<Blob> }>
  /** The open note's name: shown as a chip — it goes with typed messages as context. */
  noteName?: string | null
  noteAttached?: boolean
  onToggleNote?: () => void
}) {
  const endRef = useRef<HTMLDivElement>(null)
  const [idea, setIdea] = useState('')
  const [reading, setReading] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const audioRef = useRef<HTMLInputElement>(null)
  const [recorder, setRecorder] = useState<{ stop: () => Promise<Blob> } | null>(null)

  async function addAudio(audio: Blob) {
    if (!transcribe) return
    setReading('Turning speech into text on this computer…')
    try {
      const text = (await transcribe(audio)).trim()
      if (!text) {
        setReading('No speech found in that recording.')
        return
      }
      onDraft(`${draft.trim() ? draft.trim() + '\n\n' : ''}${text}`)
      setReading('')
    } catch (e) {
      setReading(`Couldn't transcribe it: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  // Mic: record from the microphone; with no microphone, pick an audio file
  // (e.g. a voice memo from your phone) instead.
  async function toggleVoice() {
    if (recorder) {
      setRecorder(null)
      void addAudio(await recorder.stop())
      return
    }
    try {
      if (!record || !navigator.mediaDevices?.getUserMedia) throw new Error('no microphone')
      setRecorder(await record())
      setReading('● Recording — click the mic again to stop')
    } catch {
      setReading('No microphone available — pick a recording instead.')
      audioRef.current?.click()
    }
  }

  // An image becomes TEXT here, locally; only that text can be sent, and only
  // through the review gate. The image itself never leaves this computer.
  async function addImage(img: Blob) {
    if (!readImage) return
    setReading('Reading the image on this computer…')
    try {
      const text = (await readImage(img)).trim()
      if (!text) {
        setReading('No text found in that image.')
        return
      }
      onDraft(`${draft.trim() ? draft.trim() + '\n\n' : ''}Text from an image:\n${text}`)
      setReading('')
    } catch (e) {
      setReading(`Couldn't read the image: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  // The composer floats over the bottom of the thread; pad the thread by its
  // height so the last message can scroll clear of it.
  const composerRef = useRef<HTMLDivElement>(null)
  const [composerH, setComposerH] = useState(160)
  useEffect(() => {
    const el = composerRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setComposerH(el.offsetHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, busy])

  return (
    <section className="relative h-full min-h-0 overflow-hidden bg-void">
      {/* One continuous space background behind the thread AND the composer. */}
      <SpaceBackdrop />
      <div className="xc-noscroll absolute inset-0 space-y-3 overflow-y-auto px-4 pt-4" style={{ paddingBottom: composerH + 8 }}>
        {!disabled && checkIn.length > 0 && <CheckIn items={checkIn} onMark={onMark} onNotYet={onNotYet} onConfirm={onConfirm} onReschedule={onReschedule} />}
        {disabled || messages.length === 0 ? (
          <div className="relative flex min-h-full flex-col items-center px-6 text-center">
            {/* my-auto centres when there's room; when there isn't, the top stays reachable (justify-center would cut it off). */}
            <div className="my-auto flex w-full flex-col items-center py-2">
              {/* Logo slot: the helmet stands in until there's a real logo. Hidden on short screens. */}
              <div className="xc-float relative mb-3 [@media(max-height:640px)]:hidden">
                <Helmet size={76} className="drop-shadow-[0_6px_24px_rgba(91,140,240,0.25)]" />
              </div>
              <div className="relative text-3xl font-semibold tracking-tight text-suit">Xcape</div>
              {goal && (
                <p className="relative mt-3 max-w-xs text-sm text-moon">
                  Working towards: <span className="text-suit">{goal}</span>
                </p>
              )}
              {disabled && onStartIdea && (
                <div className="relative mt-4 w-full max-w-sm text-left">
                  <label className="block text-center text-sm text-suit">What’s the idea?</label>
                  <textarea
                    value={idea}
                    onChange={(e) => setIdea(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && idea.trim()) {
                        e.preventDefault()
                        onStartIdea(idea)
                        setIdea('')
                      }
                    }}
                    rows={2}
                    placeholder="e.g. A booking page so clients can pick a meeting slot"
                    className="mt-2 w-full resize-none rounded-lg border border-edge bg-panel px-3 py-2 text-sm text-suit placeholder:text-faint focus:border-brand-edge focus:outline-none"
                  />
                  <div className="mt-2 flex items-center justify-between">
                    {onNewNote ? (
                      <button onClick={onNewNote} className="text-xs text-faint hover:text-suit">
                        or start a blank note
                      </button>
                    ) : (
                      <span />
                    )}
                    <button
                      onClick={() => {
                        onStartIdea(idea)
                        setIdea('')
                      }}
                      disabled={!idea.trim()}
                      className="rounded-md bg-brand px-4 py-1.5 text-sm font-medium text-void transition hover:bg-brand/90 disabled:opacity-40"
                    >
                      Start
                    </button>
                  </div>
                  <p className="mt-2 text-center text-[11px] text-faint">Makes a note around it and asks the AI to plan it. You review before anything is sent.</p>
                </div>
              )}
              {!disabled && !online && providers.every((p) => p.id === 'echo' || p.disabled) && (
                <p className="relative mt-2 max-w-xs text-xs text-faint">
                  You're on the <span className="text-moon">offline echo</span>. To use a real model, add your OpenRouter key in{' '}
                  <span className="text-moon">Privacy → AI model</span>.
                </p>
              )}
            </div>
          </div>
        ) : null}

        {messages.map((m) =>
          m.role === 'user' ? (
            <div key={m.id} className="ml-6 whitespace-pre-wrap rounded-lg border border-edge bg-raised px-3 py-2 text-sm text-suit">
              {m.label ? <span title={m.text}>{m.label}</span> : m.text}
            </div>
          ) : (
            <div key={m.id} className="mr-6">
              {/* Rendered like the note (headings, lists, diagrams) — same safe renderer: no raw HTML, no auto-loaded remote images. */}
              <div className="md-chat rounded-lg border border-edge bg-panel px-3 py-2">
                <Preview content={m.text} />
              </div>
              {m.issues && <Issues issues={m.issues} />}
              {m.memo && <Memo memo={m.memo} />}
              <button
                onClick={() => onInsert(m.text)}
                className="mt-1 rounded border border-edge px-2 py-0.5 text-xs text-faint transition hover:border-brand-edge hover:text-brand"
              >
                ↧ Insert into note
              </button>
            </div>
          ),
        )}
        {busy && <div className="mr-6 text-xs text-faint">…thinking</div>}
        <div ref={endRef} />
      </div>

      {/* Floats over the thread — no divider, same background. */}
      <div ref={composerRef} className="absolute inset-x-0 bottom-0 p-3">
        {/* What the AI is for, in one look. Free typing stays below. */}
        <div className="mb-2 flex flex-wrap gap-1.5">
          {ACTIONS.map((a) => (
            <button
              key={a.id}
              onClick={() => onAction(a.id)}
              disabled={disabled || busy}
              title={a.hint}
              className="rounded-full border border-edge bg-panel px-2.5 py-1 text-xs text-white transition hover:border-brand-edge hover:text-brand disabled:cursor-not-allowed"
            >
              {a.label}
              {hasSelection && a.id !== 'checkin' && <span className="ml-1 text-white">· selection</span>}
            </button>
          ))}
        </div>
        <div className="rounded-xl border border-edge bg-panel px-3 py-2">
          {noteName && onToggleNote && (
            <div className="mb-1.5 flex">
              <button
                onClick={onToggleNote}
                title={noteAttached ? 'This note goes with your message (redacted, shown in the review). Click to leave it out.' : 'Click to include this note with your message'}
                className={`flex max-w-full items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] transition ${
                  noteAttached ? 'border-brand-edge bg-brand-dim text-white' : 'border-edge text-faint line-through'
                }`}
              >
                <span aria-hidden>📄</span>
                <span className="truncate">{noteName}</span>
                <span aria-hidden className="ml-0.5 opacity-70">{noteAttached ? '✕' : '+'}</span>
              </button>
            </div>
          )}
          <div className="flex items-end gap-2">
          <button
            onClick={() => fileRef.current?.click()}
            disabled={!readImage || disabled || busy}
            title="Add a screenshot, photo or voice memo — read on this computer; the file never leaves"
            aria-label="Attach a screenshot, photo or voice memo"
            className="mb-1 shrink-0 rounded-md p-1 transition hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <GlowIcon name="paperclip" size={18} />
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*,audio/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void (f.type.startsWith('audio/') ? addAudio(f) : addImage(f))
            }}
          />
          <input
            ref={audioRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void addAudio(f)
            }}
          />
          <textarea
            onPaste={(e) => {
              const img = [...e.clipboardData.items].find((i) => i.type.startsWith('image/'))?.getAsFile()
              if (img && readImage) {
                e.preventDefault()
                void addImage(img)
              }
            }}
            value={draft}
            onChange={(e) => onDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                if (!busy && !disabled && draft.trim()) onSend()
              }
            }}
            disabled={disabled || busy}
            rows={2}
            placeholder={disabled ? 'Open a note first' : 'Ask about this goal…'}
            className="max-h-40 min-h-[2.5rem] flex-1 resize-none bg-transparent text-sm text-suit placeholder:text-faint focus:outline-none disabled:opacity-60"
          />
          <button
            onClick={() => void toggleVoice()}
            disabled={!transcribe || disabled || busy}
            title={recorder ? 'Stop and turn it into text' : 'Speak — turned into text on this computer; the audio never leaves'}
            aria-label={recorder ? 'Stop recording' : 'Speak'}
            className={`mb-1 shrink-0 rounded-md p-1 transition hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-50 ${recorder ? 'animate-pulse' : ''}`}
          >
            <GlowIcon name={recorder ? 'stop' : 'mic'} size={18} tone={recorder ? 'danger' : 'brand'} />
          </button>
          <button
            onClick={onSend}
            disabled={disabled || busy || !draft.trim()}
            className="shrink-0 rounded-lg bg-brand px-3 py-1.5 text-xs font-medium text-void hover:bg-brand/90 disabled:opacity-40"
          >
            Send
          </button>
          </div>
        </div>
        {reading && <p className="mt-1 text-xs text-moon">{reading}</p>}
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <ModelPicker options={providers} value={activeProvider} onChange={onProvider} online={online} />
          <span className="truncate text-[11px] text-faint">You review it before it's sent</span>
        </div>
      </div>
    </section>
  )
}
