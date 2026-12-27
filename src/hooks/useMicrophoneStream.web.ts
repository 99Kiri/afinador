import { useCallback, useEffect, useRef, useState } from 'react';
import {
  MicrophonePermissionState,
  UseMicrophoneStreamOptions,
  UseMicrophoneStreamResult,
} from './microphoneStream.types';

export function useMicrophoneStream({
  onPcmChunk,
}: UseMicrophoneStreamOptions): UseMicrophoneStreamResult {
  const [isListening, setIsListening] = useState(false);
  const [permission, setPermission] = useState<MicrophonePermissionState>('undetermined');
  const [error, setError] = useState<string | null>(null);

  const onPcmChunkRef = useRef(onPcmChunk);
  useEffect(() => {
    onPcmChunkRef.current = onPcmChunk;
  }, [onPcmChunk]);

  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopListening = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setIsListening(false);
  }, []);

  const startListening = useCallback(async () => {
    setError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('Este navegador no soporta acceso al micrófono (getUserMedia).');
      return;
    }

    try {
      stopListening();

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });

      setPermission('granted');
      mediaStreamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }
      audioCtxRef.current = audioCtx;

      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 4096;
      analyser.smoothingTimeConstant = 0;
      source.connect(analyser);

      const timeDomainBuffer = new Float32Array(analyser.fftSize);
      setIsListening(true);

      let lastProcessTime = 0;
      const tick = (now: number) => {
        // Sample roughly ~30 times per second (every ~33ms)
        if (now - lastProcessTime >= 32) {
          lastProcessTime = now;
          analyser.getFloatTimeDomainData(timeDomainBuffer);
          onPcmChunkRef.current({
            samples: timeDomainBuffer,
            sampleRate: audioCtx.sampleRate,
          });
        }
        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      setPermission('denied');
      const message =
        err instanceof Error
          ? err.name === 'NotAllowedError'
            ? 'Permiso de micrófono bloqueado en el navegador. Habilitalo para escuchar tu guitarra.'
            : err.message
          : 'No se pudo acceder al micrófono.';
      setError(message);
    }
  }, [stopListening]);

  useEffect(() => {
    return () => {
      stopListening();
    };
  }, [stopListening]);

  return {
    isListening,
    permission,
    error,
    startListening,
    stopListening,
  };
}
