import {
  analyzeGuitarTuning,
  calculateCents,
  detectPitchYin,
} from '../pitchDetection';
import { PcmSlidingWindow, PitchStabilizer } from '../pitchStabilizer';
import { STANDARD_GUITAR_STRINGS } from '../../constants/guitarStrings';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

/**
 * Synthesizes an acoustic guitar string signal where harmonics (2f, 3f, 4f)
 * are stronger than the fundamental (common on 6E and 5A via phone microphones).
 */
function synthesizeAcousticGuitar(
  frequencyHz: number,
  sampleRate: number = 44100,
  numSamples: number = 4096
): Float32Array {
  const buffer = new Float32Array(numSamples);
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    buffer[i] =
      0.08 *
      (0.45 * Math.sin(2 * Math.PI * frequencyHz * t) +
        0.95 * Math.sin(2 * Math.PI * frequencyHz * 2 * t) +
        0.55 * Math.sin(2 * Math.PI * frequencyHz * 3 * t) +
        0.25 * Math.sin(2 * Math.PI * frequencyHz * 4 * t));
  }
  return buffer;
}

function runTests(): void {
  // 1. All 6 standard acoustic guitar strings with strong harmonics
  const sampleRate = 44100;
  for (const guitarString of STANDARD_GUITAR_STRINGS) {
    const samples = synthesizeAcousticGuitar(guitarString.frequency, sampleRate);
    const result = detectPitchYin(samples, sampleRate);
    assert(result !== null, `Expected pitch detection for ${guitarString.id}`);
    const errorCents = Math.abs(
      calculateCents(result.frequency, guitarString.frequency)
    );
    assert(
      errorCents < 1.0,
      `Expected < 1 cent error on ${guitarString.id} (${guitarString.frequency} Hz), got ${result.frequency.toFixed(3)} Hz (${errorCents.toFixed(2)} cents)`
    );
  }

  // 2. Silence / low background noise below RMS gate returns null
  const silent = new Float32Array(4096).fill(0.0005);
  assert(
    detectPitchYin(silent, 44100) === null,
    'Expected null for background silence below RMS threshold'
  );

  // 3. Automatic (Chromatic) mode identifies exact chromatic notes like 3C, 3G#, 2A, 3B
  const c3Freq = 130.8128; // 3C exact
  const c3Analysis = analyzeGuitarTuning({
    frequency: c3Freq,
    confidence: 0.97,
    rms: 0.08,
  });
  assert(c3Analysis.mode === 'chromatic', 'Expected chromatic mode by default');
  assert(c3Analysis.note === 'C' && c3Analysis.octave === 3, 'Expected 3C');
  assert(c3Analysis.status === 'in-tune', 'Expected 3C in-tune in chromatic mode');
  assert(c3Analysis.targetString === null, '3C is not a standard open string');

  const gSharp3FlatFreq = 207.6523 * Math.pow(2, -18 / 1200); // 3G# -18 cents
  const gSharpAnalysis = analyzeGuitarTuning({
    frequency: gSharp3FlatFreq,
    confidence: 0.96,
    rms: 0.08,
  });
  assert(gSharpAnalysis.note === 'G#' && gSharpAnalysis.octave === 3, 'Expected 3G#');
  assert(gSharpAnalysis.status === 'flat', 'Expected flat status at -18 cents');

  const inTune5AFreq = 110.0 * Math.pow(2, 2 / 1200);
  const inTune5A = analyzeGuitarTuning({
    frequency: inTune5AFreq,
    confidence: 0.98,
    rms: 0.09,
  });
  assert(inTune5A.note === 'A' && inTune5A.octave === 2, 'Expected 2A in chromatic mode');
  assert(inTune5A.targetString === null, 'Chromatic mode does not guess standard strings');
  assert(inTune5A.status === 'in-tune', 'Expected in-tune status at +2 cents');

  // 4. Manual mode keeps locked string even when frequency is closer to another string
  const string6E = STANDARD_GUITAR_STRINGS[0];
  const manualAnalysis = analyzeGuitarTuning(
    { frequency: 105, confidence: 0.95, rms: 0.08 },
    string6E
  );
  assert(manualAnalysis.mode === 'manual', 'Expected manual mode');
  assert(
    manualAnalysis.targetString?.id === '6E',
    'Expected manual mode to stay locked on 6E'
  );
  assert(manualAnalysis.status === 'sharp', 'Expected sharp status when 6E is at 105 Hz');
  assert(manualAnalysis.cents > 400, 'Expected > +400 cents');

  // 5. Configurable A4 reference pitch (e.g. 432 Hz)
  const a2At432 = 108.0; // 432 / 4 = 108 Hz
  const chromatic432 = analyzeGuitarTuning(
    { frequency: a2At432, confidence: 0.98, rms: 0.08 },
    null,
    432
  );
  assert(
    chromatic432.note === 'A' && chromatic432.octave === 2 && chromatic432.status === 'in-tune',
    'Expected 108 Hz to be in-tune 2A when A4 = 432 Hz'
  );
  const manual5A432 = analyzeGuitarTuning(
    { frequency: a2At432, confidence: 0.98, rms: 0.08 },
    STANDARD_GUITAR_STRINGS[1],
    432
  );
  assert(
    manual5A432.status === 'in-tune' && Math.abs(manual5A432.targetFrequency - 108.0) < 0.01,
    'Expected manual 5A target to scale to 108 Hz when A4 = 432 Hz'
  );

  // 6. PcmSlidingWindow & PitchStabilizer
  const win = new PcmSlidingWindow(1024, 512);
  let windowsEmitted = 0;
  const getCount = (): number => windowsEmitted;
  const chunk = new Float32Array(512).fill(0.1);
  win.push(chunk, () => {
    windowsEmitted++;
  });
  assert(getCount() === 0, 'Expected 0 windows before full windowSize');
  win.push(chunk, () => {
    windowsEmitted++;
  });
  assert(getCount() === 1, 'Expected 1 window once 1024 samples collected');

  const stabilizer = new PitchStabilizer(0.5);
  stabilizer.update(110.0);
  stabilizer.update(110.0);
  // Single-frame transient spike at 114 Hz is completely rejected by 3-point median
  const afterSpike = stabilizer.update(114.0);
  assert(
    Math.abs(afterSpike - 110.0) < 0.01,
    `Expected median filter to reject single-frame spike, got ${afterSpike}`
  );

  console.log('✓ All 5 acoustic guitar DSP test suites passed (< 1 cent error across 6E..1E)!');
}

runTests();
