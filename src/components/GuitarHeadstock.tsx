import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import {
  GuitarStringInfo,
  STANDARD_GUITAR_STRINGS,
} from '../constants/guitarStrings';
import { TunerMode } from '../hooks/useGuitarTuner';

interface GuitarHeadstockProps {
  mode: TunerMode;
  lockedString: GuitarStringInfo | null;
  detectedString: GuitarStringInfo | null;
  accentColor: string;
  tunedStrings: Partial<Record<GuitarStringInfo['id'], boolean>>;
  tunedChromaticNotes: string[];
  onSelectAuto: () => void;
  onSelectString: (guitarString: GuitarStringInfo) => void;
  onResetTuned: () => void;
}

/**
 * Standard 3+3 acoustic guitar headstock layout:
 * Left side (top to bottom):  4D (top peg), 5A (middle peg), 6E (bottom peg closest to nut)
 * Right side (top to bottom): 3G (top peg), 2B (middle peg), 1E (bottom peg closest to nut)
 */
const LEFT_PEGS: GuitarStringInfo[] = [
  STANDARD_GUITAR_STRINGS[2], // 4D
  STANDARD_GUITAR_STRINGS[1], // 5A
  STANDARD_GUITAR_STRINGS[0], // 6E
];

const RIGHT_PEGS: GuitarStringInfo[] = [
  STANDARD_GUITAR_STRINGS[3], // 3G
  STANDARD_GUITAR_STRINGS[4], // 2B
  STANDARD_GUITAR_STRINGS[5], // 1E
];

