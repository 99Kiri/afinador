import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Text as SvgText } from 'react-native-svg';
import {
  CLOSE_TUNE_THRESHOLD_CENTS,
  GuitarStringInfo,
  IN_TUNE_THRESHOLD_CENTS,
} from '../constants/guitarStrings';
import { TuningAnalysis } from '../audio/pitchDetection';

interface TunerGaugeProps {
  analysis: TuningAnalysis | null;
  isSignalActive: boolean;
  isListening: boolean;
  lockedString: GuitarStringInfo | null;
  a4Hz: number;
}

const GAUGE_WIDTH = 330;
const GAUGE_HEIGHT = 195;
const CX = GAUGE_WIDTH / 2;
const CY = 168;
const RADIUS = 132;

/** Converts cents in [-50, 50] to angle in degrees [-80, +80] where 0 is straight up */
function centsToAngleDeg(cents: number): number {
  const clamped = Math.max(-50, Math.min(50, cents));
  return (clamped / 50) * 80;
}

function polarToCartesian(cx: number, cy: number, r: number, angleFromTopDeg: number) {
  const rad = ((angleFromTopDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startAngleDeg: number,
  endAngleDeg: number
): string {
  const start = polarToCartesian(cx, cy, r, startAngleDeg);
  const end = polarToCartesian(cx, cy, r, endAngleDeg);
  const largeArcFlag = Math.abs(endAngleDeg - startAngleDeg) <= 180 ? '0' : '1';
  const sweepFlag = endAngleDeg >= startAngleDeg ? '1' : '0';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} ${sweepFlag} ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export function getAccentColor(analysis: TuningAnalysis | null, hasSignal: boolean): string {
  if (!analysis || !hasSignal) return '#64748B';
  const absCents = Math.abs(analysis.cents);
  if (absCents <= IN_TUNE_THRESHOLD_CENTS) return '#10B981'; // Emerald green
  if (absCents <= CLOSE_TUNE_THRESHOLD_CENTS) return '#F59E0B'; // Warm amber
  return '#F43F5E'; // Coral red
}

export const TunerGauge: React.FC<TunerGaugeProps> = ({
  analysis,
  isSignalActive,
  isListening,
  lockedString,
  a4Hz,
}) => {
  const animatedCentsRef = useRef(new Animated.Value(0));
  const [displayNeedleCents, setDisplayNeedleCents] = useState(0);

  useEffect(() => {
    const anim = animatedCentsRef.current;
    const id = anim.addListener(({ value }) => {
      setDisplayNeedleCents(value);
    });
    return () => {
      anim.removeListener(id);
    };
  }, []);

  useEffect(() => {
    const target = analysis ? analysis.clampedCents : 0;
    Animated.timing(animatedCentsRef.current, {
      toValue: target,
      duration: 95,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [analysis]);

  const hasReading = analysis !== null;
  const accentColor = getAccentColor(analysis, hasReading);
  const activeString = analysis?.targetString ?? lockedString;

  const displayNote = analysis?.note ?? lockedString?.note ?? null;
  const displayOctave = analysis?.octave ?? lockedString?.octave ?? null;
  const displaySolfege = analysis?.solfege ?? lockedString?.solfege ?? '';
  const displayTargetHz =
    analysis?.targetFrequency ??
    (lockedString ? lockedString.frequency * (a4Hz / 440) : null);

  const needleAngle = hasReading ? centsToAngleDeg(displayNeedleCents) : 0;
  const needleTip = polarToCartesian(CX, CY, RADIUS - 14, needleAngle);
  const needleBaseLeft = polarToCartesian(CX, CY, 7, needleAngle - 90);
  const needleBaseRight = polarToCartesian(CX, CY, 7, needleAngle + 90);

  const inTuneZoneStart = centsToAngleDeg(-IN_TUNE_THRESHOLD_CENTS);
  const inTuneZoneEnd = centsToAngleDeg(IN_TUNE_THRESHOLD_CENTS);

  const ticks = [-50, -40, -30, -20, -10, 0, 10, 20, 30, 40, 50];

  // Action instruction text designed to be readable from arm's length
  let guidanceText = 'Activá el micrófono para empezar';
  let guidanceSubtext = 'Apoyá o acercá el celular a la caja de la guitarra';

  if (isListening && !hasReading) {
    guidanceText = lockedString
      ? `Tocá la cuerda ${lockedString.id} (${lockedString.solfege})`
      : 'Cromático listo • Tocá una cuerda';
    guidanceSubtext = lockedString
      ? `Objetivo fijado: ${(lockedString.frequency * (a4Hz / 440)).toFixed(2)} Hz`
      : `Detecta la nota exacta que suena (A4 = ${a4Hz} Hz)`;
  } else if (analysis) {
    const absCents = Math.abs(analysis.cents);
    const noteTag = `${analysis.octave}${analysis.note}`;
    const isManual = analysis.mode === 'manual' && analysis.targetString;

    if (absCents <= IN_TUNE_THRESHOLD_CENTS) {
      guidanceText = isManual ? '✓ ¡CUERDA AFINADA!' : `✓ ¡${noteTag} AFINADA!`;
      guidanceSubtext = isManual
        ? `Perfecta en ${analysis.targetString!.id} (${analysis.solfege})`
        : `Exacta en ${noteTag} (${analysis.solfege}) • ${analysis.targetFrequency.toFixed(1)} Hz`;
    } else if (analysis.cents < 0) {
      guidanceText =
        absCents <= CLOSE_TUNE_THRESHOLD_CENTS
          ? '↑ TENSAR UN POCO'
          : '↑ TENSAR / SUBIR (Baja)';
      guidanceSubtext = isManual
        ? `Sonando ${analysis.chromaticOctave}${analysis.chromaticNote} (${analysis.chromaticSolfege}) • Subí hacia ${analysis.targetString!.id}`
        : `Sonando ${noteTag} (${analysis.solfege}) • Ajustá hasta 0 cents`;
    } else {
      guidanceText =
        absCents <= CLOSE_TUNE_THRESHOLD_CENTS
          ? '↓ AFLOJAR UN POCO'
          : '↓ AFLOJAR / BAJAR (Alta)';
      guidanceSubtext = isManual
        ? `Sonando ${analysis.chromaticOctave}${analysis.chromaticNote} (${analysis.chromaticSolfege}) • Bajá hacia ${analysis.targetString!.id}`
        : `Sonando ${noteTag} (${analysis.solfege}) • Ajustá hasta 0 cents`;
    }
  }

  const centsFormatted = analysis
    ? `${analysis.cents >= 0 ? '+' : ''}${Math.round(analysis.cents)} cents`
    : '0 cents';

  return (
    <View style={styles.container}>
      {/* Guidance Banner at Top for instant readability when phone rests on guitar */}
      <View
        style={[
          styles.guidanceBanner,
          {
            borderColor: hasReading ? `${accentColor}66` : '#1E293B',
            backgroundColor: hasReading ? `${accentColor}18` : '#111827',
          },
        ]}
      >
        <Text
          style={[
            styles.guidanceTitle,
            { color: hasReading ? accentColor : '#E2E8F0' },
          ]}
          numberOfLines={1}
        >
          {guidanceText}
        </Text>
        <Text style={styles.guidanceSubtitle} numberOfLines={1}>
          {guidanceSubtext}
        </Text>
      </View>

      {/* Semicircular Precision SVG Gauge */}
      <View style={[styles.gaugeWrapper, !isSignalActive && hasReading && styles.fadedHold]}>
        <Svg width={GAUGE_WIDTH} height={GAUGE_HEIGHT} viewBox={`0 0 ${GAUGE_WIDTH} ${GAUGE_HEIGHT}`}>
          {/* Background track arc */}
          <Path
            d={describeArc(CX, CY, RADIUS, -80, 80)}
            stroke="#1E293B"
            strokeWidth={10}
            strokeLinecap="round"
            fill="none"
          />

          {/* Green target sweet-spot arc [-5, +5] cents */}
          <Path
            d={describeArc(CX, CY, RADIUS, inTuneZoneStart, inTuneZoneEnd)}
            stroke="#10B981"
            strokeWidth={12}
            strokeOpacity={hasReading && Math.abs(analysis.cents) <= IN_TUNE_THRESHOLD_CENTS ? 1 : 0.45}
            fill="none"
          />

          {/* Active deviation arc from 0 to current needle angle */}
          {hasReading && Math.abs(needleAngle) > 1.2 && (
            <Path
              d={
                needleAngle >= 0
                  ? describeArc(CX, CY, RADIUS, 0, needleAngle)
                  : describeArc(CX, CY, RADIUS, needleAngle, 0)
              }
              stroke={accentColor}
              strokeWidth={10}
              strokeLinecap="round"
              fill="none"
            />
          )}

          {/* Scale tick marks & labels */}
          {ticks.map((c) => {
            const angle = centsToAngleDeg(c);
            const isCenter = c === 0;
            const isMajor = c % 20 === 0 || isCenter;
            const outer = polarToCartesian(CX, CY, RADIUS - 10, angle);
            const inner = polarToCartesian(
              CX,
              CY,
              RADIUS - (isCenter ? 28 : isMajor ? 22 : 16),
              angle
            );
            const labelPos = polarToCartesian(CX, CY, RADIUS + 18, angle);

            return (
              <G key={c}>
                <Line
                  x1={inner.x}
                  y1={inner.y}
                  x2={outer.x}
                  y2={outer.y}
                  stroke={isCenter ? '#10B981' : isMajor ? '#94A3B8' : '#475569'}
                  strokeWidth={isCenter ? 3 : isMajor ? 2 : 1.2}
                  strokeLinecap="round"
                />
                {(c === -50 || c === -25 || c === -20 || c === 0 || c === 20 || c === 50) && (
                  <SvgText
                    x={labelPos.x}
                    y={labelPos.y + 4}
                    fill={isCenter ? '#10B981' : '#64748B'}
                    fontSize={isCenter ? '12' : '10'}
                    fontWeight={isCenter ? '700' : '500'}
                    textAnchor="middle"
                  >
                    {c > 0 ? `+${c}` : `${c}`}
                  </SvgText>
                )}
              </G>
            );
          })}

          {/* Flat (♭) and Sharp (♯) side indicators */}
          <SvgText x={22} y={164} fill="#64748B" fontSize="16" fontWeight="700">
            ♭
          </SvgText>
          <SvgText x={GAUGE_WIDTH - 32} y={164} fill="#64748B" fontSize="16" fontWeight="700">
            ♯
          </SvgText>

          {/* Tapered Needle */}
          <Path
            d={`M ${needleBaseLeft.x.toFixed(2)} ${needleBaseLeft.y.toFixed(2)} L ${needleTip.x.toFixed(2)} ${needleTip.y.toFixed(2)} L ${needleBaseRight.x.toFixed(2)} ${needleBaseRight.y.toFixed(2)} Z`}
            fill={hasReading ? accentColor : '#475569'}
          />

          {/* Needle Pivot Cap */}
          <Circle cx={CX} cy={CY} r={11} fill="#0F172A" stroke={accentColor} strokeWidth={3} />
          <Circle cx={CX} cy={CY} r={4} fill={accentColor} />
        </Svg>
      </View>

      {/* Central Large Note & Frequency Readout */}
      <View style={styles.readoutRow}>
        <View style={styles.noteCard}>
          <View style={styles.stringBadgeRow}>
            <View
              style={[
                styles.stringIdBadge,
                {
                  backgroundColor: displayNote ? `${accentColor}25` : '#1E293B',
                  borderColor: displayNote ? accentColor : '#334155',
                },
              ]}
            >
              <Text
                style={[
                  styles.stringIdText,
                  { color: displayNote ? accentColor : '#94A3B8' },
                ]}
              >
                {lockedString
                  ? `MANUAL • CUERDA ${lockedString.id}`
                  : analysis
                    ? `CROMÁTICO • ${analysis.octave}${analysis.note}${activeString ? ` (${activeString.id})` : ''}`
                    : 'CROMÁTICO • SIN SEÑAL'}
              </Text>
            </View>
            {!isSignalActive && hasReading && (
              <Text style={styles.holdTag}>ÚLTIMA LECTURA</Text>
            )}
          </View>

          <View style={styles.bigNoteRow}>
            <Text
              style={[
                styles.bigNoteLetter,
                { color: hasReading ? '#F8FAFC' : '#64748B' },
              ]}
            >
              {displayNote ?? '—'}
            </Text>
            {displayOctave !== null && (
              <Text style={styles.bigNoteOctave}>{displayOctave}</Text>
            )}
            <Text style={styles.solfegeLabel}>{displaySolfege}</Text>
          </View>

          <View style={styles.metricsRow}>
            <View style={styles.metricItem}>
              <Text style={styles.metricLabel}>DETECTADA</Text>
              <Text style={styles.metricValue}>
                {analysis ? `${analysis.frequency.toFixed(1)} Hz` : '— Hz'}
              </Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.metricItem}>
              <Text style={styles.metricLabel}>DESVIACIÓN</Text>
              <Text style={[styles.metricValue, { color: accentColor }]}>
                {hasReading ? centsFormatted : '—'}
              </Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.metricItem}>
              <Text style={styles.metricLabel}>OBJETIVO</Text>
              <Text style={styles.metricValue}>
                {displayTargetHz !== null ? `${displayTargetHz.toFixed(1)} Hz` : '— Hz'}
              </Text>
            </View>
          </View>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    width: '100%',
  },
  guidanceBanner: {
    width: '100%',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    marginBottom: 4,
  },
  guidanceTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  guidanceSubtitle: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 2,
  },
  gaugeWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  fadedHold: {
    opacity: 0.72,
  },
  readoutRow: {
    width: '100%',
    marginTop: -6,
  },
  noteCard: {
    backgroundColor: '#111827',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#1E293B',
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  stringBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stringIdBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  stringIdText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  holdTag: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.6,
  },
  bigNoteRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginVertical: 2,
  },
  bigNoteLetter: {
    fontSize: 54,
    fontWeight: '900',
    lineHeight: 60,
  },
  bigNoteOctave: {
    fontSize: 22,
    fontWeight: '700',
    color: '#94A3B8',
    marginLeft: 2,
    marginRight: 10,
  },
  solfegeLabel: {
    fontSize: 20,
    fontWeight: '600',
    color: '#CBD5E1',
  },
  metricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
  },
  metricItem: {
    flex: 1,
    alignItems: 'center',
  },
  metricDivider: {
    width: 1,
    height: 24,
    backgroundColor: '#1E293B',
  },
  metricLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.6,
  },
  metricValue: {
    fontSize: 14,
    fontWeight: '700',
    color: '#E2E8F0',
    marginTop: 2,
  },
});
