// Copies the local OCR engine (tesseract.js worker + WASM core + English
// model) from node_modules into public/ocr, so images are read ON THIS
// COMPUTER with files served by the app itself — never from a CDN, and the
// image never leaves. Runs before `dev` and `build` (see package.json).
import { cpSync, mkdirSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const out = 'public/ocr'
mkdirSync(out, { recursive: true })
cpSync('node_modules/tesseract.js/dist/worker.min.js', join(out, 'worker.min.js'))
const core = 'node_modules/tesseract.js-core'
for (const f of readdirSync(core)) if (/^tesseract-core(-simd|-relaxedsimd)?-lstm\.wasm\.js$/.test(f)) cpSync(join(core, f), join(out, f))
const model = 'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'
if (!existsSync(model)) throw new Error(`OCR model missing: ${model} — run npm install`)
cpSync(model, join(out, 'eng.traineddata.gz'))
console.log('OCR assets ready in public/ocr')
