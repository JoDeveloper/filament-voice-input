#!/usr/bin/env node

/**
 * Materialise the pinned TinyASR browser assets used by the local smoke test.
 *
 * The trained model is intentionally kept outside the Composer package. This
 * command downloads only the files named by resources/models.json, verifies the
 * exact byte count and SHA-256 digest, and replaces a file atomically. Existing
 * verified files are reused without a network request. Pass `--language en`
 * (or `TINYASR_LANGUAGES=en,ar`) to prepare only the selected model bundles;
 * the default remains every bundle for CI and release checks.
 */
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join, resolve } from 'node:path'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const arguments_ = process.argv.slice(2)
const requestedLanguages = []
let outputArgument

for (let index = 0; index < arguments_.length; index++) {
    const argument = arguments_[index]
    if (argument === '--language' || argument === '--languages') {
        const value = arguments_[++index]
        if (!value) throw new Error(`${argument} requires a language tag or comma-separated list`)
        requestedLanguages.push(...value.split(','))
        continue
    }
    if (argument.startsWith('--language=') || argument.startsWith('--languages=')) {
        const value = argument.slice(argument.indexOf('=') + 1)
        if (!value) throw new Error(`${argument.slice(0, argument.indexOf('='))} requires a language tag or comma-separated list`)
        requestedLanguages.push(...value.split(','))
        continue
    }
    if (argument.startsWith('--')) throw new Error(`Unknown option: ${argument}`)
    if (outputArgument !== undefined) throw new Error(`Unexpected argument: ${argument}`)
    outputArgument = argument
}

if (process.env.TINYASR_LANGUAGES) requestedLanguages.push(...process.env.TINYASR_LANGUAGES.split(','))

const output = resolve(process.env.TINYASR_ASSET_DIR ?? outputArgument ?? join(root, '.work/tinyasr-assets'))
const wasmFile = 'tinyasr.wasm'
const wasmSha256 = 'feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7'
const wasmBytes = 885977

const registry = JSON.parse(await readFile(join(root, 'resources/models.json'), 'utf8'))

function normaliseLanguage(language) {
    return language.trim().replaceAll('_', '-').toLowerCase()
}

function selectedModels() {
    if (!requestedLanguages.length || requestedLanguages.every((language) => !language.trim()))
        return Object.values(registry.models)

    const selected = new Map()
    for (const language of requestedLanguages) {
        const wanted = normaliseLanguage(language)
        if (!wanted) continue
        const base = wanted.split('-', 1)[0]
        const match = Object.entries(registry.models).find(([, model]) =>
            model.languages.some((supported) => normaliseLanguage(supported) === wanted),
        ) ?? Object.entries(registry.models).find(([, model]) =>
            model.languages.some((supported) => normaliseLanguage(supported).split('-', 1)[0] === base),
        )
        if (!match) throw new Error(`No TinyASR model is registered for language: ${language}`)
        selected.set(match[0], match[1])
    }
    return [...selected.values()]
}

const models = selectedModels()

function digest(data) {
    return createHash('sha256').update(data).digest('hex')
}

async function isVerified(file, expected) {
    try {
        const info = await stat(file)
        if (info.size !== expected.bytes) return false
        const data = await readFile(file)
        return digest(data) === expected.sha256
    } catch (error) {
        if (error?.code === 'ENOENT') return false
        throw error
    }
}

async function copyBundledWasm() {
    const source = join(root, 'dist', wasmFile)
    const expected = { bytes: wasmBytes, sha256: wasmSha256 }
    if (!(await isVerified(source, expected))) {
        throw new Error(
            `Bundled ${wasmFile} is missing or does not match the reviewed TinyASR binary (${wasmSha256}). Run npm run build with the pinned dist asset.`,
        )
    }
    const target = join(output, wasmFile)
    if (await isVerified(target, expected)) {
        console.log(`Verified existing ${target}`)
        return
    }
    const temporary = `${target}.${process.pid}.part`
    await copyFile(source, temporary)
    if (!(await isVerified(temporary, expected))) {
        throw new Error(`Copied ${wasmFile} failed integrity verification`)
    }
    await rename(temporary, target)
    console.log(`Installed ${target} (${expected.bytes} bytes)`)
}

async function downloadAsset(item) {
    const target = join(output, item.file)
    const expected = { bytes: item.bytes, sha256: item.sha256 }
    if (await isVerified(target, expected)) {
        console.log(`Verified existing ${target}`)
        return
    }
    if (typeof fetch !== 'function') throw new Error('Node.js fetch is unavailable. Use Node.js 22 or newer.')
    const expectedUrl = `https://raw.githubusercontent.com/dkaraush/tinyasr/${registry.revision}/models/${item.file}`
    if (item.url !== expectedUrl) throw new Error(`Refusing unpinned TinyASR asset URL: ${item.url}`)
    const response = await fetch(item.url)
    if (!response.ok) throw new Error(`Unable to download ${item.url} (${response.status})`)
    const data = new Uint8Array(await response.arrayBuffer())
    if (data.byteLength !== expected.bytes || digest(data) !== expected.sha256) {
        throw new Error(`Integrity verification failed for ${item.file}`)
    }
    const temporary = `${target}.${process.pid}.part`
    await writeFile(temporary, data)
    await rename(temporary, target)
    console.log(`Downloaded ${target} (${expected.bytes} bytes)`)
}

await mkdir(output, { recursive: true })
await copyBundledWasm()
for (const model of models) {
    await downloadAsset(model.model)
    await downloadAsset(model.vad)
    if (model.lid) await downloadAsset(model.lid)
}
