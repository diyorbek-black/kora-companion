import { build } from 'esbuild'
import { mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = join(root, 'dist')
await mkdir(outDir, { recursive: true })

await build({
  entryPoints: [join(root, 'src', 'main.jsx')],
  outfile: join(outDir, 'renderer.js'),
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['chrome130'],
  jsx: 'automatic',
  minify: true,
  sourcemap: false,
  logLevel: 'info',
})

console.log('Renderer bundle tayyor: dist/renderer.js')
