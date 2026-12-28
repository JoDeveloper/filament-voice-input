import models from '../../.work/filament-listing/models.json'

// Large speech models are split for static hosting. Serve the original compressed
// bytes under the package's versioned URI, without forwarding visitor data.
export default {
    async fetch(request, env, ctx) {
        if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405 })
        const url = new URL(request.url)
        const entry = models[url.pathname]
        if (!entry) return new Response('Not found', { status: 404 })
        const headers = {
            'Content-Type': 'application/octet-stream',
            'Content-Length': String(entry.size),
            'Cache-Control': 'public, max-age=31536000, immutable, no-transform',
            'X-Content-Type-Options': 'nosniff',
        }
        if (request.method === 'HEAD') return new Response(null, { headers })
        const parts = await Promise.all(entry.parts.map((path) => env.ASSETS.fetch(new URL(path, url))))
        if (parts.some((part) => !part.ok || !part.body)) return new Response(null, { status: 503 })
        const { readable, writable } = new FixedLengthStream(entry.size)
        ctx.waitUntil(
            (async () => {
                for (const part of parts) await part.body.pipeTo(writable, { preventClose: true })
                await writable.close()
            })(),
        )
        return new Response(readable, { headers })
    },
}
