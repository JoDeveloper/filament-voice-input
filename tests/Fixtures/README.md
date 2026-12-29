# Arabic benchmark fixtures

`arabic-benchmark.json` contains ten Arabic benchmark sentences, all used in
the current local synthetic run: seven standard Arabic prompts and three mixed
prompts. The [measured results](../../docs/benchmarks.md) use a generated voice
and do not establish human-speech accuracy.

The `audio/arabic_cc0_almais_16khz.wav` file is a small, redistributable
Arabic pronunciation fixture. It is derived from the Lingua Libre recording
`LL-Q13955 (ara)-Shahjina-الميس.wav` by Shahjina, published on Wikimedia
Commons under CC0-1.0. Its transcript is `الميس`. The original file and the
16 kHz derivative hashes are recorded in the manifest.

The derivative is mono, PCM signed 16-bit little-endian, 16,000 Hz. It is
included only as a smoke fixture, not as evidence for sentence-level Arabic
recognition accuracy or Nakhla performance.
