# Inline voice demo

[English](https://filament-voice-input-demo.jodeveloper8.workers.dev/) · [العربية](https://filament-voice-input-demo.jodeveloper8.workers.dev/ar/) · [Watch the recording](https://filament-voice-input-demo.jodeveloper8.workers.dev/#recording)

The builder renders two Filament fields with Blade and copies the package runtime and verified models. The browser runs TinyASR locally. The page has no form submission endpoint. Only the static output and the model-serving Worker are deployed. The Laravel demo stays local.

## Run locally

From the repository root, install the dependencies and start the preview.

```sh
composer install
composer install --working-dir=examples/demo
npm ci
node scripts/prepare-models.mjs .work/tinyasr-assets --languages ar,en
php examples/inline-demo/build.php
npx wrangler@4 dev --config examples/inline-demo/wrangler.jsonc --port 8191
```

Open [the local demo](http://127.0.0.1:8191/) or run the browser checks from a second terminal.

```sh
npx playwright install chromium
node examples/inline-demo/verify.mjs
```

The checks feed recorded English and Arabic speech into Chromium, verify both fields and Undo, play the video and check for unexpected network requests. Pass a deployed HTTPS origin as the first argument to test a public build.

## Recording

The video shows v0.3.0 running in the [Filament demo](../demo). Chromium used [Shahjina’s CC0 recording of الميس](../../tests/Fixtures/audio/NOTICE.md) as microphone input for both fields. The same audio was added to the screen capture for playback.
