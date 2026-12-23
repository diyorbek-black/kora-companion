import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = join(root, 'assets', 'models')
const base =
  'https://raw.githubusercontent.com/justadudewhohacks/face-api.js/master/weights/'

// face-api.js ning standart vaznlari (MIT). Faqat yengil tiny detector va ifoda modeli.
const MODELS = ['tiny_face_detector', 'face_expression']

await mkdir(outDir, { recursive: true })

for (const name of MODELS) {
  const manifestFile = name + '_model-weights_manifest.json'
  const manifestPath = join(outDir, manifestFile)
  let manifestText
  if (existsSync(manifestPath)) {
    manifestText = await readFile(manifestPath, 'utf8')
  } else {
    const res = await fetch(base + manifestFile)
    if (!res.ok) throw new Error(`Manifest yuklanmadi: ${manifestFile} (${res.status})`)
    manifestText = await res.text()
    await writeFile(manifestPath, manifestText)
    console.log('yuklandi', manifestFile)
  }
  const manifest = JSON.parse(manifestText)
  for (const group of manifest) {
    const paths = group.paths ?? []
    for (let i = 0; i < paths.length; i++) {
      const shard = paths[i]
      const shardPath = join(outDir, shard)
      if (existsSync(shardPath)) continue
      const res = await fetch(base + shard)
      if (!res.ok) throw new Error(`Shard yuklanmadi: ${shard} (${res.status})`)
      const buf = Buffer.from(await res.arrayBuffer())
      if (group.checksums && group.checksums[i]) {
        const actual = createHash('sha256').update(buf).digest('hex')
        if (actual !== group.checksums[i]) throw new Error(`Checksum mos emas: ${shard}`)
      }
      await writeFile(shardPath, buf)
      console.log('yuklandi', shard, buf.length, 'bayt')
    }
  }
}
// Qo‘l harakatini kameradan kuzatish uchun yengil MediaPipe modeli (~7 MB).
const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'
const handModelPath = join(outDir, 'hand_landmarker.task')
if (!existsSync(handModelPath)) {
  const res = await fetch(HAND_MODEL_URL)
  if (!res.ok) throw new Error(`Qo‘l modeli yuklanmadi: ${res.status}`)
  const buf = Buffer.from(await res.arrayBuffer())
  await writeFile(handModelPath, buf)
  console.log('yuklandi hand_landmarker.task', buf.length, 'bayt')
}

console.log('Modellar tayyor:', outDir)
