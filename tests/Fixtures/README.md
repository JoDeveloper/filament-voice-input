# Arabic benchmark fixtures

`arabic-benchmark.json` contains the twelve proposed Nakhla benchmark
sentences. They are text-only acceptance vectors until a speaker records
them. The package must not claim recognition accuracy for these vectors
without corresponding recordings and measured output.

The `audio/arabic_cc0_almais_16khz.wav` file is a small, redistributable
Arabic pronunciation fixture. It is derived from the Lingua Libre recording
`LL-Q13955 (ara)-Shahjina-الميس.wav` by Shahjina, published on Wikimedia
Commons under CC0-1.0. Its transcript is `الميس`. The original file and the
16 kHz derivative hashes are recorded in the manifest.

The derivative is mono, PCM signed 16-bit little-endian, 16,000 Hz. It is
included only as a smoke fixture, not as evidence for sentence-level Arabic
accuracy, dialect coverage, or Nakhla performance.
