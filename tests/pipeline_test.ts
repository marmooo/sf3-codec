import { assert, assertEquals } from "@std/assert";
import { parse, write } from "@marmooo/soundfont";
import { createDefaultEncoder } from "../src/encoder.ts";
import { createDefaultDecoder } from "../src/decoder.ts";
import { makeTestSoundFont } from "./fixtures.ts";

// Mirrors what `sf2-to-sf3 ... --recompress` / `soundfont-split ...
// --recompress` actually do: parse an SF3, then write() it again with both
// `encode` and `decode` set so already-compressed samples get decoded back
// to PCM and re-encoded at the target quality instead of being copied
// through untouched. This is the exact call shape that previously crashed
// under Deno.
Deno.test("recompress (write with encode + decode) round-trips an SF3 SoundFont", async () => {
  const soundFont = makeTestSoundFont();

  const firstEncode = createDefaultEncoder({ poolSize: 1 });
  let sf3Bytes: Uint8Array;
  try {
    sf3Bytes = await write(soundFont, { encode: firstEncode });
  } finally {
    firstEncode.dispose?.();
  }

  const sf3SoundFont = parse(sf3Bytes);
  assertEquals(sf3SoundFont.samples[0].type, "compressed");

  const encode = createDefaultEncoder({ poolSize: 1 });
  const decode = createDefaultDecoder({ poolSize: 1 });
  let recompressedBytes: Uint8Array;
  try {
    recompressedBytes = await write(sf3SoundFont, { encode, decode });
  } finally {
    encode.dispose?.();
    decode.dispose?.();
  }

  assert(recompressedBytes.byteLength > 0);

  const reparsed = parse(recompressedBytes);
  assertEquals(reparsed.presetHeaders.length, 1);
  assertEquals(reparsed.sampleHeaders.length, 1);
  assertEquals(reparsed.samples[0].type, "compressed");
});
