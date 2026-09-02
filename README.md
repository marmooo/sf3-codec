# @marmooo/sf3-codec

Vorbis encoder/decoder for SF3 SoundFont samples.

Default `SF3Encoder` / `SF3Decoder` implementations for
[`@marmooo/soundfont`](https://github.com/marmooo/soundfont)'s `write()`.

Wraps Vorbis codecs (`wasm-media-encoders` for encoding,
`@wasm-audio-decoders/ogg-vorbis` for decoding) in a pool of Web Workers /
`worker_threads`, so many samples can be encoded or decoded concurrently without
blocking the main thread.

This package has no soundfont-specific logic of its own -- it only implements
the `SF3Encoder` / `SF3Decoder` function shapes that `@marmooo/soundfont` and
`@marmooo/sf2-to-sf3` consume. Any tool that needs to compress or decompress SF3
sample audio (converters, splitters, mergers, optimizers, ...) can depend on it
directly.

## Installation

```
npm install @marmooo/sf3-codec
```

## Usage

```js
import { write } from "@marmooo/soundfont";
import { createDefaultDecoder, createDefaultEncoder } from "@marmooo/sf3-codec";

const encode = createDefaultEncoder({ quality: 4 });
// Only needed if you also want to re-encode samples that are already
// compressed (SF3 input), instead of leaving them as-is.
const decode = createDefaultDecoder();

const sf3Bytes = await write(soundFont, { encode, decode });

encode.dispose?.();
decode.dispose?.();
```

`poolSize` on either factory controls how many worker threads are kept around
(defaults to `navigator.hardwareConcurrency`, or 4). Always call `dispose()` on
pools you created once you're done with them -- otherwise the worker threads
keep the process alive.

## Code-splitting: import only what you use

`createDefaultEncoder` and `createDefaultDecoder` are also exported
individually, from `@marmooo/sf3-codec/encoder` and
`@marmooo/sf3-codec/decoder`. Importing only the one you need -- instead of the
top-level `@marmooo/sf3-codec` -- lets ESM bundlers code-split the other one
into a separate chunk that's never fetched, e.g. for an encode-only build that
never decodes SF3 samples back to PCM:

```js
import { createDefaultEncoder } from "@marmooo/sf3-codec/encoder";
```

## Tests

```
deno task test
```

`tests/decoder_test.ts` and `tests/pipeline_test.ts` actually invoke
`createDefaultDecoder()`/`write()` with a real Ogg Vorbis round-trip under
whichever runtime `deno test` runs on -- this is what would have caught
runtime-specific codec bugs (like Deno rejecting classic Web Workers) before
publishing, rather than only after a user hit them.

Tests build their fixture SoundFont in memory (`tests/fixtures.ts`'s
`makeTestSoundFont()`), so they don't depend on any binary file. If you also
want physical fixture files (e.g. to test `sf2-to-sf3`'s or `soundfont-split`'s
CLIs by hand), generate them once with:

```
deno task fixtures
```

This writes `fixtures/TestSoundFont.sf2` and `fixtures/TestSoundFont.sf3`.
