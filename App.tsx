import React, { useEffect } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useKeepAwake } from 'expo-keep-awake';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { GuitarHeadstock } from './src/components/GuitarHeadstock';
import { getAccentColor, TunerGauge } from './src/components/TunerGauge';
import {
  DEFAULT_A4_HZ,
  MAX_A4_HZ,
  MIN_A4_HZ,
  useGuitarTuner,
} from './src/hooks/useGuitarTuner';

function TunerScreen() {
  // Prevent the phone screen from turning off when resting next to or on the guitar
  useKeepAwake();

  const {
    isListening,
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
  } = useGuitarTuner();

  // On native mobile (Android / iOS), automatically prompt/start microphone on launch
  useEffect(() => {
    if (Platform.OS === 'android' || Platform.OS === 'ios') {
      startListening();
    }
  }, [startListening]);

  const accentColor = getAccentColor(analysis, analysis !== null);

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.maxWidthContainer}>
          {/* Top Header & Microphone Control */}
          <View style={styles.header}>
            <View>
              <Text style={styles.appTitle}>Afinador Acústico</Text>
              <Text style={styles.appSubtitle}>
                {mode === 'auto' ? 'Cromático' : 'Manual 6 cuerdas'} • A4 = {a4Hz} Hz
              </Text>
            </View>

            <Pressable
              onPress={isListening ? stopListening : startListening}
              accessibilityRole="button"
              accessibilityLabel={
                isListening ? 'Detener micrófono' : 'Activar micrófono'
              }
              style={({ pressed }) => [
                styles.micButton,
                isListening ? styles.micButtonActive : styles.micButtonIdle,
                pressed && { opacity: 0.85 },
              ]}
            >
              <View
                style={[
                  styles.micDot,
                  { backgroundColor: isListening ? '#10B981' : '#090D16' },
                ]}
              />
              <Text
                style={[
                  styles.micButtonText,
                  isListening ? styles.micTextActive : styles.micTextIdle,
                ]}
              >
                {isListening ? 'ESCUCHANDO' : 'ACTIVAR MIC'}
              </Text>
            </Pressable>
          </View>

          {/* Live Microphone Input Sensitivity Meter */}
          <View style={styles.levelBarTrack}>
            <View
              style={[
                styles.levelBarFill,
                {
                  width: `${Math.round((isListening || isSignalActive ? Math.max(0.03, inputLevel) : 0) * 100)}%`,
                  backgroundColor: isSignalActive ? accentColor : '#334155',
                },
              ]}
            />
          </View>

          {/* Error Alert if Microphone Permission Denied */}
          {error && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          {/* Mode Switch (Automático Cromático vs Manual) + A4 Hz Calibration */}
          <View style={styles.controlsCard}>
            <View style={styles.modeSwitchGroup}>
              <Pressable
                onPress={selectAutoMode}
                style={[
                  styles.modePill,
                  mode === 'auto' && styles.modePillActive,
                ]}
              >
                <Text
                  style={[
                    styles.modePillText,
                    mode === 'auto' && styles.modePillTextActive,
                  ]}
                >
                  AUTOMÁTICO
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  if (mode === 'auto') {
                    selectManualString();
                  }
                }}
                style={[
                  styles.modePill,
                  mode === 'manual' && styles.modePillManualActive,
                ]}
              >
                <Text
                  style={[
                    styles.modePillText,
                    mode === 'manual' && styles.modePillTextActive,
                  ]}
                >
                  MANUAL {lockedString ? `(${lockedString.id})` : ''}
                </Text>
              </Pressable>
            </View>

            <View style={styles.hzControlGroup}>
              <Pressable
                onPress={() => adjustA4Hz(-1)}
                disabled={a4Hz <= MIN_A4_HZ}
                accessibilityRole="button"
                accessibilityLabel="Bajar calibración Hz"
                style={({ pressed }) => [
                  styles.hzButton,
                  a4Hz <= MIN_A4_HZ && styles.hzButtonDisabled,
                  pressed && { opacity: 0.75 },
                ]}
              >
                <Text style={styles.hzButtonText}>−</Text>
              </Pressable>

              <Pressable
                onPress={resetA4Hz}
                accessibilityRole="button"
                accessibilityLabel="Restablecer calibración a 440 Hz"
                style={styles.hzReadout}
              >
                <Text style={styles.hzValue}>{a4Hz} Hz</Text>
                {a4Hz !== DEFAULT_A4_HZ && (
                  <Text style={styles.hzResetHint}>440</Text>
                )}
              </Pressable>

              <Pressable
                onPress={() => adjustA4Hz(1)}
                disabled={a4Hz >= MAX_A4_HZ}
                accessibilityRole="button"
                accessibilityLabel="Subir calibración Hz"
                style={({ pressed }) => [
                  styles.hzButton,
                  a4Hz >= MAX_A4_HZ && styles.hzButtonDisabled,
                  pressed && { opacity: 0.75 },
                ]}
              >
                <Text style={styles.hzButtonText}>+</Text>
              </Pressable>
            </View>
          </View>

          {/* Main Semicircular Tuner Gauge & Note Readout */}
          <TunerGauge
            analysis={analysis}
            isSignalActive={isSignalActive}
            isListening={isListening}
            lockedString={lockedString}
            a4Hz={a4Hz}
          />

          {/* Interactive 3+3 Headstock shown ONLY in Manual mode */}
          {mode === 'manual' && (
            <View style={styles.headstockSection}>
              <GuitarHeadstock
                lockedString={lockedString}
                accentColor={analysis ? accentColor : '#3B82F6'}
                a4Hz={a4Hz}
                onSelectString={selectManualString}
              />
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <TunerScreen />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#090D16',
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
    alignItems: 'center',
  },
  maxWidthContainer: {
    width: '100%',
    maxWidth: 440,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  appTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: '#F8FAFC',
    letterSpacing: 0.2,
  },
  appSubtitle: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
    marginTop: 1,
  },
  micButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    gap: 6,
  },
  micButtonIdle: {
    backgroundColor: '#10B981',
  },
  micButtonActive: {
    backgroundColor: '#064E3B',
    borderWidth: 1,
    borderColor: '#10B981',
  },
  micDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  micButtonText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  micTextIdle: {
    color: '#090D16',
  },
  micTextActive: {
    color: '#34D399',
  },
  levelBarTrack: {
    width: '100%',
    height: 4,
    backgroundColor: '#161F30',
    borderRadius: 2,
    overflow: 'hidden',
    marginBottom: 10,
  },
  levelBarFill: {
    height: '100%',
    borderRadius: 2,
  },
  errorBox: {
    backgroundColor: '#4C0519',
    borderColor: '#F43F5E',
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    marginBottom: 10,
  },
  errorText: {
    color: '#FDA4AF',
    fontSize: 12,
    fontWeight: '600',
  },
  controlsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#111827',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 6,
    marginBottom: 10,
    gap: 8,
  },
  modeSwitchGroup: {
    flexDirection: 'row',
    backgroundColor: '#090D16',
    borderRadius: 10,
    padding: 3,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  modePill: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  modePillActive: {
    backgroundColor: '#10B981',
  },
  modePillManualActive: {
    backgroundColor: '#3B82F6',
  },
  modePillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.4,
  },
  modePillTextActive: {
    color: '#090D16',
  },
  hzControlGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#090D16',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 2,
  },
  hzButton: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hzButtonDisabled: {
    opacity: 0.35,
  },
  hzButtonText: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '800',
    lineHeight: 18,
  },
  hzReadout: {
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hzValue: {
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '800',
  },
  hzResetHint: {
    color: '#3B82F6',
    fontSize: 9,
    fontWeight: '700',
  },
  headstockSection: {
    marginTop: 12,
    paddingBottom: 12,
  },
});
