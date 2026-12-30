# Privacy

`filament-voice-input` is designed for local speech recognition. After the
engine assets and model have been downloaded, microphone samples are converted
in the browser to mono 16 kHz Float32 PCM and passed to a Web Worker running
the pinned TinyASR WebAssembly binary. This package does not upload microphone
audio, call a speech API, register analytics, or use a cloud fallback.

## What leaves the browser

The package keeps audio and provisional transcripts in browser memory. Voice
to Form also previews recognized values in eligible empty controls while the
recording is active. Page scripts with access to the form can read these
temporary control values, just as they can read values entered by hand. Live
preview writes only the local element value and dispatches no input or change
event to Livewire. The preview is removed when cancelled or discarded,
preserving intervening manual edits. When a fresh online recording ends,
Voice to Form automatically dispatches input and change events for valid
values in matching empty fields. Livewire bindings such as `wire:model.live`
can send those values to the host application immediately, before you save.
Replacements and typed instructions use **Apply selected**. For
identifier checks the worker holds at most twelve seconds of recent 16 kHz
mono PCM (750 KiB) in a rolling buffer.

In bilingual mode, the browser also keeps the current recording's PCM in
memory for the final pass, up to the configured recording duration. This
buffer is cleared when recognition finishes, the user cancels, or the session
is disposed. It is never cached or sent to a server. The UI shows a differing
first reading only during review. No contact list, field contents or previous
recording is added to decoder context. A recognized single-field transcript
can reach Laravel once inserted into a bound field.
Ordinary single-field text is inserted when recording ends by default. Set
`->voiceReviewBeforeInsert()` to require a
deliberate insert action. Using the copy button also places the text on the
system clipboard, which may sync according to device policy. The resulting
field update follows the host application's ordinary Livewire behavior. This
package does not submit a form, invoke a business action, or persist a
transcript on the user's behalf.

The model, WASM, worker, and AudioWorklet files can be fetched from the
application's same-origin asset path and stored in versioned Cache Storage.
The browser may evict that cache. The package never stores raw recordings or
transcripts in `localStorage`, IndexedDB, or Cache Storage. It does not register
a Service Worker.

## User consent and microphone lifecycle

The microphone is requested after an explicit click on a voice control or a
diagnostics action. The browser's permission prompt remains authoritative. A
recording stops all microphone tracks, disconnects audio nodes, closes its
`AudioContext`, and cancels stale sessions when navigation, tab hiding, field
removal, or cancellation interrupts the operation. An application should still
test its own browser and device policy. `getUserMedia()` is restricted to secure
contexts by browsers. See the [MDN getUserMedia reference](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia).

## Recommended deployment controls

* Serve the Filament panel over HTTPS.
* Keep `filament-voice-input.assets.base_url` as a same-origin path. The
  browser loader rejects external asset origins.
* Install and verify the model during deployment, then serve the files from the
  application origin.
* Restrict microphone access with the host application's Permissions Policy and
  server security headers.
* Enable inline review for records containing identifiers, names,
  financial values, or confidential notes.
* Treat the recognized text as untrusted user input. Apply the host
  application's authorization, validation, escaping, and audit rules.
* Do not enable voice input on passwords, tokens, payment fields, OTPs, or
  other secrets. The package has hard exclusions, and applications can add
  `->voiceInput(false)` or `->voiceSensitive()`.

## Diagnostics

Debug mode logs an error code to the developer console. It does not log audio,
transcripts, or model contents. The diagnostics panel reports browser support,
model readiness, cache usage, permission state, and network state. These values
are local browser state and are not telemetry.

## Offline boundary

"Offline recognition" means that TinyASR can recognize speech without an
external network once all required assets are cached. It does not make Laravel,
Livewire, authentication, database access, or form submission work offline.
The host application must decide how to handle disconnected form state. The
package does not queue or automatically submit actions after reconnect.

## Legal and organizational review

The pinned TinyASR runtime and Arabic and English speech models are GPL-3.0-or-later. Silero VAD is
MIT-licensed. Review [the licensing notes](docs/licensing.md) before conveying
the browser-delivered assets with a proprietary application. Internal use,
customer distribution, corresponding source, notices, and model provenance can
have different obligations. This document describes technical behavior and is
not legal advice.

## ملخص عربي

تتم معالجة الصوت محليًا داخل المتصفح باستخدام TinyASR وWebAssembly. لا يرفع
هذا المكوّن التسجيلات إلى Laravel أو إلى خدمة خارجية، ولا يحفظ الصوت الخام أو
النص المؤقت في `localStorage` أو قاعدة بيانات. يصل النص إلى التطبيق عند إدراجه
في حقل Filament بالطريقة المعتادة.

عند تفعيل العربية والإنجليزية معًا، يحتفظ المتصفح مؤقتًا بالصوت الحالي في
الذاكرة لإجراء التعرّف النهائي، ثم يمسحه بعد التعرّف أو الإلغاء. لا يُخزّن
التسجيل في Cache Storage ولا يُرسل إلى خادم. يجب تشغيل اللوحة عبر HTTPS، وترك
المراجعة قبل الإدراج مفعّلة للأرقام والأسماء. الإملاء دون اتصال يخصّ التعرّف
الصوتي بعد تثبيت الملفات، ولا يعني أن Laravel أو Livewire أو إرسال النماذج يعمل
دون اتصال. راجع الالتزامات القانونية الخاصة بملفات TinyASR المرخّصة بـ GPL قبل
التوزيع.
