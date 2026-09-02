import { assertEquals } from "@std/assert";
import { parse, write } from "@marmooo/soundfont";
import { makeTestSoundFont } from "./fixtures.ts";

// Isolates "is the fixture itself valid?" from the codec tests below - if
// this fails, the problem is in fixtures.ts, not in the encoder/decoder.
Deno.test("makeTestSoundFont() round-trips through write()/parse() (SF2, no codec)", async () => {
  const soundFont = makeTestSoundFont();
  const bytes = await write(soundFont);
  assertEquals(bytes.length > 0, true);

  const parsed = parse(bytes);
  assertEquals(parsed.presetHeaders.length, 1);
  assertEquals(
    parsed.presetHeaders[0].presetName.replace(/\0+$/, ""),
    "Test Sine",
  );
  assertEquals(parsed.sampleHeaders.length, 1);
  assertEquals(parsed.samples[0].type, "pcm16");
  assertEquals(parsed.sampleHeaders[0].sampleRate, 44100);
});
