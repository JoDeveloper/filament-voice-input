# Audio fixture notice

`arabic_cc0_almais_original.wav` is the original Wikimedia Commons WAV for
the Lingua Libre pronunciation recording `LL-Q13955 (ara)-Shahjina-الميس.wav`.
It was recorded and uploaded by Shahjina and is marked CC0-1.0 on its source
page:

https://commons.wikimedia.org/wiki/File:LL-Q13955_(ara)-Shahjina-%D8%A7%D9%84%D9%85%D9%8A%D8%B3.wav

`arabic_cc0_almais_16khz.wav` is a local format conversion of that recording
for the TinyASR smoke test. The conversion does not add restrictions to the
underlying CC0 dedication. The source and derivative SHA-256 checksums are in
`tests/Fixtures/arabic-benchmark.json`.

`english_cc0_available_16khz.wav` is a local format conversion of the
Wikimedia Commons Lingua Libre pronunciation recording
`LL-Q7979-Soundguys-available.wav`. The source page identifies the language as
British English, the transcription as `available`, and the speaker and
recorder as Soundguys:

https://commons.wikimedia.org/wiki/File:LL-Q7979-Soundguys-available.wav

The source was recorded and uploaded as the speaker's own work and is marked
CC0 1.0 Universal Public Domain Dedication. The fixture is only resampled to
16 kHz mono PCM s16le for TinyASR tests; the conversion does not add
restrictions to the underlying CC0 dedication. For reproducibility, the
downloaded source SHA-256 is
`e4dc8d6dae8079d610ca1802a7efffa5e8f5e4da62e6d8b84f22f075a9061562`, and the
derived fixture SHA-256 is
`acbe0b47cac88418e75b919d196ccc35883beab284c9afca14b702c40efc0be8`.

`english_cc0_conquered_16khz.wav` is the 16 kHz mono PCM conversion of
[StalJosA's Lingua Libre recording of “I came, I saw, I conquered”](https://commons.wikimedia.org/wiki/File:LL-Q1860_%28eng%29-StalJosA-I_came,_I_saw,_I_conquered.wav).
The source is dedicated to the public domain under CC0 1.0. The source SHA-256
is `dac069a4aad13f90b7d431ed7ba0886c557c3f2cca8f58a9501fb54ddb28bd66`.
The converted file SHA-256 is
`d7b05812f2a193aa96297429a86ecfb5ef29bfd161ac444e954fa79cea1e6b66`.
