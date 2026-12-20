// Media redaction, step 1 (req #1): read the text out of an image ON THIS
// COMPUTER. The image itself never leaves — only the text it contains, and
// that text then goes through the same redaction wall + review gate as
// anything typed. Engine: tesseract.js (Apache-2.0) + English model (MIT),
// served from /ocr by the app itself (copied by scripts/ocr-assets.mjs), so
// there is no network fetch, no CDN, no telemetry.

type OcrWorker = { recognize: (img: Blob) => Promise<{ data: { text: string } }> }

let worker: Promise<OcrWorker> | null = null

function getWorker(): Promise<OcrWorker> {
  worker ??= import('tesseract.js').then(({ createWorker, OEM }) =>
    createWorker('eng', OEM.LSTM_ONLY, {
      workerPath: '/ocr/worker.min.js',
      corePath: '/ocr',
      langPath: '/ocr',
      gzip: true,
      workerBlobURL: false, // load the worker from our own origin, not a blob
      cacheMethod: 'none', // the model is already local; don't copy it into IndexedDB
    }) as Promise<OcrWorker>,
  )
  // A failed start shouldn't poison every later attempt.
  worker.catch(() => {
    worker = null
  })
  return worker
}

/** The text in an image (screenshot, photo of a whiteboard…), read locally. */
export async function readImageText(img: Blob): Promise<string> {
  const w = await getWorker()
  const { data } = await w.recognize(img)
  return data.text
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
