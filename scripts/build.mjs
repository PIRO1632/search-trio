import { build } from 'esbuild'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const { outputFiles } = await build({
  entryPoints: ['app/main.tsx'],
  bundle: true,
  write: false,
  outdir: 'dist',
  minify: true,
  target: 'es2022',
  charset: 'utf8',
  legalComments: 'inline',
  define: { 'process.env.NODE_ENV': '"production"' },
})
const get = (ext) => outputFiles.find((file) => file.path.endsWith(ext)).text
const js = get('.js').replace(/<\/script/gi, '<\\/script')
const css = get('.css')
const license = (
  await Promise.all(
    ['react', 'react-dom', 'scheduler', 'lucide-react', 'csv-parse'].map((dep) =>
      readFile('node_modules/' + dep + '/LICENSE', 'utf8'),
    ),
  )
).join('\n')
// 1つの HTML だけで開けるように、画像も中に埋め込む
const favicon =
  'data:image/svg+xml;base64,' + (await readFile('app/favicon.svg')).toString('base64')
const html = `<!doctype html><html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Search Trio｜ダッシュボード</title>
<link rel="icon" type="image/svg+xml" href="${favicon}">
<style>${css}</style></head><body><div id="root"></div>
<script>${js}</script><!-- ${license.replaceAll('--', '—')} --></body></html>`
await mkdir('dist', { recursive: true })
await writeFile('dist/index.html', html)
// Standalone entry point for sharing the agent overview without a server.
await writeFile(
  'dist/agents.html',
  html.replace('<body>', `<body><script>if(!location.hash)location.replace('#agents')</script>`),
)
console.log(resolve('dist/index.html'))
console.log(resolve('dist/agents.html'))
