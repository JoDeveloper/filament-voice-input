# Arabic benchmark status

See [the alpha.2 recognition report](recognition.md) for current results. The measurements below describe earlier builds.

The repository includes a deterministic benchmark manifest at
`tests/Fixtures/arabic-benchmark.json`.

It contains twelve text vectors from the requested acceptance set. Text
vectors are useful for evaluating a recording, but they do not constitute
audio benchmarks. The measured sentence results below use temporary synthetic speech. Natural-speaker results still require consented recordings.

## Redistributable smoke fixture

`tests/Fixtures/audio/arabic_cc0_almais_16khz.wav` is a 1.262-second Arabic
pronunciation recording of `الميس`. The source is the Lingua Libre recording
by Shahjina on Wikimedia Commons, marked CC0-1.0. It has been converted to
mono, PCM s16le, 16 kHz for the TinyASR input contract. The manifest records
the source URL, original hash, derivative hash, speaker attribution, and
conversion command.

This one-word clip is a real-audio smoke fixture. It does not support claims
about Saudi or Gulf dialects, sentence-level recognition, or model accuracy.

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

The twelve vectors were spoken by the locally installed macOS `Majed` Arabic
system voice. The script is [scripts/benchmark-synthetic.mjs](../scripts/benchmark-synthetic.mjs).
It writes AIFF only to a temporary directory, converts each clip to mono 16
kHz PCM with `ffmpeg`, runs the real TinyASR runtime, and removes the temporary
files before exiting. No synthesized audio or system voice assets are
distributed with the package. The full machine-readable result is
[docs/benchmarks.synthetic.json](benchmarks.synthetic.json).

The following run used `/usr/bin/say` voice `Majed`, TinyASR revision
`39021c5372df3d311c9968583c60331e03ab097b`, 15 dB seeded uniform white noise
(`0x51f15eed`, with one deterministic derived seed per sentence), and local
verified assets. Recognition latency begins after synthesis and WAV decoding,
so it measures TinyASR inference only. RTF is recognition latency divided by
audio duration. Values below 1 are faster than real time. The reciprocal is
shown as the realtime speedup. Values are measured on the verification machine
and are not model-wide performance claims.

| vector | clean WER | clean CER | clean latency | clean RTF | 15 dB WER | 15 dB CER | noisy latency | noisy RTF |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| msa-01 | 0.0% | 0.0% | 2546 ms | 0.52x | 0.0% | 0.0% | 2462 ms | 0.51x |
| msa-02 | 0.0% | 0.0% | 3099 ms | 0.55x | 0.0% | 0.0% | 3245 ms | 0.58x |
| msa-03 | 0.0% | 0.0% | 3125 ms | 0.54x | 0.0% | 0.0% | 3084 ms | 0.54x |
| msa-04 | 0.0% | 0.0% | 2950 ms | 0.53x | 0.0% | 0.0% | 3092 ms | 0.55x |
| msa-05 | 12.5% | 2.5% | 3097 ms | 0.55x | 12.5% | 2.5% | 3100 ms | 0.55x |
| msa-06 | 22.2% | 5.9% | 3496 ms | 0.55x | 22.2% | 9.8% | 3478 ms | 0.55x |
| msa-07 | 14.3% | 16.1% | 4801 ms | 0.56x | 14.3% | 16.1% | 4907 ms | 0.58x |
| saudi-01 | 14.3% | 5.9% | 2437 ms | 0.50x | 14.3% | 5.9% | 2534 ms | 0.52x |
| saudi-02 | 16.7% | 6.3% | 2635 ms | 0.59x | 50.0% | 12.5% | 2173 ms | 0.49x |
| mixed-01 | 0.0% | 0.0% | 2428 ms | 0.53x | 14.3% | 3.2% | 2374 ms | 0.52x |
| mixed-02 | 50.0% | 17.1% | 3076 ms | 0.53x | 33.3% | 11.4% | 3641 ms | 0.62x |
| mixed-03 | 28.6% | 30.0% | 2685 ms | 0.55x | 57.1% | 40.0% | 2717 ms | 0.56x |

