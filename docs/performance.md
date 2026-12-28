# Dictation performance

## v0.3.0 audio processing changes

These historical v0.3.0/v0.3.1 measurements compare the audio processing
changes before the inline interface was added. Partial-event timings describe
that release UI, not the current free surface: the current package presents
final text after Stop or Done. On the test Mac, the median wait from pressing
Stop to seeing a populated review fell from 208 ms to 94 ms across both loading
modes. All 12 paired comparisons improved. The first words appeared about 45 ms
later with lazy loading and 29 ms earlier with preload. These runs show no
consistent startup improvement.

| Median in Chromium | v0.2.0 runtime | Updated runtime |
| --- | ---: | ---: |
| Click to listening, lazy | 864 ms | 866 ms |
| Click to first partial event, lazy | 1,637 ms | 1,683 ms |
| Stop to review, lazy | 205 ms | 94 ms |
| Click to listening, preload | 122 ms | 123 ms |
| Click to first partial event, preload | 924 ms | 896 ms |
| Stop to review, preload | 210 ms | 95 ms |

The local Filament demo ran in Chromium 161.0.8219.4 on an Apple M4. Each mode used six pairs of fresh contexts with alternating build order, simulated microphone input, the same Arabic CC0 word, 250 ms of lead-in and 1.85 seconds of recording. Preload allowed 1.8 seconds before clicking. All runs used [relaxed SIMD](wasm.md), recognized the expected word, made only local requests and ended the microphone track. The portable WASM binary is unchanged. Results on other devices, languages and longer sentences may differ.

### Microphone processing

The worklet reuses filter weights for whole-sample positions and shifts precomputed angles for fractional positions. A fixed window holds at most 160 input samples. The following times cover processing about ten seconds of input in 128-sample blocks, including level calculation and flushing.

| Input rate | Previous | Updated | Speed ratio |
| --- | ---: | ---: | ---: |
| 48 kHz | 152.65 ms | 10.30 ms | 14.82× |
| 44.1 kHz | 121.45 ms | 24.05 ms | 5.05× |
| 16 kHz | 154.85 ms | 11.20 ms | 13.83× |

The benchmark runs the built processor in Chromium with a simulated worklet port. It excludes hardware, message transfer and recognition. Each rate replays the same sample values from the 48 kHz fixture, with two warmups and eight alternating measured pairs. All output block lengths matched. Samples were identical at 48 and 16 kHz. At 44.1 kHz the maximum absolute difference was below 0.000000002 on a scale of −1 to 1.

To reproduce, start the local demo on port 8137, use Node 22.13 or newer with the Playwright Chromium dependencies, and run these commands from the package root. Commit `8ba2d74` contains the v0.2.0 runtime.

```sh
baseline=$(mktemp -d)
git archive 8ba2d74 dist | tar -x -C "$baseline"
node scripts/benchmark-capture.mjs "$baseline/dist" dist
ROUNDS=6 node scripts/benchmark-runtime.mjs "$baseline/dist" dist
```

## Historical v0.1.1 preview

See also the [alpha.2 recognition report](recognition.md). The measurements below describe earlier builds.

On the test Mac, enabling preload reduced the median wait from a click to a listening microphone from 580 ms on v0.1.0 to 78 ms on v0.1.1-alpha.1. The median wait to see the first recognized words fell by 506 ms. With default lazy loading, the clearest gain was a 58 ms reduction in the wait after Stop.

## Choosing a loading policy

Keep the default lazy policy for forms where dictation is occasional. For a dedicated dictation panel where users usually read a field first, set the following in the host's published `config/filament-voice-input.php` and refresh its Laravel config cache.

```php
'models' => ['preload' => true],
```

This setting permits a model download before the first click. The built-in TinyASR worker can initialize during that time for an eligible offline field, provided privacy mode is off and the idle timeout is positive. Idle expiry releases the worker. Preload never creates a recording session or requests the microphone. In privacy mode or with a zero idle timeout, preload prepares only the verified assets. Default lazy loading remains available without configuration changes.

