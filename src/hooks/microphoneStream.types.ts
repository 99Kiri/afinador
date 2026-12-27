export type MicrophonePermissionState = 'undetermined' | 'granted' | 'denied';

export interface MicrophonePcmChunk {
  /** Mono normalized PCM samples [-1.0, 1.0] */
  samples: Float32Array;
  /** Actual hardware sample rate in Hz */
  sampleRate: number;
}

export interface UseMicrophoneStreamOptions {
  onPcmChunk: (chunk: MicrophonePcmChunk) => void;
}

export interface UseMicrophoneStreamResult {
  isListening: boolean;
  permission: MicrophonePermissionState;
  error: string | null;
  startListening: () => Promise<void>;
  stopListening: () => void;
}
