# Arabic recognition in 0.1.1

Version 0.1.1 ships the same recognition code, WASM binaries and model registry as 0.1.1-alpha.2. The comparisons below retain the original build names used during testing.

Use `->voiceLanguage('ar-SA')` for Gulf dictation and `->voiceLanguage('ar')` for general Arabic. The [review guide](arabic.md) explains how to restore the first reading and confirm a proposed number. Always compare important numbers and names with the speaker.

## New human recordings

The private comparison used 32 validated [Speech-MASSIVE](https://huggingface.co/datasets/FBK-MT/Speech-MASSIVE) Arabic validation clips, 16 each from speakers reporting Saudi Arabia and Kuwait as countries of birth. These are counts of clips. Birthplace does not establish accent, and the sample does not cover all Gulf varieties. The researchers describe native-speaker recording and validation in [Lee et al., Interspeech 2024](https://www.isca-archive.org/interspeech_2024/lee24i_interspeech.html).

| Metric | alpha.1 | alpha.2 |
| --- | ---: | ---: |
| Word errors / 177 words | 45 (25.42%) | 42 (23.73%) |
| Character errors / 736 characters | 120 (16.30%) | 114 (15.49%) |
| Exact transcripts after normalization | 15/32 | 16/32 |
| Empty results | 0 | 0 |
| Total decoding time | 46.94 s | 31.95 s |

The new build decoded the sample in 32% less time. Three fewer word errors are encouraging, with considerable uncertainty on a small sample. This is a private noncommercial evaluation of read speech. No recordings, metadata or transcripts from this CC BY-NC-SA 4.0 dataset are included in the distribution or used to train the model. The selection excluded potentially sensitive utterances, including numeric ones. It does not test human number accuracy.

Decoder settings were selected using a separate 24-clip development sample. The stronger vocabulary bias raised the word error count from 33 to 35, so we reduced it. The selected setting had 33 word errors and reduced character errors from 71 to 66 on that development sample. Only the independent 32 clips are counted in the table.

Audio was converted to 16 kHz mono PCM and fed in 640-sample blocks, alternating which build ran first. Both used the same pinned weights and relaxed SIMD. The old build mapped regional tags to `ar`. The new one uses `ar-Gulf` with four final search paths and fixed local vocabulary scored at 1.3. This is a package-level comparison. The numbers do not isolate the effect of each change.

## Synthetic regressions

[Per-utterance data](recognition.synthetic.json) cover 12 original prompts and 16 new Gulf prompts, each clean and with seeded 15 dB noise, on the local Majed voice. Both sets informed development. These are regression checks on a single synthesized voice. The audio does not simulate six actual dialects.

| Set and condition | Word error alpha.1 → alpha.2 | Exact numeric value alpha.1 → alpha.2 |
| --- | ---: | ---: |
| Original, clean | 12.64% → 12.64% | 1/2 → 2/2 |
| Original, noisy | 17.24% → 14.94% | 1/2 → 2/2 |
| Gulf, clean | 26.32% → 21.93% | 5/8 → 8/8 |
| Gulf, noisy | 27.19% → 20.18% | 6/8 → 8/8 |

Word and character error use NFC, remove punctuation and symbols, and collapse whitespace. Character scoring also drops spaces. The numeric value comparison uses manually specified decimal strings and the same parser for both outputs. It compares all extracted values in order, including leading zeros. The original `150 ألف` already expressed 150000. The old word-list metric missed the attached conjunction in `مئة وخمسون ألف`. Historical lexical matching remains separate and rose from 2/20 to 8/20 across both sets. The value metric rose from 13/20 to 20/20 across ten distinct numeric prompts, including repeats with noise. Names still matched only 1/2 clean and 0/2 noisy on the original prompts.

The local acoustic check proposed `12345` for `1245` and `00742` for `0742`. Both readings are available to the user. A mismatch forces review. A spoken number in the review field stays written as words unless the user presses its conversion button. No expected test value is sent to the recognizer.

## Runtime and reproduction

Total synthetic decoding on Apple M4 with Node 22.24 fell from 65.04 to 31.93 seconds for the original set and 88.77 to 48.03 seconds for the Gulf set. Across the 56 inputs the total fell from 153.80 to 79.96 seconds (1.92× throughput). Both builds received the same PCM in alternating order. The CLI inputs use one push per utterance. Some checks ran concurrently, so elapsed times vary with load. The portable and accelerated variants produced identical transcripts across the 24 original inputs. The [Rust patch](wasm.md) affects the accelerated variant only. It reduces redundant revisions of ongoing speech, which can leave provisional text visible longer. Checking an ID can also add work to the final pass. These timings measure decoding, not how long someone takes to speak.

Use a trusted extraction of the previous ZIP as `PRIOR`. The old runtime is executed locally. Install the model, Node 22.13 or newer, FFmpeg and the local Majed voice before running the following in the package root.

```sh
PRIOR=/path/to/alpha.1/filament-voice-input
SYNTHETIC_REPORT_PATH=.work/base.json node --experimental-strip-types scripts/benchmark-synthetic.mjs --previous "$PRIOR" --paired
SYNTHETIC_REPORT_PATH=.work/gulf.json node --experimental-strip-types scripts/benchmark-synthetic.mjs --previous "$PRIOR" --gulf
node scripts/check-arabic-benchmark.mjs --current .work/base.json
node scripts/check-arabic-benchmark.mjs --current .work/gulf.json
ROUNDS=5 node scripts/benchmark-runtime.mjs "$PRIOR/dist" dist
```

The browser timing script uses the local demo and the real CC0 word. It adds 250 ms of leading silence for both builds to let the audio worklet connect. This changes the click-to-first-text timing relative to the [earlier study](performance.md). The exact Arabic transcript is still required.