export const GuitarHeadstock: React.FC<GuitarHeadstockProps> = ({
  mode,
  lockedString,
  detectedString,
  accentColor,
  tunedStrings,
  tunedChromaticNotes,
  onSelectAuto,
  onSelectString,
  onResetTuned,
}) => {
  const activeStringId =
    mode === 'manual' ? lockedString?.id : detectedString?.id;

  const tunedCount = Object.values(tunedStrings).filter(Boolean).length;

  const handlePegPress = (str: GuitarStringInfo) => {
    if (mode === 'manual' && lockedString?.id === str.id) {
      // Tapping already-locked string returns to AUTO
      onSelectAuto();
    } else {
      onSelectString(str);
    }
  };

  const renderPegButton = (str: GuitarStringInfo, align: 'left' | 'right') => {
    const isActive = activeStringId === str.id;
    const isLocked = mode === 'manual' && lockedString?.id === str.id;
    const isTuned = Boolean(tunedStrings[str.id]);

    return (
      <Pressable
        key={str.id}
        onPress={() => handlePegPress(str)}
        accessibilityRole="button"
        accessibilityLabel={`Cuerda ${str.id} ${str.solfege}`}
        style={({ pressed }) => [
          styles.pegButton,
          align === 'left' ? styles.pegLeft : styles.pegRight,
          isActive && {
            borderColor: accentColor,
            backgroundColor: `${accentColor}22`,
          },
          pressed && styles.pegPressed,
        ]}
      >
        <View style={styles.pegTopRow}>
          <Text
            style={[
              styles.pegId,
              isActive && { color: '#FFFFFF' },
            ]}
          >
            {str.id}
          </Text>
          {isLocked ? (
            <View style={[styles.statusDot, { backgroundColor: accentColor }]}>
              <Text style={styles.lockBadgeText}>FIJA</Text>
            </View>
          ) : isTuned ? (
            <View style={styles.tunedBadge}>
              <Text style={styles.tunedCheck}>✓</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.pegSolfege}>
          {str.solfege} • {Math.round(str.frequency)} Hz
        </Text>
      </Pressable>
    );
  };

  // String x positions across the nut (6E on left -> 1E on right)
  const stringX = [35, 47, 59, 71, 83, 95];
  // Corresponding peg post Y positions on the 3+3 headstock SVG
  const pegPostCoords: Record<GuitarStringInfo['id'], { x: number; y: number }> = {
    '4D': { x: 26, y: 26 },
    '5A': { x: 26, y: 68 },
    '6E': { x: 26, y: 110 },
    '3G': { x: 104, y: 26 },
    '2B': { x: 104, y: 68 },
    '1E': { x: 104, y: 110 },
  };

  return (
    <View style={styles.container}>
      {/* Auto / Manual Mode Selector Header */}
      <View style={styles.modeHeader}>
        <View style={styles.modeSwitchGroup}>
          <Pressable
            onPress={onSelectAuto}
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
              CROMÁTICO
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              if (mode === 'auto') {
                onSelectString(detectedString ?? STANDARD_GUITAR_STRINGS[0]);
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

        {mode === 'manual' && tunedCount > 0 && (
          <Pressable onPress={onResetTuned} style={styles.progressPill}>
            <Text style={styles.progressText}>{tunedCount}/6 ✓</Text>
          </Pressable>
        )}
        {mode === 'auto' && tunedChromaticNotes.length > 0 && (
          <Pressable onPress={onResetTuned} style={styles.progressPill}>
            <Text style={styles.progressText}>
              {tunedChromaticNotes.slice(-4).join(' ✓ ')} ✓
            </Text>
          </Pressable>
        )}
      </View>

      <Text style={styles.helperCaption}>
        {mode === 'auto'
          ? 'Modo cromático automático (cualquier nota), o tocá una clavija para fijarla:'
          : `Cuerda ${lockedString?.id} fijada. Tocá otra clavija o "CROMÁTICO" para liberar:`}
      </Text>

      {/* 3+3 Acoustic Guitar Headstock Diagram + Peg Buttons */}
      <View style={styles.headstockRow}>
        {/* Left pegs: 4D, 5A, 6E */}
        <View style={styles.pegsColumn}>
          {LEFT_PEGS.map((str) => renderPegButton(str, 'left'))}
        </View>

        {/* Center Acoustic Headstock SVG */}
        <View style={styles.svgCenter}>
          <Svg width={130} height={162} viewBox="0 0 130 162">
            {/* Headstock silhouette */}
            <Path
              d="M 18 14 Q 65 2 112 14 L 116 124 Q 102 136 99 144 L 31 144 Q 28 136 14 124 Z"
              fill="#161F30"
              stroke="#334155"
              strokeWidth={1.8}
            />
            {/* Guitar Nut (Cejuela) */}
            <Rect x={30} y={142} width={70} height={6} rx={2} fill="#E2E8F0" />
            {/* Fretboard top */}
            <Path
              d="M 31 148 L 99 148 L 102 162 L 28 162 Z"
              fill="#1E293B"
            />

            {/* 6 Strings from bottom fretboard -> nut -> tuning post */}
            {STANDARD_GUITAR_STRINGS.map((str, idx) => {
              const nutX = stringX[idx];
              const post = pegPostCoords[str.id];
              const isStrActive = activeStringId === str.id;
              const isStrTuned = Boolean(tunedStrings[str.id]);
              const strokeColor = isStrActive
                ? accentColor
                : isStrTuned
                  ? '#10B981'
                  : idx < 3
                    ? '#D97706' // Bronze wound bass strings (6E, 5A, 4D)
                    : '#94A3B8'; // Steel treble strings (3G, 2B, 1E)

              return (
                <React.Fragment key={str.id}>
                  {/* Post cap */}
                  <Circle
                    cx={post.x}
                    cy={post.y}
                    r={6.5}
                    fill={isStrActive ? accentColor : '#0F172A'}
                    stroke={strokeColor}
                    strokeWidth={2}
                  />
                  {/* String from peg post to nut */}
                  <Line
                    x1={post.x}
                    y1={post.y}
                    x2={nutX}
                    y2={145}
                    stroke={strokeColor}
                    strokeWidth={isStrActive ? str.thickness + 0.8 : str.thickness * 0.75}
                    strokeOpacity={isStrActive ? 1 : 0.8}
                  />
                  {/* String below nut onto fretboard */}
                  <Line
                    x1={nutX}
                    y1={145}
                    x2={nutX}
                    y2={162}
                    stroke={strokeColor}
                    strokeWidth={isStrActive ? str.thickness + 0.8 : str.thickness * 0.8}
                  />
                </React.Fragment>
              );
            })}
          </Svg>
        </View>

        {/* Right pegs: 3G, 2B, 1E */}
        <View style={styles.pegsColumn}>
          {RIGHT_PEGS.map((str) => renderPegButton(str, 'right'))}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    backgroundColor: '#111827',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 12,
  },
  modeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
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
    paddingHorizontal: 12,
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
    letterSpacing: 0.5,
  },
  modePillTextActive: {
    color: '#090D16',
  },
  progressPill: {
    backgroundColor: '#064E3B',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#10B981',
  },
  progressText: {
    color: '#34D399',
    fontSize: 11,
    fontWeight: '800',
  },
  helperCaption: {
    fontSize: 11,
    color: '#94A3B8',
    marginBottom: 10,
  },
  headstockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pegsColumn: {
    flex: 1,
    gap: 8,
  },
  svgCenter: {
    width: 126,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pegButton: {
    backgroundColor: '#0B0F19',
    borderWidth: 1.5,
    borderColor: '#1E293B',
    borderRadius: 12,
    paddingVertical: 7,
    paddingHorizontal: 9,
  },
  pegLeft: {
    marginRight: 2,
  },
  pegRight: {
    marginLeft: 2,
  },
  pegPressed: {
    opacity: 0.8,
  },
  pegTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pegId: {
    fontSize: 16,
    fontWeight: '900',
    color: '#E2E8F0',
  },
  pegSolfege: {
    fontSize: 10,
    color: '#94A3B8',
    marginTop: 1,
    fontWeight: '600',
  },
  statusDot: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  lockBadgeText: {
    fontSize: 8,
    fontWeight: '900',
    color: '#090D16',
  },
  tunedBadge: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#065F46',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tunedCheck: {
    color: '#34D399',
    fontSize: 10,
    fontWeight: '900',
  },
});
