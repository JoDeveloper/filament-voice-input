# Arabic speech and mobile checks for 0.1.2-alpha.1

This private development build keeps the pinned Arabic weights and brings the existing Sudanese decoder into the demo's language picker. Choose a dialect on the **تقرير زيارة ميدانية** field. [Field setup and number examples](arabic.md) · [Install the stable release](installation.md#stable-v020)

## Gulf Arabic

We compared the private v0.1.1 tag with the preview using the same 16 kHz mono recordings in 640-sample blocks. Both builds used the relaxed SIMD binary and the `ar-Gulf` decoder. We shortened the fixed list of Gulf hints after testing vocabulary choices, speech padding, search width and hint strength. The final search width remains four. We kept a separate set of 32 recordings out of these experiments.

| Speech-MASSIVE sample | v0.1.1 | Preview |
| --- | ---: | ---: |
| 24 development clips, word errors | 33 / 151 | 32 / 151 |
| 32 previously tested clips used for selection, word errors | 42 / 177 | 42 / 177 |
| 32 fresh clips, word errors | 28 / 131 | 28 / 131 |
| Fresh clips, character errors | 83 / 571 | 83 / 571 |
| Fresh clips, exact normalized transcripts | 15 / 32 | 15 / 32 |
| 24 clips containing numbers, all numeric values correct and in order | 22 / 24 | 23 / 24 |

**The fresh sample showed no overall word accuracy gain.** Word error rates count edits against normalized reference words. Text was normalized to NFC with punctuation and symbols removed and whitespace collapsed. The fresh set had 16 clips each from speakers reporting Saudi Arabia and Kuwait as countries of birth. That metadata cannot establish accent. These sets do not cover all Gulf dialects.

Region tags with a Unicode numbering preference now retain the intended dialect. For example, `ar-SA-u-nu-arab` selected general Arabic in v0.1.1 and selects Gulf Arabic in the preview. On the fresh set these two paths made 27 and 28 word errors respectively. Compare both modes with your users.

One recording in the numeric set also appeared in the 32 previously tested clips. The 32 fresh recordings were disjoint from all three earlier sets. Across all Gulf, numeric and Sudanese comparisons there were 143 distinct WAV files.

The numeric comparison used a fixed list of expected values and each version's own parser. The parser now finds both values in phrases like `6 و9`. It still missed one value in a date expression. The sample was used to diagnose the parser, so it is a regression check. Contact, account and identity prompts were excluded. Use synthetic fixtures for leading zeros and identifiers.

These are local, noncommercial evaluations of [Speech-MASSIVE](https://huggingface.co/datasets/FBK-MT/Speech-MASSIVE) from FBK-MT, under CC BY-NC-SA 4.0. See [Lee et al., Interspeech 2024](https://www.isca-archive.org/interspeech_2024/lee24i_interspeech.html) for the collection method. No speech corpus files, speaker metadata or private reference transcripts are distributed with the package.

## Sudanese Arabic

Use `->voiceLanguage('ar-SD')` to select Sudanese Arabic directly. The comparison below measures two decoder choices in the same build. The two sets contain different clips from the same source and can share speakers.

| Sample | General Arabic word errors | Sudanese Arabic word errors |
| --- | ---: | ---: |
| 16 development clips | 31 / 107 (28.97%) | 28 / 107 (26.17%) |
| 16 additional clips | 69 / 174 (39.66%) | 73 / 174 (41.95%) |

We kept the native Sudanese decoder without additional vocabulary bias. It performed better on the first sample and worse on the second. Offer both languages when the speech setting is unknown. A separate batch with mismatched audio and reference rows was excluded. We have no verified estimate of Sudanese spoken-number accuracy.

The samples came from Ayman Mansour's [Sudanese dialect speech dataset, version 1.2](https://zenodo.org/records/7426918), CC BY 4.0. This is transcribed programme speech mainly from central Sudan. The local evaluation used 16 kHz mono PCM, the portable WASM binary and a full utterance per push. No model was trained and no recordings are included in this build.

## Mobile checks

- A physical Huawei TLR-LX9 on Android 12 used Huawei Browser with a Chromium 132 engine over USB loopback. The actual model manager, worker and WASM decoded the [public Arabic recording](../tests/Fixtures/audio/NOTICE.md) in general, Gulf and Sudanese modes. A locally synthesized identifier produced `00742` with the first reading preserved. The Arabic picker, layout, edited number conversion and restore controls passed on the device.
- The hardware test preceded the final restoration of two Gulf vocabulary hints for noisy speech. It supplied prerecorded PCM directly to the engine. The microphone was disabled. Physical microphone quality, permission prompts, interruptions, sustained heat and battery behavior remain untested.
- `npm run browser:mobile` tests the local Filament demo using Pixel 7 and iPhone 13 browser profiles. A Web Audio stream substitutes for the microphone. The test includes the AudioWorklet, touch controls, Arabic RTL, switching dialects, editing, conversion, insertion and undo. Physical iPhone and iPad checks remain open.

## Repeat the synthetic regression checks

From the package root, point `PRIOR` at a trusted extraction of the private v0.1.1 ZIP. These commands execute both local builds with the same generated audio. They require the pinned model, the local Arabic system voice and FFmpeg.

```sh
PRIOR=/path/to/0.1.1/filament-voice-input
SYNTHETIC_REPORT_PATH=.work/gulf-preview.json node --experimental-strip-types scripts/benchmark-synthetic.mjs --gulf --previous "$PRIOR" --match-locales
node scripts/check-arabic-benchmark.mjs --current .work/gulf-preview.json
```
