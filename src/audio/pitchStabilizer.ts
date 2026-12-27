/**
 * Ring buffer that accumulates variable-sized incoming PCM chunks (e.g. 256, 512, 1024 frames)
 * into fixed-size overlapping analysis windows (e.g. 4096 samples every 1536 hop samples)
 * for low-latency, high-resolution YIN pitch detection down to 50 Hz.
 */
export class PcmSlidingWindow {
  private readonly buffer: Float32Array;
  private readonly windowSize: number;
  private readonly hopSize: number;
  private samplesSinceLastHop = 0;
  private totalWritten = 0;

  constructor(windowSize: number = 4096, hopSize: number = 1536) {
    this.windowSize = windowSize;
    this.hopSize = hopSize;
    this.buffer = new Float32Array(windowSize);
  }

  reset(): void {
    this.buffer.fill(0);
    this.samplesSinceLastHop = 0;
    this.totalWritten = 0;
  }

  /**
   * Appends mono float32 samples and invokes `onWindow` whenever `hopSize` new samples
   * have arrived and at least `windowSize` samples have been collected.
   */
  push(monoSamples: Float32Array, onWindow: (window: Float32Array) => void): void {
    const len = monoSamples.length;
    if (len === 0) return;

    if (len >= this.windowSize) {
      // Copy the latest windowSize samples directly
      this.buffer.set(monoSamples.subarray(len - this.windowSize));
      this.totalWritten += len;
      this.samplesSinceLastHop = 0;
      onWindow(this.buffer);
      return;
    }

    // Shift existing samples left by len and append new samples at the tail
    this.buffer.copyWithin(0, len);
    this.buffer.set(monoSamples, this.windowSize - len);
    this.totalWritten += len;
    this.samplesSinceLastHop += len;

    if (this.totalWritten >= this.windowSize && this.samplesSinceLastHop >= this.hopSize) {
      this.samplesSinceLastHop = 0;
      onWindow(this.buffer);
    }
  }
}

/**
 * Stabilizes raw frame-by-frame frequency detections using a 3-point median filter
 * (to reject pluck attack transients) followed by an exponential moving average (EMA)
 * that resets cleanly when the player switches to a different string.
 */
export class PitchStabilizer {
  private readonly recentFrequencies: number[] = [];
  private smoothedFrequency: number | null = null;
  private readonly historySize = 3;
  private readonly alpha: number;

  constructor(alpha: number = 0.38) {
    this.alpha = alpha;
  }

  reset(): void {
    this.recentFrequencies.length = 0;
    this.smoothedFrequency = null;
  }

  update(rawFrequency: number): number {
    // If frequency jumps by more than 2.5 semitones (~15.5%), the user likely plucked a different string
    if (
      this.smoothedFrequency !== null &&
      Math.abs(12 * Math.log2(rawFrequency / this.smoothedFrequency)) > 2.5
    ) {
      this.recentFrequencies.length = 0;
      this.smoothedFrequency = rawFrequency;
      this.recentFrequencies.push(rawFrequency);
      return rawFrequency;
    }

    this.recentFrequencies.push(rawFrequency);
    if (this.recentFrequencies.length > this.historySize) {
      this.recentFrequencies.shift();
    }

    const sorted = [...this.recentFrequencies].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const median =
      sorted.length % 2 === 1
        ? sorted[mid]
        : (sorted[mid - 1] + sorted[mid]) / 2;

    if (this.smoothedFrequency === null) {
      this.smoothedFrequency = median;
    } else {
      this.smoothedFrequency =
        this.alpha * median + (1 - this.alpha) * this.smoothedFrequency;
    }

    return this.smoothedFrequency;
  }
}

/**
 * Extracts channel 0 as a contiguous Float32Array from an interleaved PCM buffer.
 */
export function extractMonoFloat32(
  arrayBuffer: ArrayBuffer,
  channels: number
): Float32Array {
  const interleaved = new Float32Array(arrayBuffer);
  if (channels <= 1) {
    return interleaved;
  }
  const frameCount = Math.floor(interleaved.length / channels);
  const mono = new Float32Array(frameCount);
  for (let i = 0; i < frameCount; i++) {
    mono[i] = interleaved[i * channels];
  }
  return mono;
}
