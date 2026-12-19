// Notes a brand-new vault starts with (Welcome tour + a sample plan).
// Kept separate from store.ts so tests can import it without a browser.

export type Vault = Record<string, string>

export const SEED: Vault = {
  'Welcome.md': `# Welcome to Xcape

Plan with an AI that holds you accountable — without handing it your secrets.

## The 60-second tour

1. **Left** — your notes and folders. Each top-level folder is a *project*.
2. **Centre** — this document. Type straight into the page; use the toolbar or shortcuts (Ctrl+B for bold) to format. Pasted Markdown formats itself. **Markdown** at the top shows the plain file on your disk.
3. **Right** — the AI conversation for this note. Show or hide it with **AI**.

## Try it

Copy this into the AI pane and press Enter (everything in it is made up):

> Plan the launch of our payroll app for Northwind Bank. Their CTO is jane.doe@example.com and the staging server is 10.20.30.40. I'll send the pricing deck by Friday.

- Before anything leaves, you see **exactly what the AI receives** — the email and server replaced by placeholders. Approve it.
- The reply shows your real values again, **on your screen only**. Click **↧ Insert into note** to keep it.
- "I'll send the pricing deck by Friday" is saved as a **commitment**. Come back after Friday and Xcape asks whether you did it.

## Hide names too

Select any text — say *Northwind Bank* — and tag it. From then on it's replaced before every send. Manage tags in **Privacy**.

## Use a real model

Without a key, the AI pane runs an **offline echo** — nothing leaves your machine. Add your OpenRouter key in **Privacy → AI model**, then pick a model in the AI pane. Xcape asks providers not to train on or keep your data.

## Share it

**⇩ Export** → PDF or Markdown. *Share-safe* swaps sensitive values for labels like «EMAIL 1». *Original* keeps the real values, for you.
`,
  'startup/plan.md': `# MVP Plan

## Goal
Ship the redact → structure → rehydrate pipe.

## Flow

\`\`\`mermaid
flowchart LR
  A[Messy idea] --> B[Redact]
  B --> C[AI structures]
  C --> D[Rehydrate]
  D --> E[Clean plan]
\`\`\`

## Open items
- [x] Redact before anything reaches the AI
- [x] Commitments the AI holds you to
- [ ] Talk to 10 users
`,
}
