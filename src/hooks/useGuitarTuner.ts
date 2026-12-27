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
  /** Map of strings confirmed in-tune during this session */
  tunedStrings: Partial<Record<GuitarStringInfo['id'], boolean>>;
  /** Start capturing microphone audio */
  startListening: () => Promise<void>;
  /** Stop capturing microphone audio */
  stopListening: () => void;
  /** Switch back to automatic string detection */
  selectAutoMode: () => void;
  /** Lock onto a specific guitar string (6E..1E) */
  selectManualString: (guitarString: GuitarStringInfo) => void;
  /** Reset the session's tuned-strings badges */
  resetTunedStrings: () => void;
  /** Inject a synthetic guitar pluck (useful for testing/demo without mic) */
  simulatePluck: (frequencyHz: number) => void;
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

  const lockedStringRef = useRef<GuitarStringInfo | null>(null);
  useEffect(() => {
    lockedStringRef.current = lockedString;
  }, [lockedString]);

  const slidingWindowRef = useRef(new PcmSlidingWindow(4096, 1536));
  const stabilizerRef = useRef(new PitchStabilizer(0.38));
  const holdTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const simIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const consecutiveInTuneRef = useRef<{
    stringId: GuitarStringInfo['id'] | null;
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
      if (currentAnalysis.status === 'in-tune') {
        if (tracker.stringId === currentAnalysis.targetString.id) {
          tracker.count += 1;
        } else {
          tracker.stringId = currentAnalysis.targetString.id;
          tracker.count = 1;
          tracker.notified = false;
        }

        if (tracker.count >= IN_TUNE_LOCK_FRAMES && !tracker.notified) {
          tracker.notified = true;
          const tunedId = currentAnalysis.targetString.id;
          setTunedStrings((prev) =>
            prev[tunedId] ? prev : { ...prev, [tunedId]: true }
          );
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
  }, []);

  /**
   * Generates a realistic acoustic guitar waveform (fundamental + strong 2nd/3rd/4th harmonics
   * with natural exponential decay) and feeds it through the exact same YIN DSP pipeline.
   */
  const simulatePluck = useCallback(
    (frequencyHz: number) => {
      if (simIntervalRef.current) {
        clearInterval(simIntervalRef.current);
        simIntervalRef.current = null;
      }
      const sampleRate = 44100;
      const windowSize = 4096;
      let frame = 0;
      const totalFrames = 14;

      const emitFrame = () => {
        const envelope = Math.exp(-frame * 0.14) * 0.12;
        const buf = new Float32Array(windowSize);
        const phaseOffset = frame * windowSize;
        for (let i = 0; i < windowSize; i++) {
          const t = (phaseOffset + i) / sampleRate;
          // Acoustic guitar harmonic profile: weaker low fundamental + rich overtones
          const fundamental = 0.55 * Math.sin(2 * Math.PI * frequencyHz * t);
          const harmonic2 = 0.85 * Math.sin(2 * Math.PI * frequencyHz * 2 * t);
          const harmonic3 = 0.45 * Math.sin(2 * Math.PI * frequencyHz * 3 * t);
          const harmonic4 = 0.2 * Math.sin(2 * Math.PI * frequencyHz * 4 * t);
          buf[i] = envelope * (fundamental + harmonic2 + harmonic3 + harmonic4);
        }
        processWindow(buf, sampleRate);
        frame += 1;
        if (frame >= totalFrames && simIntervalRef.current) {
          clearInterval(simIntervalRef.current);
          simIntervalRef.current = null;
        }
      };

      emitFrame();
      simIntervalRef.current = setInterval(emitFrame, 65);
    },
    [processWindow]
  );

  useEffect(() => {
    return () => {
      clearHoldTimer();
      if (simIntervalRef.current) {
        clearInterval(simIntervalRef.current);
      }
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
    startListening,
    stopListening,
    selectAutoMode,
    selectManualString,
    resetTunedStrings,
    simulatePluck,
  };
}

export { STANDARD_GUITAR_STRINGS };
