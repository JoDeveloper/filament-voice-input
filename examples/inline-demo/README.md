# Voice-to-form and dictation demo

[English](https://filament-voice-input-demo.jodeveloper8.workers.dev/) · [العربية](https://filament-voice-input-demo.jodeveloper8.workers.dev/ar/) · [Watch the recording](https://filament-voice-input-demo.jodeveloper8.workers.dev/#recording)

### Voice to Form

Choose **Start recording** (ابدأ التسجيل لتعبئة النموذج). Say the product name, price and quantity in order. Try “Rose, twelve, three” or “ورد، عشرين، ثلاثة”. Empty fields preview as you speak. Press **Done** (تم) to apply the recognized values. Existing values and manual edits stay protected. Review the form before saving.

To separate numbers that could sound like one, pause briefly between them or say “Name Rose, price twelve, quantity three”.

### Single field

Choose [Single field](https://filament-voice-input-demo.jodeveloper8.workers.dev/#dictation) and use either microphone. Try “أريد شراء iPhone 15 Pro باللون الأسود”, “طلبت عطر Blue Rose من المتجر اليوم”, or “جرب Zoom ثم Teams من فضلك”. Speak naturally without pausing around English names.

Both modes show Arabic and English together with a brief recognition delay. Words may change as more audio arrives.

The builder renders the Laravel demo's voice-to-form component and two Filament fields with Blade. The Worker serves static files and verified models. TinyASR runs in the browser. Saving shows a snapshot on the page and sends no form data to a server.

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

The checks verify the visible Voice to Form start action and recording states, then feed recorded speech through the actual microphone flow and individual fields configured for Arabic and English together. They also exercise sample review, selective replacement, local saving, reset, Undo and video playback, and check for unexpected requests. Pass a deployed HTTPS origin as the first argument to test a public build. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to use an existing Chromium browser.

## Recording

The video shows v0.3.0 running in the [Filament demo](../demo). Chromium used [Shahjina’s CC0 recording of الميس](../../tests/Fixtures/audio/NOTICE.md) as microphone input for both fields. The same audio was added to the screen capture for playback.
