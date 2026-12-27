import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import {
  analyzeGuitarTuning,
  computeRms,
  detectPitchYin,
  TuningAnalysis,
} from '../audio/pitchDetection';
import { PcmSlidingWindow, PitchStabilizer } from '../audio/pitchStabilizer';
import {
  GuitarStringInfo,
  STANDARD_GUITAR_STRINGS,
} from '../constants/guitarStrings';
import { MicrophonePcmChunk } from './microphoneStream.types';
import { useMicrophoneStream } from './useMicrophoneStream';

export type TunerMode = 'auto' | 'manual';

export const MIN_A4_HZ = 430;
export const MAX_A4_HZ = 450;
export const DEFAULT_A4_HZ = 440;

export interface UseGuitarTunerResult {
  /** Whether the microphone is actively streaming */
  isListening: boolean;
  /** Microphone permission status */
  permission: 'undetermined' | 'granted' | 'denied';
  /** Error message if mic failed or permission denied */
  error: string | null;
  /** Current tuning mode: automatic chromatic or manual locked string */
  mode: TunerMode;
  /** Locked string when mode === 'manual', or null in 'auto' mode */
  lockedString: GuitarStringInfo | null;
  /** Reference pitch for A4 in Hz (default 440) */
  a4Hz: number;
  /** Latest tuning analysis (held briefly after string decays) */
  analysis: TuningAnalysis | null;
  /** True while live string audio is above noise gate; false during hold/silence */
  isSignalActive: boolean;
  /** Normalized live input volume (0 to 1) for visual mic sensitivity feedback */
  inputLevel: number;
  /** Start capturing microphone audio */
  startListening: () => Promise<void>;
  /** Stop capturing microphone audio */
  stopListening: () => void;
  /** Switch back to automatic chromatic detection */
  selectAutoMode: () => void;
  /** Switch to manual mode (locking a specific guitar string, or 6E by default) */
  selectManualString: (guitarString?: GuitarStringInfo) => void;
  /** Adjust A4 reference frequency by delta Hz (clamped to [430, 450]) */
  adjustA4Hz: (delta: number) => void;
  /** Reset A4 reference frequency to 440 Hz */
  resetA4Hz: () => void;
}

const HOLD_DURATION_MS = 2400;
const IN_TUNE_LOCK_FRAMES = 5;