Initializing the worker still takes about 450 ms. Preload moves this cost earlier. It also reserves memory earlier. The command-line benchmark recorded about 112.6 MiB of WASM linear memory per initialized engine. This figure excludes other process, JavaScript, audio and graphics memory. The browser may evict model files at any time.

## Measured medians

Apple M4, macOS 27.4, Playwright Chromium 161.0.8219.4. Six fresh contexts per build and mode, with build order alternating each round. The private demo, locale, CC0 Arabic clip and 1.85-second recording window were fixed. Preload runs allowed 1.8 seconds of idle time before clicking. All runs required correct Arabic recognition, one model request, one worker, no external requests and an ended microphone track.

| Mode | Interval | Stable | Preview | Speed ratio |
| --- | --- | ---: | ---: | ---: |
| Lazy | Click to listening | 731 ms | 713 ms | 1.02× |
| Lazy | Click to first partial event | 1,262 ms | 1,234 ms | 1.02× |
| Lazy | Stop to populated review | 246 ms | 188 ms | 1.31× |
| Preload | Click to model ready | 530 ms | 20 ms | 26.52× |
| Preload | Click to listening | 580 ms | 78 ms | 7.43× |
| Preload | Click to first partial event | 1,113 ms | 607 ms | 1.83× |
| Preload | Stop to populated review | 249 ms | 189 ms | 1.32× |
| Preload | Form initialization to listening, including idle wait | 2,504 ms | 2,013 ms | 1.24× |

The small differences in lazy startup overlap normal timing variation. The first partial event measures delivery to the page. Screen paint may occur later. Browser tests use simulated microphone input and pre-granted permission. Device prompts, live speakers and real mobile devices can materially change these measurements. No production telemetry was added.

## Recognition and downloads

The two WASM binaries processed identical PCM for twelve locally synthesized Arabic prompts in clean and seeded 15 dB noise conditions. Build order alternated. Total inference time was 76.731 seconds with portable SIMD and 61.359 seconds with relaxed SIMD, a 20.0% reduction (1.25× throughput). All 24 transcript strings matched exactly. This sample does not establish equivalence on other hardware or inputs. Numeric exact match remained 0/2 in both conditions. See [accuracy limitations](benchmarks.md) and [raw timings](performance.json).

The feature probe selects one binary. Existing verified portable caches remain available offline. The package retains the original runtime for browsers without relaxed SIMD. See [WASM builds](wasm.md) and [cache behavior](offline.md).

A separate five-pair experiment added 50 ms of simulated delay to each asset request. Concurrent requests reduced median first-use time to listening from 1,004 ms to 782 ms. Both cases used the same portable engine. This measures artificial latency, and bandwidth still limits the download of the Arabic model. Files are verified individually before cache promotion.

We retained streaming partials and the final full-context pass. Omitting streaming reduced work in a prototype but lost live recognition. A dictionary cache helped repeated small dictionaries and slowed changing ones. It was left out. Parallel cache verification did not measurably improve the cache hit path.

## Reproduce

Use the installed demo on loopback port 8137 and an extracted stable ZIP. Set `DEMO_URL` if using another loopback port. Node 22.13 or later, the browser dependencies and local model files are required. The synthetic test additionally needs the same local Arabic voice and FFmpeg.

```sh
ROUNDS=6 RUNTIME_CHECK=1 node scripts/benchmark-runtime.mjs /path/to/stable/dist dist > .work/browser-pair.json
SYNTHETIC_REPORT_PATH=.work/paired.json node --experimental-strip-types scripts/benchmark-synthetic.mjs --paired
node scripts/check-arabic-benchmark.mjs --current .work/paired.json
```

The browser comparison requires at least five rounds. It checks that median preloaded listening time is at most half the baseline, first partial time at most 80%, and lazy partial time within 15% of the baseline or better. On a browser selecting the accelerated variant, stop-to-review time must improve by at least 5%. The paired decoder check requires exact transcript agreement on every prompt.
