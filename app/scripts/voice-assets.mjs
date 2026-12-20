// Local speech-to-text assets (req #2): the ONNX runtime from node_modules and
// the Whisper tiny English model (Apache-2.0), fetched ONCE at setup time into
// public/voice. At run time the app loads them from itself — no model hub, no
// CDN, and the audio never leaves the computer.
import { cpSync, mkdirSync, existsSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'

// transformers.js v4 loads the asyncify build of the WASM runtime. (Vite's own
// copy of it is dropped from the build — see vite.config.ts.)
const ort = 'node_modules/onnxruntime-web/dist'
mkdirSync('public/voice/ort', { recursive: true })
for (const f of ['ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.wasm'])
  cpSync(join(ort, f), join('public/voice/ort', f))

const MODEL = 'onnx-community/whisper-tiny.en'
const files = [
  'config.json',
  'generation_config.json',
  'preprocessor_config.json',
  'tokenizer.json',
  'tokenizer_config.json',
  'onnx/encoder_model_quantized.onnx',
  'onnx/decoder_model_merged_quantized.onnx',
]
for (const f of files) {
  const dest = join('public/voice/models', MODEL, f)
  if (existsSync(dest)) continue
  mkdirSync(dirname(dest), { recursive: true })
  const res = await fetch(`https://huggingface.co/${MODEL}/resolve/main/${f}`)
  if (!res.ok) throw new Error(`voice model download failed: ${f} (${res.status})`)
  writeFileSync(dest, Buffer.from(await res.arrayBuffer()))
  console.log('downloaded', f)
}
console.log('Voice assets ready in public/voice')
