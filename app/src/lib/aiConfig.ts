// BYOK model config, stored only on this machine (localStorage). The API key
// never leaves except as the Authorization header to OpenRouter, and is never
// logged. Swap for Tauri's secure store when we harden persistence.

import type { Tone } from './accountability.ts'

export type AiConfig = { apiKey: string; model: string; tone: Tone }

const TONES: Tone[] = ['gentle', 'balanced', 'relentless']

// A current, valid OpenRouter slug (verified live). Editable in Settings; use
// `~anthropic/claude-sonnet-latest` if you'd rather auto-track the newest.
export const DEFAULT_MODEL = 'anthropic/claude-sonnet-5.5'

export type ModelChoice = { id: string; name: string; note: string }

// Curated picker list. Every entry was checked against OpenRouter's live
// catalog (2026-12-18) and supports tool calling + structured outputs, which
// Accountability needs. Prices are USD per 1M tokens, input / output — shown
// so the choice is honest; re-check them when refreshing this list.
export const MODEL_CHOICES: ModelChoice[] = [
  { id: 'anthropic/claude-sonnet-5.5', name: 'Claude Sonnet 5.5', note: 'recommended · $2 / $10' },
  { id: 'anthropic/claude-haiku-5.5', name: 'Claude Haiku 5.5', note: 'fast, cheapest Claude · $0.10 / $0.50' },
  { id: 'anthropic/claude-opus-5.5', name: 'Claude Opus 5.5', note: 'strongest · $4 / $20' },
  { id: 'anthropic/claude-sonnet-4.6', name: 'Claude Sonnet 4.6', note: 'previous Sonnet · $3 / $15' },
  { id: 'google/gemini-4-hydrogen', name: 'Gemini 4 Hydrogen', note: 'Google · $1.50 / $7.50' },
  { id: 'deepseek/deepseek-v4.1-flash-1214', name: 'DeepSeek V4.1 Flash', note: 'very cheap · $0.03 / $0.55' },
  { id: 'qwen/qwen4-35b-a3b', name: 'Qwen4 35B', note: 'open model, cheap · $0.06 / $0.36' },
]

/** Short display name for a model id (curated name, or the raw id). */
export function modelName(id: string): string {
  return MODEL_CHOICES.find((m) => m.id === id)?.name ?? id
}

const KEY = 'xcape.ai.v1'

export function loadAiConfig(): AiConfig {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const p = JSON.parse(raw) as Partial<AiConfig>
      return {
        apiKey: p.apiKey ?? '',
        model: p.model || DEFAULT_MODEL,
        tone: p.tone && TONES.includes(p.tone) ? p.tone : 'balanced',
      }
    }
  } catch {
    /* ignore corrupt config */
  }
  return { apiKey: '', model: DEFAULT_MODEL, tone: 'balanced' }
}

export function saveAiConfig(cfg: AiConfig) {
  try {
    localStorage.setItem(KEY, JSON.stringify(cfg))
  } catch {
    /* ignore quota / private-mode errors */
  }
}
