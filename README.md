# Xcape

**A privacy-first desktop app for planning and documentation, with an AI that holds you to what you said you'd do.**

You write plans, notes and diagrams in plain Markdown files on your own computer. When you ask the AI for help, Xcape first hides the sensitive parts: names, emails, IP addresses, client names and anything you tag yourself. The model only ever sees placeholders. When the reply comes back, Xcape puts your real values back in on your machine.

> **Status:** early and in active development. Expect rough edges.

## What it does

- **Notes on your disk.** Your notes are plain `.md` files in a local vault, and Mermaid diagrams render inline.
- **Redaction before anything leaves.** A deterministic engine (rules, not an AI) swaps sensitive values for placeholders like `{{EMAIL_1_a3f9}}`. You see exactly what will be sent and approve it first. Nothing is sent without that review.
- **An AI that holds you to your word.** The AI records commitments you make ("I'll send the deck by Friday"), raises them in later check-ins, and pushes back instead of flattering you. You choose the tone: gentle, balanced or relentless.
- **Encrypted at rest.** The real values behind the placeholders, your AI conversations and your commitments are encrypted on disk. A device key unlocks them on this computer, and your passphrase lets you recover them on a new one.
- **Share-safe export.** Export a note as PDF or Markdown, either as-is or with the sensitive values replaced by labels like «CLIENT 1».
- **Bring your own model.** Xcape connects through [OpenRouter](https://openrouter.ai) with your own API key, and you can pick from several models. Requests ask OpenRouter for providers that keep no data and don't train on it. With no key, an offline echo lets you try the whole flow without sending anything.

## Run it

### Prerequisites

- **An OpenRouter API key** for the AI features. For now, Xcape connects to models only through [OpenRouter](https://openrouter.ai), and each person uses their own key. You enter it inside the app (see [Using a real AI model](#using-a-real-ai-model)); there's no `.env` file. Without a key, the app runs on an offline echo, so you can still try the whole flow.
- **Node.js** 22 or newer, and npm
- **Rust** (stable), via [rustup](https://rustup.rs). This is only needed for the desktop app.
- **Linux desktop libraries** (Debian, Ubuntu or Kali):
  ```bash
  sudo apt update
  sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file \
    libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev \
    libpipewire-0.3-dev libgbm-dev   # screenshots in Capture
  ```
  On macOS or Windows, see the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

### Setup

```bash
git clone https://github.com/Naantuam/xcape.git
cd xcape
(cd engine && npm install)
(cd app && npm install)
```

### Desktop app (the real thing)

```bash
cd app
npm run tauri:dev     # the first run compiles Rust dependencies, which takes a few minutes
```

To build an installable binary, run `npm run tauri:build`. The output lands in `app/src-tauri/target/release/`.

### Browser only (quick UI work)

```bash
cd app
npm run dev           # http://localhost:5173
```

In the browser, notes are stored in the browser's local storage rather than as files on disk.

### Tests and checks

```bash
(cd engine && npm test)       # redaction engine
(cd app && npm test)          # accountability + export
(cd app && npm run lint)
(cd app && npm run build)     # type check + production bundle
```

### Using a real AI model

1. Create a key at [openrouter.ai](https://openrouter.ai) → **Keys**, and add a few dollars of credit. Each message is billed to that key's account.
2. Start Xcape, open **Privacy → AI model**, paste the key and pick a model. Claude Sonnet 5.5 is the default. Claude Haiku 5.5 is the cheapest good option for testing.
3. Recommended: in your OpenRouter account settings, turn on zero-data-retention (ZDR) routing only.
4. Send a message from the AI pane. You'll see exactly what's being sent and approve it first.

Your key is kept on your computer, is sent only to OpenRouter, and never goes into the repo. Don't commit keys or share them in issues.

## Project layout

```
engine/            Redaction engine (TypeScript, Web Crypto). No UI, fully tested.
  src/             detect → tokenize → encrypt map → scoped rehydrate → reply guard
  test/
app/               Desktop app (React + Vite, wrapped by Tauri v2)
  src/
    App.tsx        Main window: notes, editor/preview, AI pane
    lib/           model adapter, accountability, vault keys, export, storage
    components/    dialogs, settings, notes UI
  src-tauri/       Native shell (Rust). File access is limited to the app's vault folder.
  test/
```

The app imports the engine straight from `engine/src` (the `@engine` alias), so there's no separate build step between them.

## Privacy rules the code follows

- Only redacted text ever goes to a model. That includes the memory (commitments) Xcape sends along.
- Redaction is deterministic pattern matching, never an AI guess. Aliases are declared by you, not inferred.
- Replies can only bring back values that were in that request. Unknown or guessed placeholders stay as they are, and secrets are never put back into links.
- No identity is attached to requests or exports.
