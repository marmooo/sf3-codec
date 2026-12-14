import { build, emptyDir } from "@deno/dnt";

await emptyDir("./npm");

await build({
  entryPoints: [
    "./src/mod.ts",
    { name: "./encoder", path: "./src/encoder.ts" },
    { name: "./decoder", path: "./src/decoder.ts" },
    // Emitted (not part of the public API) so the default encoder can spawn
    // it under Node after dnt.
    "./src/_wasm-encoder-worker.ts",
  ],
  outDir: "./npm",
  compilerOptions: {
    lib: ["ESNext"],
  },
  shims: {
    deno: true,
  },
  package: {
    name: "@marmooo/sf3-codec",
    version: "0.0.3",
    description: "Vorbis encoder/decoder for SF3 SoundFont samples.",
    license: "MIT",
    repository: {
      type: "git",
      url: "git+https://github.com/marmooo/sf3-codec.git",
    },
    bugs: {
      url: "https://github.com/marmooo/sf3-codec/issues",
    },
    // Every module here only defines functions/classes at the top level
    // (encode/decode workers spawn lazily, inside createDefault*()) README.md safe
    // for bundlers to tree-shake, e.g. dropping createDefaultDecoder (and its
    // @wasm-audio-decoders/ogg-vorbis dependency) for encode-only consumers.
    sideEffects: false,
  },
  postBuild() {
    Deno.copyFileSync("LICENSE", "npm/LICENSE");
    Deno.copyFileSync("README.md", "npm/README.md");
    Deno.writeTextFileSync(
      "npm/.npmignore",
      "/esm/fixtures/\n/script/fixtures/\n",
      { append: true },
    );
  },
});
