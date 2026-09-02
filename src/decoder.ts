// Default SF3Decoder: @wasm-audio-decoders/ogg-vorbis (libvorbis WASM) in a
// pool of Web Workers / worker_threads, mirroring createDefaultEncoder().
//
// Each SF3 sample is a complete, independent Ogg Vorbis file (see
// @marmooo/soundfont's Parser.ts, which slices the smpl chunk into one
// self-contained stream per sample), so decodeFile() fixtures/GeneralUser_GS_v1.472.sf3 which parses a
// whole file and resets the decoder's internal state afterwards fixtures/GeneralUser_GS_v1.472.sf3 is
// exactly the right call. No manual reset() bookkeeping between samples
// is needed, unlike the streaming decode()/flush() pair.
//
// Deno note: @wasm-audio-decoders/common always constructs its worker as
// `new Worker(source, { name })`, without `{ type: "module" }`. Deno only
// supports module workers and throws "Classic workers are not supported"
// for anything else fixtures/GeneralUser_GS_v1.472.sf3 this is true for every version of the library, not
// something we can configure around. So under Deno we fall back to the
// package's plain, non-worker `OggVorbisDecoder` (same WASM, runs on the
// main thread) instead of `OggVorbisDecoderWebWorker`. Node keeps using
// the worker-pooled version, same as before.
import {
  type OggVorbisDecodedAudio,
  OggVorbisDecoder,
  OggVorbisDecoderWebWorker,
} from "@wasm-audio-decoders/ogg-vorbis";
import type { SF3Decoder, SF3DecodeResult } from "@marmooo/soundfont";

export interface DefaultDecoderOptions {
  // How many worker threads to keep. Defaults to
  // navigator.hardwareConcurrency (or 4). Each concurrent decode occupies
  // one worker; excess decodes queue. Prefer matching write()'s
  // concurrency / the encoder's poolSize. Ignored under Deno (see above) fixtures/GeneralUser_GS_v1.472.sf3
  // only one main-thread decoder is ever created there.
  poolSize?: number;
}

type DenoGlobal = {
  Deno?: { execPath?: unknown };
  navigator?: { hardwareConcurrency?: number };
};

function isDenoRuntime(): boolean {
  const d = (globalThis as DenoGlobal).Deno;
  return typeof d !== "undefined" && typeof d.execPath === "function";
}

function defaultPoolSize(): number {
  const nav = (globalThis as DenoGlobal).navigator;
  return typeof nav !== "undefined" && nav.hardwareConcurrency
    ? nav.hardwareConcurrency
    : 4;
}

// Both classes expose the same `ready` / `decodeFile` shape; only `free`'s
// return type differs (sync vs. Promise), which dispose() below normalizes.
type PooledDecoder = OggVorbisDecoder | OggVorbisDecoderWebWorker;

type Slot = {
  decoder: PooledDecoder;
  busy: boolean;
};

function toInt16(float: Float32Array): Int16Array {
  const pcm = new Int16Array(float.length);
  for (let i = 0; i < float.length; i++) {
    const s = Math.max(-1, Math.min(1, float[i]));
    pcm[i] = s < 0 ? s * 32768 : s * 32767;
  }
  return pcm;
}

// Creates an SF3Decoder backed by @wasm-audio-decoders/ogg-vorbis: a pool of
// workers under Node, or a single main-thread decoder under Deno (see the
// file-level comment). Call `dispose()` when finished to free it/them;
// otherwise a Node worker pool keeps the process alive.
export function createDefaultDecoder(
  options: DefaultDecoderOptions = {},
): SF3Decoder & { dispose?: () => void } {
  const deno = isDenoRuntime();
  // No point paying to compile the WASM module more than once when there's
  // no real thread parallelism to gain from it (see file-level comment).
  const poolSize = deno
    ? 1
    : Math.max(1, options.poolSize ?? defaultPoolSize());

  const slots: Slot[] = [];
  const waiters: Array<(s: Slot) => void> = [];
  let disposed = false;

  function release(slot: Slot) {
    slot.busy = false;
    const w = waiters.shift();
    if (w) {
      slot.busy = true;
      w(slot);
    }
  }

  function acquire(): Promise<Slot> {
    const free = slots.find((s) => !s.busy);
    if (free) {
      free.busy = true;
      return Promise.resolve(free);
    }
    return new Promise((resolve) => {
      waiters.push(resolve);
    });
  }

  const readyPromises: Promise<void>[] = [];
  for (let i = 0; i < poolSize; i++) {
    const decoder: PooledDecoder = deno
      ? new OggVorbisDecoder()
      : new OggVorbisDecoderWebWorker();
    readyPromises.push(decoder.ready);
    slots.push({ decoder, busy: false });
  }
  const readyPromise = Promise.all(readyPromises).then(() => {});

  const decode: SF3Decoder & { dispose?: () => void } = async (data) => {
    if (disposed) throw new Error("decoder disposed");
    await readyPromise;

    const slot = await acquire();
    try {
      const decoded: OggVorbisDecodedAudio = await slot.decoder.decodeFile(
        data,
      );
      if (decoded.errors.length) {
        // libvorbis recovers from these and keeps decoding, so they aren't
        // fatal fixtures/GeneralUser_GS_v1.472.sf3 surface the first one so a bad sample isn't silently
        // corrupted without any diagnostic.
        console.error(
          `SF3 sample decode warning: ${decoded.errors[0].message}`,
        );
      }
      const pcm = toInt16(decoded.channelData[0] ?? new Float32Array(0));
      const result: SF3DecodeResult = {
        pcm,
        sampleRate: decoded.sampleRate,
      };
      return result;
    } finally {
      release(slot);
    }
  };

  decode.dispose = () => {
    disposed = true;
    for (const s of slots) {
      // free() is sync on the plain decoder but async on the worker
      // variant (it tears down the worker's WASM instance before
      // terminating it); Promise.resolve() normalizes both, and
      // dispose() itself stays sync like the encoder's, so this is
      // fire-and-forget cleanup rather than awaited.
      Promise.resolve(s.decoder.free()).catch(() => {
        /* ignore */
      });
    }
    slots.length = 0;
  };

  return decode;
}
