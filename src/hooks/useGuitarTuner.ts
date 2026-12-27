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

export interface UseGuitarTunerResult {
  /** Whether the microphone is actively streaming */
  isListening: boolean;
  /** Microphone permission status */
  permission: 'undetermined' | 'granted' | 'denied';
  /** Error message if mic failed or permission denied */
  error: string | null;
  /** Current tuning mode: automatic string detection or locked manual string */
  mode: TunerMode;
  /** Locked string when mode === 'manual', or null in 'auto' mode */
  lockedString: GuitarStringInfo | null;
  /** Latest tuning analysis (held briefly after string decays) */
  analysis: TuningAnalysis | null;
  /** True while live string audio is above noise gate; false during hold/silence */
  isSignalActive: boolean;
  /** Normalized live input volume (0 to 1) for visual mic sensitivity feedback */
  inputLevel: number;
  /** Map of standard strings confirmed in-tune in Manual mode */
  tunedStrings: Partial<Record<GuitarStringInfo['id'], boolean>>;
  /** List of chromatic notes (e.g. '2A', '3C', '3G#') confirmed in-tune in Chromatic mode */
  tunedChromaticNotes: string[];
  /** Start capturing microphone audio */
  startListening: () => Promise<void>;
  /** Stop capturing microphone audio */
  stopListening: () => void;
  /** Switch back to automatic chromatic detection */
  selectAutoMode: () => void;
  /** Lock onto a specific guitar string (6E..1E) */
  selectManualString: (guitarString: GuitarStringInfo) => void;
  /** Reset the session's tuned badges */
  resetTunedStrings: () => void;
}

const HOLD_DURATION_MS = 2400;
const IN_TUNE_LOCK_FRAMES = 5;

export function useGuitarTuner(): UseGuitarTunerResult {
  const [mode, setMode] = useState<TunerMode>('auto');
  const [lockedString, setLockedString] = useState<GuitarStringInfo | null>(null);
  const [analysis, setAnalysis] = useState<TuningAnalysis | null>(null);
  const [isSignalActive, setIsSignalActive] = useState(false);
  const [inputLevel, setInputLevel] = useState(0);
  const [tunedStrings, setTunedStrings] = useState<
    Partial<Record<GuitarStringInfo['id'], boolean>>
  >({});
  const [tunedChromaticNotes, setTunedChromaticNotes] = useState<string[]>([]);

  const lockedStringRef = useRef<GuitarStringInfo | null>(null);
  useEffect(() => {
    lockedStringRef.current = lockedString;
  }, [lockedString]);

  const slidingWindowRef = useRef(new PcmSlidingWindow(4096, 1536));
  const stabilizerRef = useRef(new PitchStabilizer(0.38));
  const holdTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const consecutiveInTuneRef = useRef<{
    stringId: string | null;
    count: number;
    notified: boolean;
  }>({ stringId: null, count: 0, notified: false });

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
      // Map typical guitar RMS (0.005 .. 0.18) to smooth 0..1 visual meter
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
        lockedStringRef.current
      );

      setAnalysis(currentAnalysis);
      setIsSignalActive(true);

      // Track consecutive in-tune frames to confirm stable tuning & fire subtle haptic
      const tracker = consecutiveInTuneRef.current;
      const noteKey =
        currentAnalysis.targetString?.id ??
        `${currentAnalysis.octave}${currentAnalysis.note}`;
      if (currentAnalysis.status === 'in-tune') {
        if (tracker.stringId === noteKey) {
          tracker.count += 1;
        } else {
          tracker.stringId = noteKey;
          tracker.count = 1;
          tracker.notified = false;
        }

        if (tracker.count >= IN_TUNE_LOCK_FRAMES && !tracker.notified) {
          tracker.notified = true;
          if (currentAnalysis.targetString) {
            const tunedId = currentAnalysis.targetString.id;
            setTunedStrings((prev) =>
              prev[tunedId] ? prev : { ...prev, [tunedId]: true }
            );
          } else {
            const chromaticTag = `${currentAnalysis.octave}${currentAnalysis.note}`;
            setTunedChromaticNotes((prev) =>
              prev.includes(chromaticTag) ? prev : [...prev, chromaticTag]
            );
          }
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
    setAnalysis((prev) => (prev ? analyzeGuitarTuning(prev, null) : null));
  }, []);

  const selectManualString = useCallback(
    (guitarString: GuitarStringInfo) => {
      if (Platform.OS === 'ios' || Platform.OS === 'android') {
        Haptics.selectionAsync().catch(() => {});
      }
      lockedStringRef.current = guitarString;
      setMode('manual');
      setLockedString(guitarString);
      setAnalysis((prev) =>
        prev ? analyzeGuitarTuning(prev, guitarString) : null
      );
    },
    []
  );

  const resetTunedStrings = useCallback(() => {
    setTunedStrings({});
    setTunedChromaticNotes([]);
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
    analysis,
    isSignalActive,
    inputLevel,
    tunedStrings,
    tunedChromaticNotes,
    startListening,
    stopListening,
    selectAutoMode,
    selectManualString,
    resetTunedStrings,
  };
}

export { STANDARD_GUITAR_STRINGS };
