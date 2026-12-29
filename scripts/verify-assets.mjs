import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const manifest = JSON.parse(await readFile('dist/manifest.json'))
const pinned = JSON.parse(await readFile('resources/models.json'))
assert.equal(manifest.revision, '39021c5372df3d311c9968583c60331e03ab097b')
assert.equal(manifest.revision, pinned.revision)
assert.equal(manifest.assets.wasm.sha256, 'feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7')
async function verify(dir, { file, bytes, sha256 }) {
    const data = await readFile(join(dir, file))
    assert.equal(data.length, bytes, file)
    assert.equal(createHash('sha256').update(data).digest('hex'), sha256, file)
    console.log('Verified', file, bytes)
}
assert.equal(manifest.assets.wasmRelaxed.sha256, '59f9c0d0d0231f232d64e9db55cb5eb927b66f96d487f736dc3d13cebc86191d')
for (const key of ['wasm', 'wasmRelaxed', 'js', 'css', 'worker', 'worklet']) await verify('dist', manifest.assets[key])
for (const entry of Object.values(pinned.models)) {
    for (const item of [entry.model, entry.vad, ...(entry.lid ? [entry.lid] : [])]) {
        assert.equal(
            item.url,
            'https://raw.githubusercontent.com/dkaraush/tinyasr/' + entry.version + '/models/' + item.file,
        )
        delete item.url
        if (process.argv[2]) await verify(process.argv[2], item)
    }
}
assert.deepEqual(manifest.models, pinned.models)
