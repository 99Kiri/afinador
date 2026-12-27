import {
  CHROMATIC_NOTES,
  GuitarStringInfo,
  IN_TUNE_THRESHOLD_CENTS,
  STANDARD_GUITAR_STRINGS,
} from '../constants/guitarStrings';

export interface PitchDetectionResult {
  /** Detected fundamental frequency in Hz */
  frequency: number;
  /** YIN confidence / clarity score from 0 to 1 */
  confidence: number;
  /** Signal RMS amplitude (0 to 1) */
  rms: number;
}

export type TuningStatus = 'flat' | 'sharp' | 'in-tune';

export interface TuningAnalysis {
  /** Raw detected frequency in Hz */
  frequency: number;
  /** 'chromatic' in Automatic mode (like Seiko SAT800), 'manual' when locked to a specific string */
  mode: 'chromatic' | 'manual';
  /** Target note letter (e.g. 'G#', 'A', 'E') */
  note: string;
  /** Spanish solfege of target note (e.g. 'Sol#', 'La', 'Mi') */
  solfege: string;
  /** Scientific octave of target note (e.g. 2, 3, 4) */
  octave: number;
  /** Ideal frequency in Hz of the target note or locked string */
  targetFrequency: number;
  /** Locked guitar string in manual mode, or matching standard guitar string if within 40 cents */
  targetString: GuitarStringInfo | null;
  /** Difference in cents relative to targetFrequency (negative = flat/baja, positive = sharp/alta) */
  cents: number;
  /** Clamped cents in [-50, 50] for the visual gauge needle */
  clampedCents: number;
  /** Nearest chromatic note currently sounding */
  chromaticNote: string;
  /** Spanish solfege of nearest chromatic note */
  chromaticSolfege: string;
  /** Scientific octave of nearest chromatic note */
  chromaticOctave: number;
  /** Tuning direction status */
  status: TuningStatus;
  /** Confidence from 0 to 1 */
  confidence: number;
  /** Signal RMS level */
  rms: number;
}

export interface YinOptions {
  /** Minimum detectable frequency in Hz (default 50 Hz, covers slack 6E string) */
  minFrequency?: number;
  /** Maximum detectable frequency in Hz (default 600 Hz, covers tight 1E string & upper range) */
  maxFrequency?: number;
  /** YIN CMNDF threshold (default 0.15) */
  yinThreshold?: number;
  /** Minimum RMS amplitude gate to reject background silence (default 0.008) */
  rmsThreshold?: number;
}

/**
 * Computes RMS amplitude of a normalized PCM float buffer [-1, 1].
 */
export function computeRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSquares = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    sumSquares += s * s;
  }
  return Math.sqrt(sumSquares / samples.length);
}

/**
 * Detects fundamental pitch using the YIN algorithm (De Cheveigné & Kawahara, 2002).
 * Particularly effective for acoustic guitars where 6E (82.4 Hz) and 5A (110 Hz)
 * often have stronger 2nd/3rd harmonics than the fundamental on phone microphones.
 */
export function detectPitchYin(
  inputSamples: Float32Array,
  sampleRate: number,
  options: YinOptions = {}
): PitchDetectionResult | null {
  const {
    minFrequency = 50,
    maxFrequency = 600,
    yinThreshold = 0.15,
    rmsThreshold = 0.008,
  } = options;

  const n = inputSamples.length;
  if (n < 512 || sampleRate <= 0) {
    return null;
  }

  const rms = computeRms(inputSamples);
  if (rms < rmsThreshold) {
    return null;
  }

  // Remove DC offset so low-frequency drift does not bias difference function
  let mean = 0;
  for (let i = 0; i < n; i++) {
    mean += inputSamples[i];
  }
  mean /= n;

  const samples = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    samples[i] = inputSamples[i] - mean;
  }

  const halfBuffer = Math.floor(n / 2);
  const minTau = Math.max(2, Math.floor(sampleRate / maxFrequency));
  const maxTau = Math.min(halfBuffer - 1, Math.ceil(sampleRate / minFrequency));

  if (minTau >= maxTau) {
    return null;
  }

  const yinBuffer = new Float32Array(maxTau + 1);
  yinBuffer[0] = 1;

  // Step 1 & 2: Difference function d(tau) and Cumulative Mean Normalized Difference Function d'(tau)
  let runningSum = 0;
  for (let tau = 1; tau <= maxTau; tau++) {
    let diffSum = 0;
    const limit = n - maxTau;
    for (let i = 0; i < limit; i++) {
      const delta = samples[i] - samples[i + tau];
      diffSum += delta * delta;
    }
    runningSum += diffSum;
    yinBuffer[tau] = runningSum > 0 ? (diffSum * tau) / runningSum : 1;
  }

  // Step 3: Absolute threshold — pick the first local minimum below yinThreshold
  let tauEstimate = -1;
  for (let tau = minTau; tau <= maxTau; tau++) {
    if (yinBuffer[tau] < yinThreshold) {
      while (tau + 1 <= maxTau && yinBuffer[tau + 1] < yinBuffer[tau]) {
        tau++;
      }
      tauEstimate = tau;
      break;
    }
  }

  // Fallback: global minimum within [minTau, maxTau] if reasonably periodic
  if (tauEstimate === -1) {
    let minVal = Infinity;
    let minIdx = -1;
    for (let tau = minTau; tau <= maxTau; tau++) {
      if (yinBuffer[tau] < minVal) {
        minVal = yinBuffer[tau];
        minIdx = tau;
      }
    }
    if (minIdx !== -1 && minVal < 0.32) {
      tauEstimate = minIdx;
    } else {
      return null;
    }
  }

  const confidence = Math.max(0, Math.min(1, 1 - yinBuffer[tauEstimate]));
  if (confidence < 0.65) {
    return null;
  }

  // Step 4: Parabolic interpolation around tauEstimate for sub-sample precision
  let betterTau = tauEstimate;
  if (tauEstimate > 1 && tauEstimate < maxTau) {
    const s0 = yinBuffer[tauEstimate - 1];
    const s1 = yinBuffer[tauEstimate];
    const s2 = yinBuffer[tauEstimate + 1];
    const denominator = 2 * (2 * s1 - s2 - s0);
    if (Math.abs(denominator) > 1e-9) {
      const adjustment = (s2 - s0) / denominator;
      if (Math.abs(adjustment) < 1) {
        betterTau = tauEstimate + adjustment;
      }
    }
  }

  const frequency = sampleRate / betterTau;
  if (frequency < minFrequency || frequency > maxFrequency || !Number.isFinite(frequency)) {
    return null;
  }

  return {
    frequency,
    confidence,
    rms,
  };
}

