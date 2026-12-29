import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'

const specs = {
    js: ['resources/js/index.ts', 'voice-input.js'],
    worker: ['resources/js/workers/TinyAsrWorker.ts', 'tinyasr-worker.js'],
    worklet: ['resources/js/audio/worklet.ts', 'capture-worklet.js'],
    css: ['resources/css/voice-input.css', 'voice-input.css'],
}
const assets = {}
async function describe(file) {
    const data = await readFile('dist/' + file)
    return { file, bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') }
}
assets.wasm = await describe('tinyasr.wasm')
if (assets.wasm.sha256 !== 'feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7') {
    throw new Error('WASM differs from the reviewed upstream binary')
}
assets.wasmRelaxed = await describe('tinyasr-relaxed.wasm')
if (assets.wasmRelaxed.sha256 !== '59f9c0d0d0231f232d64e9db55cb5eb927b66f96d487f736dc3d13cebc86191d') {
    throw new Error('Relaxed SIMD binary differs from the pinned source build')
}
for (const [name, [entry, file]] of Object.entries(specs)) {
    await build({
        entryPoints: [entry],
        outfile: 'dist/' + file,
        bundle: true,
        format: 'iife',
        minify: true,
        target: 'es2022',
        charset: 'utf8',
        legalComments: 'inline',
    })
    assets[name] = await describe(file)
}
const registry = JSON.parse(await readFile('resources/models.json', 'utf8'))
for (const model of Object.values(registry.models)) {
    delete model.model.url
    delete model.vad.url
    if (model.lid) delete model.lid.url
}
await writeFile('dist/manifest.json', JSON.stringify({ ...registry, assets }, null, 2) + '\n')
