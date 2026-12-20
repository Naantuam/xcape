// Voice capture (req #2) with media redaction (req #1): speech becomes TEXT on
// this computer, then that text goes through the redaction wall + review gate
// like anything typed. The audio never leaves. Engine: transformers.js +
// Whisper tiny English (both Apache-2.0), served from /voice by the app
// itself (scripts/voice-assets.mjs) — remote model loading is switched off.

type Asr = (audio: Float32Array) => Promise<{ text: string } | { text: string }[]>

let asr: Promise<Asr> | null = null

function getAsr(): Promise<Asr> {
  asr ??= import('@huggingface/transformers').then(async ({ pipeline, env }) => {
    env.allowRemoteModels = false // never reach the model hub
    env.allowLocalModels = true
    env.localModelPath = '/voice/models/'
    env.useBrowserCache = false
    const wasm = env.backends.onnx.wasm!
    // A same-origin folder, imported directly. (Passing file URLs instead makes
    // onnxruntime load itself from a blob: URL, which the app's CSP blocks.)
    wasm.wasmPaths = '/voice/ort/' // never a CDN
    wasm.numThreads = 1 // no cross-origin isolation in the webview
    return (await pipeline('automatic-speech-recognition', 'onnx-community/whisper-tiny.en', {
      dtype: 'q8',
      device: 'wasm',
    })) as unknown as Asr
  })
  asr.catch(() => {
    asr = null // let a later attempt retry
  })
  return asr
}

/** Decode any audio the webview can play (wav, mp3, m4a, ogg, webm) to 16 kHz mono. */
async function toMono16k(audio: Blob): Promise<Float32Array> {
  const bytes = await audio.arrayBuffer()
  const ctx = new OfflineAudioContext(1, 1, 16000)
  const decoded = await ctx.decodeAudioData(bytes)
  const frames = Math.ceil(decoded.duration * 16000)
  const offline = new OfflineAudioContext(1, frames, 16000)
  const src = offline.createBufferSource()
  src.buffer = decoded
  src.connect(offline.destination)
  src.start()
  return (await offline.startRendering()).getChannelData(0)
}

/** Speech in a recording or audio file → text, all on this computer. */
export async function transcribe(audio: Blob): Promise<string> {
  const [run, samples] = await Promise.all([getAsr(), toMono16k(audio)])
  // Whisper reads 30 s windows; split longer audio so nothing is dropped.
  const WINDOW = 16000 * 30
  const parts: string[] = []
  for (let i = 0; i < samples.length; i += WINDOW) {
    const out = await run(samples.subarray(i, i + WINDOW))
    parts.push((Array.isArray(out) ? out.map((o) => o.text).join(' ') : out.text).trim())
  }
  return parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim()
}

/** Record from the microphone until stop() is called. */
export async function startRecording(): Promise<{ stop: () => Promise<Blob> }> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const rec = new MediaRecorder(stream)
  const chunks: Blob[] = []
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
  rec.start()
  return {
    stop: () =>
      new Promise<Blob>((resolve) => {
        rec.onstop = () => {
          stream.getTracks().forEach((t) => t.stop())
          resolve(new Blob(chunks, { type: rec.mimeType }))
        }
        rec.stop()
      }),
  }
}
