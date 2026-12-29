# Arabic benchmark status

The measurements below are local synthetic speech checks. They are not estimates of recognition quality for human speakers.

The repository includes a deterministic benchmark manifest at
`tests/Fixtures/arabic-benchmark.json`.

It contains seven standard Arabic prompts and three mixed prompts. Text vectors are useful for evaluating a recording, but they do not
constitute audio benchmarks. The measured sentence results below use temporary
synthetic speech. Earlier private development checked a small human-recording
sample, but that sample is not part of these results. Broader natural-speaker
measurements still require consented recordings.

## Redistributable smoke fixture

`tests/Fixtures/audio/arabic_cc0_almais_16khz.wav` is a 1.262-second Arabic
pronunciation recording of `الميس`. The source is the Lingua Libre recording
by Shahjina on Wikimedia Commons, marked CC0-1.0. It has been converted to
mono, PCM s16le, 16 kHz for the TinyASR input contract. The manifest records
the source URL, original hash, derivative hash, speaker attribution, and
conversion command.

This one-word clip is a real-audio smoke fixture. It does not support claims
about sentence-level recognition or model accuracy.

## Running a measured recognizer

The inventory can be inspected with:

```sh
node scripts/benchmark-fixtures.mjs
```

To run an actual local recognizer, set `VOICE_INPUT_RECOGNIZER` to a command
that accepts the absolute WAV path as its final argument and prints a JSON
object containing `transcript` and, optionally, `latency_ms`:

```sh
VOICE_INPUT_RECOGNIZER='node scripts/run-tinyasr.mjs' \
  node scripts/benchmark-fixtures.mjs
```

The script reports exact and conservative normalized matches for the included
smoke fixture. Normalization removes only terminal punctuation and collapses
whitespace, so a model's terminal full stop does not count as a word error.
It does not invent values when no recognizer is configured, and a failed
recognizer exits with a non-zero status.

## Temporary synthetic benchmark

Ten vectors from the manifest were spoken by the locally installed macOS
`Majed` Arabic system voice: seven standard Arabic prompts and three mixed
prompts. The script is [scripts/benchmark-synthetic.mjs](../scripts/benchmark-synthetic.mjs).
It writes AIFF only to a temporary directory, converts each clip to mono 16
kHz PCM with `ffmpeg`, runs the real TinyASR runtime, and removes the temporary
files before exiting. No synthesized audio or system voice assets are
distributed with the package. The full machine-readable result is
[docs/benchmarks.synthetic.json](benchmarks.synthetic.json).

The recorded run used `/usr/bin/say` voice `Majed`, TinyASR revision
`39021c5372df3d311c9968583c60331e03ab097b`, and verified local assets. Each
prompt was run clean and with seeded white noise at 15 dB SNR. Generated audio
was converted to mono 16 kHz PCM with `ffmpeg`; temporary audio files were
removed. The complete [machine-readable report](benchmarks.synthetic.json)
contains each output and measurement.

| Condition | Prompts | WER | CER | Average inference | Average RTF |
| --- | ---: | ---: | ---: | ---: | ---: |
| Clean | 10 | 14.86% | 7.14% | 2,868 ms | 0.500x |
| 15 dB seeded noise | 10 | 17.57% | 8.20% | 2,892 ms | 0.504x |

The clean and noisy runs each preserved the numeric meaning in 2/2 numeric
prompts. Exact digit formatting matched in 1/2 prompts in each condition.
Proper-noun exact match was 1/2 clean and 0/2 with noise. WASM memory was
118,095,872 bytes after initialization and remained at that observed peak.

WER and CER use NFC text with Unicode punctuation and symbols removed,
whitespace collapsed, and surrounding whitespace trimmed. These results are
specific to this voice, prompt set, noise seed, runtime and verification
machine. They are not human-speech or production-accuracy claims. Recognition
latency starts after synthesis and WAV decoding, so it measures TinyASR
inference only. The average RTF is inference time divided by audio duration.