export function useGuitarTuner(): UseGuitarTunerResult {
  const [mode, setMode] = useState<TunerMode>('auto');
  const [lockedString, setLockedString] = useState<GuitarStringInfo | null>(null);
  const [a4Hz, setA4Hz] = useState<number>(DEFAULT_A4_HZ);
  const [analysis, setAnalysis] = useState<TuningAnalysis | null>(null);
  const [isSignalActive, setIsSignalActive] = useState(false);
  const [inputLevel, setInputLevel] = useState(0);

  const lockedStringRef = useRef<GuitarStringInfo | null>(null);
  const a4HzRef = useRef<number>(DEFAULT_A4_HZ);

  useEffect(() => {
    lockedStringRef.current = lockedString;
  }, [lockedString]);

  useEffect(() => {
    a4HzRef.current = a4Hz;
  }, [a4Hz]);

  const slidingWindowRef = useRef(new PcmSlidingWindow(4096, 1536));
  const stabilizerRef = useRef(new PitchStabilizer(0.38));
  const holdTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const consecutiveInTuneRef = useRef<{
    noteKey: string | null;
    count: number;
    notified: boolean;
  }>({ noteKey: null, count: 0, notified: false });

  const clearHoldTimer = useCallback(() => {
    if (holdTimeoutRef.current) {
      clearTimeout(holdTimeoutRef.current);
      holdTimeoutRef.current = null;
    }
  }, []);

  const triggerInTuneHaptic = useCallback(() => {
    if (Platform.OS === 'ios' || Platform.OS === 'android') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {}
      );
    }
  }, []);

  const processWindow = useCallback(
    (windowSamples: Float32Array, sampleRate: number) => {
      const rms = computeRms(windowSamples);
      const normalizedLevel = Math.min(1, Math.max(0, (rms - 0.002) / 0.14));
      setInputLevel(normalizedLevel);

      const rawDetection = detectPitchYin(windowSamples, sampleRate, {
        minFrequency: 50,
        maxFrequency: 600,
        yinThreshold: 0.15,
        rmsThreshold: 0.006,
      });

      if (!rawDetection) {
        setIsSignalActive(false);
        return;
      }

      clearHoldTimer();
      const stabilizedFreq = stabilizerRef.current.update(rawDetection.frequency);
      const currentAnalysis = analyzeGuitarTuning(
        {
          frequency: stabilizedFreq,
          confidence: rawDetection.confidence,
          rms: rawDetection.rms,
        },
        lockedStringRef.current,
        a4HzRef.current
      );

      setAnalysis(currentAnalysis);
      setIsSignalActive(true);

      // Fire subtle haptic pulse once when note stabilizes in green (±5 cents)
      const tracker = consecutiveInTuneRef.current;
      const noteKey =
        currentAnalysis.targetString?.id ??
        `${currentAnalysis.octave}${currentAnalysis.note}`;
      if (currentAnalysis.status === 'in-tune') {
        if (tracker.noteKey === noteKey) {
          tracker.count += 1;
        } else {
          tracker.noteKey = noteKey;
          tracker.count = 1;
          tracker.notified = false;
        }

        if (tracker.count >= IN_TUNE_LOCK_FRAMES && !tracker.notified) {
          tracker.notified = true;
          triggerInTuneHaptic();
        }
      } else {
        tracker.count = 0;
        tracker.notified = false;
      }

      holdTimeoutRef.current = setTimeout(() => {
        setIsSignalActive(false);
        stabilizerRef.current.reset();
      }, HOLD_DURATION_MS);
    },
    [clearHoldTimer, triggerInTuneHaptic]
  );

  const handlePcmChunk = useCallback(
    (chunk: MicrophonePcmChunk) => {
      slidingWindowRef.current.push(chunk.samples, (windowSamples) => {
        processWindow(windowSamples, chunk.sampleRate);
      });
    },
    [processWindow]
  );

  const {
    isListening,
    permission,
    error,
    startListening: startMic,
    stopListening: stopMic,
  } = useMicrophoneStream({
    onPcmChunk: handlePcmChunk,
  });

  const startListening = useCallback(async () => {
    slidingWindowRef.current.reset();
    stabilizerRef.current.reset();
    await startMic();
  }, [startMic]);

  const stopListening = useCallback(() => {
    stopMic();
    clearHoldTimer();
    setIsSignalActive(false);
    setInputLevel(0);
    stabilizerRef.current.reset();
  }, [stopMic, clearHoldTimer]);

  const selectAutoMode = useCallback(() => {
    lockedStringRef.current = null;
    setMode('auto');
    setLockedString(null);
    setAnalysis((prev) =>
      prev ? analyzeGuitarTuning(prev, null, a4HzRef.current) : null
    );
  }, []);

  const selectManualString = useCallback(
    (guitarString: GuitarStringInfo = STANDARD_GUITAR_STRINGS[0]) => {
      if (Platform.OS === 'ios' || Platform.OS === 'android') {
        Haptics.selectionAsync().catch(() => {});
      }
      lockedStringRef.current = guitarString;
      setMode('manual');
      setLockedString(guitarString);
      setAnalysis((prev) =>
        prev ? analyzeGuitarTuning(prev, guitarString, a4HzRef.current) : null
      );
    },
    []
  );

  const adjustA4Hz = useCallback((delta: number) => {
    setA4Hz((prev) => {
      const next = Math.max(MIN_A4_HZ, Math.min(MAX_A4_HZ, prev + delta));
      a4HzRef.current = next;
      setAnalysis((curr) =>
        curr ? analyzeGuitarTuning(curr, lockedStringRef.current, next) : null
      );
      return next;
    });
  }, []);

  const resetA4Hz = useCallback(() => {
    a4HzRef.current = DEFAULT_A4_HZ;
    setA4Hz(DEFAULT_A4_HZ);
    setAnalysis((curr) =>
      curr
        ? analyzeGuitarTuning(curr, lockedStringRef.current, DEFAULT_A4_HZ)
        : null
    );
  }, []);

  useEffect(() => {
    return () => {
      clearHoldTimer();
    };
  }, [clearHoldTimer]);

  return {
    isListening,
    permission,
    error,
    mode,
    lockedString,
    a4Hz,
    analysis,
    isSignalActive,
    inputLevel,
    startListening,
    stopListening,
    selectAutoMode,
    selectManualString,
    adjustA4Hz,
    resetA4Hz,
  };
}

export { STANDARD_GUITAR_STRINGS };
