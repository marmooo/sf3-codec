import { assert, assertEquals, assertRejects } from "@std/assert";
import { createDefaultEncoder } from "../src/encoder.ts";
import { createDefaultDecoder } from "../src/decoder.ts";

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

// encode()/decode() may return either the raw value, or a *Result object if
// the codec resampled - normalize to plain values for these tests, which
// don't care about resampling.
function oggBytes(result: Uint8Array | { data: Uint8Array }): Uint8Array {
  return result instanceof Uint8Array ? result : result.data;
}
function pcmResult(
  result: Int16Array | { pcm: Int16Array; sampleRate?: number },
): { pcm: Int16Array; sampleRate?: number } {
  return result instanceof Int16Array ? { pcm: result } : result;
}

// The direct regression test for the Deno "Classic workers are not
// supported" bug: createDefaultDecoder() previously always constructed an
// OggVorbisDecoderWebWorker, which @wasm-audio-decoders/common builds
// without {type: "module"} - something only Deno's Worker rejects outright.
// Node/browsers never surfaced it, so this needs to run under `deno test`
// specifically to mean anything.
Deno.test("createDefaultDecoder() decodes real Ogg Vorbis data under the current runtime", async () => {
  const encode = createDefaultEncoder({ poolSize: 1 });
  const decode = createDefaultDecoder({ poolSize: 1 });
  try {
    const sampleRate = 44100;
    const pcm = sineInt16(440, sampleRate, 0.05);
    const ogg = oggBytes(await encode(pcm, sampleRate));

    const decoded = pcmResult(await decode(ogg));

    assertEquals(decoded.sampleRate ?? sampleRate, sampleRate);
    assert(decoded.pcm instanceof Int16Array);
    // Vorbis adds a small amount of encoder priming/padding, so an exact
    // frame count isn't guaranteed - just check it's in the right ballpark
    // rather than wildly truncated or empty.
    assert(decoded.pcm.length > 0);
    assert(
      Math.abs(decoded.pcm.length - pcm.length) < sampleRate, // < 1s slack
      `decoded ${decoded.pcm.length} frames, expected close to ${pcm.length}`,
    );
  } finally {
    encode.dispose?.();
    decode.dispose?.();
  }
});

Deno.test("createDefaultDecoder() rejects further decodes after dispose()", async () => {
  const encode = createDefaultEncoder({ poolSize: 1 });
  const decode = createDefaultDecoder({ poolSize: 1 });
  const pcm = sineInt16(440, 44100, 0.01);
  let ogg: Uint8Array;
  try {
    ogg = oggBytes(await encode(pcm, 44100));
  } finally {
    encode.dispose?.();
  }
  // Warm up the pool so dispose() has something real to tear down.
  await decode(ogg);
  decode.dispose?.();
  await assertRejects(() => Promise.resolve(decode(ogg)));
});
