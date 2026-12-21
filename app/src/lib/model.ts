// The ONLY door to a model.
//
// Nothing in the app may talk to a model except through a ModelAdapter, and the
// app only ever hands an adapter text that has already been through
// `engine.prepareForSend()` + approval. Swapping in a real provider later
// (OpenRouter, a local MCP, …) means implementing this one interface — the
// redaction chokepoint upstream of it never changes.

export interface ModelReply {
  /** The model's reply, still in the redacted domain (placeholders intact). */
  text: string
}

/** An earlier turn of this note's conversation, already redacted. */
export type Turn = { role: 'user' | 'assistant'; content: string }

export interface ModelAdapter {
  id: string
  label: string
  /** True when the adapter cannot reach the network — nothing leaves the machine. */
  offline: boolean
  /** One-line description of where the redacted text goes. */
  note: string
  /**
   * `context` is extra system instructions (already redacted), e.g. the goal,
   * the open note and the accountability memory. `history` is the recent
   * conversation (already redacted), oldest first.
   */
  send(redacted: string, context?: string, history?: Turn[]): Promise<ModelReply>
}

/**
 * Offline stand-in. It never opens a socket: it just reflects the redacted text
 * back, framed as a model would. Note: the app rehydrates every reply before it
 * is shown, so by the time the echoed body reaches the screen its placeholders
 * read as real values again — the redacted form the model actually saw is the
 * one shown in the approval gate, not here. The copy below is worded for that.
 * It used to drop in a foreign placeholder to show off the reply guard, but
 * that made every first send show a warning. The guard is covered by
 * engine/test/replyguard.test.ts instead.
 */
export class OfflineEchoAdapter implements ModelAdapter {
  id = 'offline-echo'
  label = 'Offline echo (no network)'
  offline = true
  note = 'Reflects the redacted text back locally. Nothing leaves this machine.'

  async send(redacted: string, _context?: string, _history?: Turn[]): Promise<ModelReply> {
    void _context // the echo has no system prompt; context is shown in the gate instead
    void _history
    // tiny delay so the UI's pending state is visible; still fully local
    await new Promise((r) => setTimeout(r, 180))
    const body = redacted.trim() || '(nothing to send)'
    const text =
      `**Offline echo** — no AI was contacted. This is your message exactly as an AI would receive it, ` +
      `with your real values put back for your eyes only:\n\n` +
      `> ${body.replace(/\n/g, '\n> ')}\n\n` +
      `To get real answers, add your OpenRouter key in **Privacy → AI model**.`
    return { text }
  }
}

export const ADAPTERS: ModelAdapter[] = [new OfflineEchoAdapter()]

/**
 * The structuring instruction. The model only ever sees redacted text, so the
 * one rule that matters is: never touch a placeholder. The return-path guard
 * verifies compliance after the fact, but telling the model up front keeps the
 * reply clean.
 */
export const STRUCTURING_PROMPT = `You are Xcape's documentation assistant. The user's text has been redacted before it reached you: every sensitive value appears as an opaque placeholder token of the exact form {{TYPE_n_tag}} — for example {{CLIENT_1_a3f9}} or {{PERSON_2_b7c1}}. These are not examples to replace; they stand for real values you will never see.

HARD RULES — a violation makes your reply unusable:
- Copy every {{...}} placeholder VERBATIM, character for character. Never rewrite, translate, expand, summarise away, renumber, re-case, quote, or invent a placeholder.
- Treat each placeholder as an opaque noun — build sentences and diagram nodes around it, but never alter the token itself.
- Work only from what the user gave you. Do not fabricate facts, names, numbers, or decisions.

Your job: turn the user's input into clean, structured Markdown documentation — a short title, organised sections with headings, and decisions / action steps as lists. Where a process, flow, or structure is implied, add exactly ONE Mermaid diagram in a \`\`\`mermaid code block (a flowchart or sequence diagram). Keep it concise and faithful to the input.`

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions'

/**
 * Sent on EVERY request (OpenRouter provider routing, checked 2026-12-18):
 * - data_collection 'deny' → only providers that don't store or train on data
 *   (OpenRouter's default is 'allow').
 * - zdr true → only Zero Data Retention endpoints.
 * Both can only tighten the user's own account settings, never loosen them.
 * Users should still pick "ZDR only" in their OpenRouter privacy settings to
 * also exclude abuse-safety retention endpoints — the app can't set that.
 */
const PRIVATE_ROUTING = { data_collection: 'deny', zdr: true } as const

/**
 * Real model via OpenRouter (BYOK). Still the same single door: it is handed
 * only text that already cleared prepareForSend() + the approval gate, so only
 * redacted text ever crosses the network. The key stays on this machine and is
 * never logged. No user identity is attached to the request.
 */
/** Longest reply we ask for: a structured plan + one diagram fits well inside this. */
const MAX_REPLY_TOKENS = 4096

export class OpenRouterAdapter implements ModelAdapter {
  id = 'openrouter'
  offline = false
  label: string
  note = 'Redacted text → OpenRouter (your key). Only redacted text leaves; nothing un-redacted does.'
  private apiKey: string
  model: string

  constructor(apiKey: string, model: string) {
    this.apiKey = apiKey
    this.model = model
    this.label = `OpenRouter · ${model}`
  }

  async send(redacted: string, context = '', history: Turn[] = []): Promise<ModelReply> {
    const res = await fetch(OPENROUTER_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
        'X-Title': 'Xcape', // generic app name only — never the user's identity
      },
      body: JSON.stringify({
        model: this.model,
        messages: [
          { role: 'system', content: STRUCTURING_PROMPT + context },
          ...history,
          { role: 'user', content: redacted },
        ],
        provider: PRIVATE_ROUTING,
        // Without a cap OpenRouter reserves credit for the model's full output
        // limit (e.g. 65k tokens) and refuses small balances with a 402.
        max_tokens: MAX_REPLY_TOKENS,
      }),
    })
    if (!res.ok) {
      const detail = await res.text().catch(() => '')
      if (res.status === 402) {
        throw new Error(
          `Not enough OpenRouter credit for ${this.model}. Add credit at openrouter.ai/settings/credits, ` +
            `or pick a cheaper model (Claude Haiku 5.5 costs about 20× less than Sonnet).`,
        )
      }
      if (res.status === 404 && /endpoint|provider/i.test(detail)) {
        throw new Error(
          `No privacy-safe route for ${this.model}: Xcape only uses providers that don't train on or keep your data, ` +
            `and none is available for this model right now. Pick another model.`,
        )
      }
      throw new Error(`OpenRouter ${res.status} ${res.statusText}${detail ? ` — ${detail.slice(0, 300)}` : ''}`)
    }
    const data = (await res.json()) as { choices?: { message?: { content?: unknown } }[] }
    const text = data?.choices?.[0]?.message?.content
    if (typeof text !== 'string' || !text.trim()) {
      throw new Error('OpenRouter returned an empty or unexpected response.')
    }
    return { text }
  }
}