/**
 * Calculates difference in cents between detected frequency and target frequency.
 * 100 cents = 1 semitone, 1200 cents = 1 octave.
 */
export function calculateCents(frequency: number, targetFrequency: number): number {
  return 1200 * Math.log2(frequency / targetFrequency);
}

/**
 * Finds the closest standard guitar string (in logarithmic/cents distance) to a given frequency.
 */
export function findClosestGuitarString(
  frequency: number,
  strings: GuitarStringInfo[] = STANDARD_GUITAR_STRINGS
): GuitarStringInfo {
  let closest = strings[0];
  let minAbsCents = Infinity;

  for (const str of strings) {
    const absCents = Math.abs(calculateCents(frequency, str.frequency));
    if (absCents < minAbsCents) {
      minAbsCents = absCents;
      closest = str;
    }
  }

  return closest;
}

/**
 * Identifies the nearest chromatic note (A4 = 440 Hz) and its exact equal-temperament frequency.
 */
export function getChromaticNote(frequency: number, a4: number = 440): {
  note: string;
  solfege: string;
  octave: number;
  midi: number;
  targetFrequency: number;
} {
  const midiExact = 69 + 12 * Math.log2(frequency / a4);
  const midi = Math.round(midiExact);
  const noteIndex = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  const entry = CHROMATIC_NOTES[noteIndex];
  const targetFrequency = a4 * Math.pow(2, (midi - 69) / 12);
  return {
    note: entry.note,
    solfege: entry.solfege,
    octave,
    midi,
    targetFrequency,
  };
}

/**
 * Converts a detected pitch into a complete tuning analysis:
 * - Automatic ('chromatic') mode: behaves like a chromatic tuner (Seiko SAT800),
 *   evaluating cents against the nearest chromatic note (A4 = 440 Hz).
 * - Manual ('manual') mode: evaluates cents against the user's locked guitar string.
 */
export function analyzeGuitarTuning(
  detection: PitchDetectionResult,
  lockedString: GuitarStringInfo | null = null
): TuningAnalysis {
  const chromatic = getChromaticNote(detection.frequency);

  let note: string;
  let solfege: string;
  let octave: number;
  let targetFrequency: number;
  let targetString: GuitarStringInfo | null;
  let mode: 'chromatic' | 'manual';

  if (lockedString) {
    mode = 'manual';
    note = lockedString.note;
    solfege = lockedString.solfege;
    octave = lockedString.octave;
    targetFrequency = lockedString.frequency;
    targetString = lockedString;
  } else {
    mode = 'chromatic';
    note = chromatic.note;
    solfege = chromatic.solfege;
    octave = chromatic.octave;
    targetFrequency = chromatic.targetFrequency;

    // Highlight matching standard string on the headstock only if within ±45 cents
    const closestString = findClosestGuitarString(detection.frequency);
    const distFromString = Math.abs(
      calculateCents(detection.frequency, closestString.frequency)
    );
    targetString = distFromString <= 45 ? closestString : null;
  }

  const cents = calculateCents(detection.frequency, targetFrequency);
  const clampedCents = Math.max(-50, Math.min(50, cents));

  let status: TuningStatus = 'in-tune';
  if (cents < -IN_TUNE_THRESHOLD_CENTS) {
    status = 'flat';
  } else if (cents > IN_TUNE_THRESHOLD_CENTS) {
    status = 'sharp';
  }

  return {
    frequency: detection.frequency,
    mode,
    note,
    solfege,
    octave,
    targetFrequency,
    targetString,
    cents,
    clampedCents,
    chromaticNote: chromatic.note,
    chromaticSolfege: chromatic.solfege,
    chromaticOctave: chromatic.octave,
    status,
    confidence: detection.confidence,
    rms: detection.rms,
  };
}
