import React, { useEffect, useState } from 'react';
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
import { useGuitarTuner } from './src/hooks/useGuitarTuner';

const DEMO_TONES = [
  { label: '6E Baja', freq: 81.35 }, // ~ -22 cents
  { label: '6E Afinada', freq: 82.41 }, // 0 cents
  { label: '5A Alta', freq: 111.15 }, // ~ +18 cents
  { label: '4D Afinada', freq: 146.83 }, // 0 cents
  { label: '3G Baja', freq: 194.2 }, // ~ -16 cents
  { label: '1E Afinada', freq: 329.63 }, // 0 cents
];

function TunerScreen() {
  // Prevent the phone screen from turning off when resting next to or on the guitar
  useKeepAwake();

  const {
    isListening,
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
  } = useGuitarTuner();

  const [showSimulator, setShowSimulator] = useState(false);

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
              <Text style={styles.appSubtitle}>Estándar 6 cuerdas • A4 = 440 Hz</Text>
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

          {/* Main Semicircular Tuner Gauge & Note Readout */}
          <TunerGauge
            analysis={analysis}
            isSignalActive={isSignalActive}
            isListening={isListening}
            lockedString={lockedString}
          />

          {/* Interactive 3+3 Headstock & Auto/Manual String Selector */}
          <View style={styles.headstockSection}>
            <GuitarHeadstock
              mode={mode}
              lockedString={lockedString}
              detectedString={analysis?.targetString ?? null}
              accentColor={analysis ? accentColor : '#3B82F6'}
              tunedStrings={tunedStrings}
              onSelectAuto={selectAutoMode}
              onSelectString={selectManualString}
              onResetTuned={resetTunedStrings}
            />
          </View>

          {/* Collapsible Acoustic String Simulator (handy for testing without mic) */}
          <View style={styles.simulatorContainer}>
            <Pressable
              onPress={() => setShowSimulator((prev) => !prev)}
              style={styles.simulatorToggle}
            >
              <Text style={styles.simulatorToggleText}>
                {showSimulator
                  ? '▾ Ocultar simulador de prueba'
                  : '▸ Probar afinador con cuerdas simuladas'}
              </Text>
            </Pressable>

            {showSimulator && (
              <View style={styles.simulatorChips}>
                {DEMO_TONES.map((tone) => (
                  <Pressable
                    key={tone.label}
                    onPress={() => simulatePluck(tone.freq)}
                    style={({ pressed }) => [
                      styles.simChip,
                      pressed && styles.simChipPressed,
                    ]}
                  >
                    <Text style={styles.simChipText}>{tone.label}</Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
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
  headstockSection: {
    marginTop: 12,
  },
  simulatorContainer: {
    marginTop: 12,
    paddingBottom: 8,
    alignItems: 'center',
  },
  simulatorToggle: {
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  simulatorToggleText: {
    color: '#64748B',
    fontSize: 12,
    fontWeight: '600',
  },
  simulatorChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 6,
  },
  simChip: {
    backgroundColor: '#161F30',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  simChipPressed: {
    backgroundColor: '#1E293B',
  },
  simChipText: {
    color: '#CBD5E1',
    fontSize: 11,
    fontWeight: '700',
  },
});
