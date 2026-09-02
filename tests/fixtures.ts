// Builds the smallest SoundFont that's still structurally valid: one mono
// sample (a short sine wave), one instrument zone that plays it across the
// whole keyboard, one preset that points at that instrument. Every field
// here is checked against @marmooo/soundfont's Writer.ts, in particular:
//
//   - presetHeaders / instruments / sampleHeaders do NOT need a manually
//     appended terminal ("EOP"/"EOI"/"EOS") record fixtures/GeneralUser_GS_v1.472.sf3 write() strips any
//     existing one and always appends its own (see writePhdr/writeInst/
//     writeShdr's use of stripEnd()).
//   - presetGenerators / instrumentGenerators likewise get their terminal
//     record normalized automatically by writeGen().
//   - presetModulators / instrumentModulators do NOT get this treatment
//     (writeMod() has no stripEnd/append step) fixtures/GeneralUser_GS_v1.472.sf3 the terminal all-zero
//     record must be included explicitly, which is why ModulatorList.end()
//     appears below even though there are no real modulators.
//   - presetZone / instrumentZone (the pbag/ibag arrays) are written
//     exactly as given (writeBag() has no auto-terminal logic either), so
//     the closing bag whose generatorIndex/modulatorIndex point past the
//     real entries must be included explicitly.
//
// samplingData is unused by write() (only relevant to the parse path), so
// an empty placeholder is fine here.
import {
  AudioData,
  Bag,
  GeneratorList,
  Info,
  Instrument,
  ModulatorList,
  PresetHeader,
  RangeValue,
  SampleHeader,
  SoundFont,
  VersionTag,
} from "@marmooo/soundfont";

export interface TestSoundFontOptions {
  // Sine frequency in Hz. Default 440 (A4).
  frequency?: number;
  // Sample rate in Hz. Default 44100.
  sampleRate?: number;
  // Sample length in seconds. Default 0.05s (2205 frames @ 44100Hz) - long
  // enough to be a well-formed Ogg Vorbis stream once encoded, short
  // enough to keep fixtures/tests fast.
  durationSeconds?: number;
}

// Builds a fresh SoundFont object (SF2-shaped: samples are "pcm16") in
// memory. Pass this straight to write() (no encode) for SF2 bytes, or to
// write() with an SF3Encoder for SF3 bytes.
export function makeTestSoundFont(
  options: TestSoundFontOptions = {},
): SoundFont {
  const sampleRate = options.sampleRate ?? 44100;
  const frequency = options.frequency ?? 440;
  const durationSeconds = options.durationSeconds ?? 0.05;
  const frameCount = Math.round(sampleRate * durationSeconds);

  const pcm = new Int16Array(frameCount);
  for (let i = 0; i < frameCount; i++) {
    pcm[i] = Math.round(
      Math.sin((2 * Math.PI * frequency * i) / sampleRate) * 0.5 * 32767,
    );
  }
  const sampleBytes = new Uint8Array(pcm.buffer);

  const sampleHeader = new SampleHeader(
    "sine",
    0,
    frameCount,
    0,
    frameCount,
    sampleRate,
    69, // originalPitch: A4
    0, // pitchCorrection
    0, // sampleLink: none (mono)
    1, // sampleType: monoSample
  );

  const instrument = new Instrument();
  instrument.instrumentName = "sine instrument";
  instrument.instrumentBagIndex = 0;

  const instrumentGenerators = [
    new GeneratorList(43, new RangeValue(0, 127)), // keyRange: whole keyboard
    new GeneratorList(53, 0), // sampleID: sample index 0. Must be last.
  ];
  const instrumentZone = [
    new Bag(0, 0), // zone 0: generators [0,2), modulators [0,0)
    new Bag(instrumentGenerators.length, 0), // terminal
  ];
  const instrumentModulators = [ModulatorList.end()];

  const presetGenerators = [
    new GeneratorList(41, 0), // instrument: instrument index 0. Must be last.
  ];
  const presetZone = [
    new Bag(0, 0), // zone 0: generators [0,1), modulators [0,0)
    new Bag(presetGenerators.length, 0), // terminal
  ];
  const presetModulators = [ModulatorList.end()];

  const presetHeader = new PresetHeader(
    "Test Sine",
    0, // preset #
    0, // bank
    0, // presetBagIndex: points at presetZone[0]
    0, // library
    0, // genre
    0, // morphology
  );

  const info = new Info(
    null, // comment
    null, // copyright
    null, // creationDate
    null, // engineer
    "TestSoundFont", // name
    null, // product
    null, // software
    new VersionTag(2, 1),
    "EMU8000", // soundEngine
    null, // romName
    null, // romVersion
  );

  return new SoundFont({
    presetHeaders: [presetHeader],
    presetZone,
    presetModulators,
    presetGenerators,
    instruments: [instrument],
    instrumentZone,
    instrumentModulators,
    instrumentGenerators,
    sampleHeaders: [sampleHeader],
    samples: [new AudioData("pcm16", sampleHeader, sampleBytes)],
    samplingData: { offsetMSB: 0, offsetLSB: undefined },
    info,
  });
}
