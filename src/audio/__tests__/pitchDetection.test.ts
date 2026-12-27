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

  // 3. Automatic mode picks closest string and classifies flat / sharp / in-tune
  const flatFreq = 82.4069 * Math.pow(2, -20 / 1200);
  const flatAnalysis = analyzeGuitarTuning({
    frequency: flatFreq,
    confidence: 0.96,
    rms: 0.08,
  });
  assert(flatAnalysis.targetString.id === '6E', 'Expected 6E in auto mode');
  assert(flatAnalysis.status === 'flat', 'Expected flat status at -20 cents');
  assert(Math.abs(flatAnalysis.cents - -20) < 0.1, 'Expected -20 cents');

  const inTuneFreq = 110.0 * Math.pow(2, 2 / 1200);
  const inTuneAnalysis = analyzeGuitarTuning({
    frequency: inTuneFreq,
    confidence: 0.98,
    rms: 0.09,
  });
  assert(inTuneAnalysis.targetString.id === '5A', 'Expected 5A in auto mode');
  assert(inTuneAnalysis.status === 'in-tune', 'Expected in-tune status at +2 cents');

  // 4. Manual mode keeps locked string even when frequency is closer to another string
  const string6E = STANDARD_GUITAR_STRINGS[0];
  const manualAnalysis = analyzeGuitarTuning(
    { frequency: 105, confidence: 0.95, rms: 0.08 },
    string6E
  );
  assert(
    manualAnalysis.targetString.id === '6E',
    'Expected manual mode to stay locked on 6E'
  );
  assert(manualAnalysis.status === 'sharp', 'Expected sharp status when 6E is at 105 Hz');
  assert(manualAnalysis.cents > 400, 'Expected > +400 cents');

  // 5. PcmSlidingWindow & PitchStabilizer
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
