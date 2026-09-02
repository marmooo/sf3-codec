import { assert, assertEquals, assertRejects } from "@std/assert";
import { createDefaultEncoder } from "../src/encoder.ts";

function sineInt16(
  frequency: number,
  sampleRate: number,
  seconds: number,
): Int16Array {
  const frameCount = Math.round(sampleRate * seconds);
  const pcm = new Int16Array(frameCount);
  for (let i = 0; i < frameCount; i++) {
    pcm[i] = Math.round(
      Math.sin((2 * Math.PI * frequency * i) / sampleRate) * 0.5 * 32767,
    );
  }
  return pcm;
}

// encode() may return either the raw Ogg bytes, or an SF3EncodeResult if
// the encoder resampled - normalize to plain bytes for these tests, which
// don't care about resampling.
function oggBytes(result: Uint8Array | { data: Uint8Array }): Uint8Array {
  return result instanceof Uint8Array ? result : result.data;
}

Deno.test("createDefaultEncoder() produces a well-formed Ogg stream", async () => {
  const encode = createDefaultEncoder({ poolSize: 1 });
  try {
    const pcm = sineInt16(440, 44100, 0.05);
    const ogg = oggBytes(await encode(pcm, 44100));

    assert(ogg instanceof Uint8Array);
    assert(ogg.byteLength > 0);
    // "OggS" capture pattern - every Ogg stream starts with this.
    assertEquals(
      String.fromCharCode(...ogg.subarray(0, 4)),
      "OggS",
    );
  } finally {
    encode.dispose?.();
  }
});

Deno.test("createDefaultEncoder() runs multiple encodes concurrently across its pool", async () => {
  const encode = createDefaultEncoder({ poolSize: 2 });
  try {
    const pcm = sineInt16(440, 44100, 0.02);
    const results = await Promise.all([
      encode(pcm, 44100),
      encode(pcm, 44100),
      encode(pcm, 44100),
    ]);
    for (const result of results) {
      assert(oggBytes(result).byteLength > 0);
    }
  } finally {
    encode.dispose?.();
  }
});

Deno.test("createDefaultEncoder() rejects further encodes after dispose()", async () => {
  const encode = createDefaultEncoder({ poolSize: 1 });
  const pcm = sineInt16(440, 44100, 0.01);
  // Warm up the pool so dispose() has something real to tear down.
  await encode(pcm, 44100);
  encode.dispose?.();
  await assertRejects(() => Promise.resolve(encode(pcm, 44100)));
});
