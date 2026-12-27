import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AudioStreamBuffer,
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioStream,
} from 'expo-audio';
import { extractMonoFloat32 } from '../audio/pitchStabilizer';
import {
  MicrophonePermissionState,
  UseMicrophoneStreamOptions,
  UseMicrophoneStreamResult,
} from './microphoneStream.types';

export function useMicrophoneStream({
  onPcmChunk,
}: UseMicrophoneStreamOptions): UseMicrophoneStreamResult {
  const [permission, setPermission] = useState<MicrophonePermissionState>('undetermined');
  const [error, setError] = useState<string | null>(null);
  const onPcmChunkRef = useRef(onPcmChunk);
  useEffect(() => {
    onPcmChunkRef.current = onPcmChunk;
  }, [onPcmChunk]);

  const handleBuffer = useCallback((buffer: AudioStreamBuffer) => {
    if (!buffer.data || buffer.data.byteLength === 0) return;
    const monoSamples = extractMonoFloat32(buffer.data, buffer.channels || 1);
    onPcmChunkRef.current({
      samples: monoSamples,
      sampleRate: buffer.sampleRate || 44100,
    });
  }, []);

  const { stream, isStreaming } = useAudioStream({
    sampleRate: 44100,
    channels: 1,
    encoding: 'float32',
    onBuffer: handleBuffer,
  });

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await getRecordingPermissionsAsync();
        if (!mounted) return;
        if (res.granted) {
          setPermission('granted');
        } else if (res.status === 'denied' && !res.canAskAgain) {
          setPermission('denied');
        } else {
          setPermission('undetermined');
        }
      } catch {
        // Ignore initial permission probe errors
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const startListening = useCallback(async () => {
    setError(null);
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setPermission('denied');
        setError(
          'Permiso de micrófono denegado. Habilitalo en los ajustes de tu celular para escuchar la guitarra.'
        );
        return;
      }
      setPermission('granted');

      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });

      if (stream && !stream.isStreaming) {
        await stream.start();
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'No se pudo iniciar el micrófono.';
      setError(message);
    }
  }, [stream]);

  const stopListening = useCallback(() => {
    try {
      if (stream && stream.isStreaming) {
        stream.stop();
      }
    } catch {
      // Ignore stop errors on unmount
    }
  }, [stream]);

  useEffect(() => {
    return () => {
      try {
        if (stream && stream.isStreaming) {
          stream.stop();
        }
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [stream]);

  return {
    isListening: isStreaming,
    permission,
    error,
    startListening,
    stopListening,
  };
}