To reproduce the synthetic run, prepare a verified asset directory containing
`tinyasr.wasm`, `ar.tzf.gz`, and `silero_vad.onnx.gz` from the pinned TinyASR
revision, then run:

```sh
TINYASR_ASSET_DIR=/path/to/verified-assets \
SYNTHETIC_REPORT_PATH=docs/benchmarks.synthetic.json \
node --experimental-strip-types scripts/benchmark-synthetic.mjs
```

The default asset directory is `.work/tinyasr-assets`. This benchmark requires
the local `say` voice on macOS or an explicitly configured compatible local
`SYNTHESIZER`. It does not download a voice, upload audio, or retain generated
speech unless `KEEP_SYNTHETIC_AUDIO=1` is deliberately set.

### Local regression check

Run a fresh report in a private work directory, then compare it with the
committed synthetic baseline:

```sh
mkdir -p .work/rc3
SYNTHETIC_REPORT_PATH=.work/rc3/benchmarks.synthetic.json \
  node --experimental-strip-types scripts/benchmark-synthetic.mjs
node scripts/check-arabic-benchmark.mjs \
  --current .work/rc3/benchmarks.synthetic.json
```

The checker reads JSON only. It never calls a network service or reads audio.
It allows a two-percentage-point absolute WER/CER drift by default and fails
if numeric or proper-noun exact-match counts drop, or if the scenario,
normalization, noise seed, or denominator changes. Set `--max-wer` and
`--max-cer` for a controlled machine with a tighter tolerance. This is a
synthetic regression guard, not a human-speech quality or production accuracy
target.

## Pending measurements

Representative human recordings, different speakers, microphone-quality
variants, and controlled real-world background noise remain unmeasured in the
current benchmark. Earlier private development checked a small human-recording
sample; it was not a representative evaluation. The CC0 one-word fixture is an
engine smoke check, not sentence-level evidence.

## Browser performance

The reference machine used an Apple M4, macOS 27.4, Node 26.15 and Playwright Chromium 161.0.8219.4 in headless mode against a loopback Laravel server. The [first-use and offline sample](screenshots/timings.json) used a file-backed microphone playing the 1.262-second CC0 recording followed by silence. Timings are individual observations. Local storage speed, network throughput, permission prompts, CPU load, audio hardware and the utterance affect the results.

| Operation | First use | Cached after online page reload, then disconnected |
| --- | ---: | ---: |
| Click to model ready | 751 ms | 564 ms |
| Click to listening | 803 ms | 610 ms |
| Listening to first nonempty partial event | 572 ms | 578 ms |
| Stop action to editable review observed by Playwright | 360 ms | 339 ms |

The minified, uncompressed JS and CSS are 64,240 and 9,808 bytes respectively. They load with the panel. Separate lazy assets are 2,936 bytes of worker code, 3,174 bytes of AudioWorklet code, 885,977 bytes of WASM, 31,288,207 bytes of compressed Arabic model and 1,936,861 bytes of compressed VAD. These are file lengths before transport headers, HTML configuration and possible HTTP compression. The complete recognition cache occupies about 32.5 MiB in verified payload bytes.

In a [separate three-field run](screenshots/repeated.json), a single model request and worker served three recordings. Click-to-model-ready fell from 740 ms to 47 and 44 ms. Across 478 animation frame intervals the 95th percentile gap was 17 ms and the maximum was 33 ms. Chromium's main-page JS heap samples before and after each recording were 6,678,852, 10,270,656, 8,003,436 and 8,793,424 bytes. These are samples without forced garbage collection. They exclude worker and browser process memory. The WASM memory figure above refers only to the linear memory observed by the local benchmark. Neither measure establishes a whole-process peak, a memory leak bound or mobile performance.

Use `VOICE_SCREENSHOTS=1 npm run browser` to refresh screenshots and timing JSON. Repeated measurements can vary. The test's visible-text assertion waits for an Arabic prefix, so its separate `clickToPartialVisibleMs` includes assertion polling and is longer than the field event timing.
