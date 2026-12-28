# Dictation performance · private preview

See [the alpha.2 recognition report](recognition.md) for current results. The measurements below describe earlier builds.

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