Clean aggregate WER was **12.64%**, clean aggregate CER was **6.31%**, and
mean clean latency was **3031 ms** with **0.54x RTF** (**1.85x realtime**).
The seeded-noise aggregate WER was **17.24%**, aggregate CER was **7.66%**,
and mean noisy latency was **3067 ms** with **0.55x RTF** (**1.84x realtime**).
WASM linear memory was **118,095,872 bytes** after initialization and remained
at that peak during the run. Numeric exact match
was **0/2** for both scenarios. The two numeric
cases were the Arabic digits in `msa-07` and the number words in `mixed-03`.
The conservative proper-noun set was `المركز الوطني للنخيل والتمور` and
`نخلة`. Exact match was **1/2** clean and **0/2** with noise.

Metrics use NFC normalization, remove Unicode punctuation and symbols,
collapse whitespace, and trim before computing WER and CER. Numeric and
proper-noun checks use the exact normalized extracted forms and are reported
separately. These synthetic results are environment smoke measurements. They
do not measure human speech, Saudi or Gulf dialect coverage, or production
accuracy. The system voice's spelling and pronunciation can differ from a
human speaker.

To reproduce the run, prepare a verified asset directory containing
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

Run a fresh report in a private work directory, then compare its recognition
metrics with the committed baseline:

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
`--max-cer` for a controlled machine with a tighter tolerance. The check is a
synthetic local regression guard. It does not establish human-speaker quality,
Saudi or Gulf dialect performance, or a production accuracy target.

## Pending measurements

Human recordings for the twelve sentence vectors, Gulf dialect coverage,
different speakers, microphone-quality variants, and controlled background
noise remain pending. The CC0 one-word fixture proves the real engine path,
and the temporary synthetic run provides reproducible environment-level WER,
CER, and latency only.

## Browser performance

The reference machine used an Apple M4, macOS 27.4, Node 26.15 and Playwright Chromium 161.0.8219.4 in headless mode against a loopback Laravel server. The [first-use and offline sample](screenshots/timings.json) used a file-backed microphone playing the 1.262-second CC0 recording followed by silence. Timings are individual observations. Local storage speed, network throughput, permission prompts, CPU load, audio hardware and the utterance affect the results.

These are historical v0.3.1 measurements. Partial-event and visible-text
timings describe the release UI; the current free package presents final text
after Stop or Done.

| Operation | First use | Cached after online page reload, then disconnected |
| --- | ---: | ---: |
| Click to model ready | 751 ms | 564 ms |
| Click to listening | 803 ms | 610 ms |
| Listening to first nonempty partial event | 572 ms | 578 ms |
| Stop action to editable review observed by Playwright | 360 ms | 339 ms |

The minified, uncompressed JS and CSS are 64,240 and 9,808 bytes respectively. They load with the panel. Separate lazy assets are 2,936 bytes of worker code, 3,174 bytes of AudioWorklet code, 885,977 bytes of WASM, 31,288,207 bytes of compressed Arabic model and 1,936,861 bytes of compressed VAD. These are file lengths before transport headers, HTML configuration and possible HTTP compression. The complete recognition cache occupies about 32.5 MiB in verified payload bytes.

In a [separate three-field run](screenshots/repeated.json), a single model request and worker served three recordings. Click-to-model-ready fell from 740 ms to 47 and 44 ms. Across 478 animation frame intervals the 95th percentile gap was 17 ms and the maximum was 33 ms. Chromium's main-page JS heap samples before and after each recording were 6,678,852, 10,270,656, 8,003,436 and 8,793,424 bytes. These are samples without forced garbage collection. They exclude worker and browser process memory. The WASM memory figure above refers only to the linear memory observed by the local benchmark. Neither measure establishes a whole-process peak, a memory leak bound or mobile performance.

Use `VOICE_SCREENSHOTS=1 npm run browser` to refresh screenshots and timing JSON. Repeated measurements can vary. The test's visible-text assertion waits for an Arabic prefix, so its separate `clickToPartialVisibleMs` includes assertion polling and is longer than the field event timing.
