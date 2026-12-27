export interface GuitarStringInfo {
  /** String number from 6 (thickest/lowest) to 1 (thinnest/highest) */
  number: 6 | 5 | 4 | 3 | 2 | 1;
  /** Standard label like '6E', '5A', '4D', '3G', '2B', '1E' */
  id: '6E' | '5A' | '4D' | '3G' | '2B' | '1E';
  /** Anglo note name */
  note: string;
  /** Scientific octave */
  octave: number;
  /** Spanish / solfege name */
  solfege: string;
  /** Standard A4=440Hz frequency in Hz */
  frequency: number;
  /** Headstock side: left (6, 5, 4) or right (3, 2, 1) on a 3+3 acoustic guitar */
  side: 'left' | 'right';
  /** Visual string gauge thickness in px */
  thickness: number;
}

export const STANDARD_GUITAR_STRINGS: GuitarStringInfo[] = [
  {
    number: 6,
    id: '6E',
    note: 'E',
    octave: 2,
    solfege: 'Mi grave',
    frequency: 82.4069,
    side: 'left',
    thickness: 3.6,
  },
  {
    number: 5,
    id: '5A',
    note: 'A',
    octave: 2,
    solfege: 'La',
    frequency: 110.0,
    side: 'left',
    thickness: 3.0,
  },
  {
    number: 4,
    id: '4D',
    note: 'D',
    octave: 3,
    solfege: 'Re',
    frequency: 146.8324,
    side: 'left',
    thickness: 2.5,
  },
  {
    number: 3,
    id: '3G',
    note: 'G',
    octave: 3,
    solfege: 'Sol',
    frequency: 195.9977,
    side: 'right',
    thickness: 2.0,
  },
  {
    number: 2,
    id: '2B',
    note: 'B',
    octave: 3,
    solfege: 'Si',
    frequency: 246.9417,
    side: 'right',
    thickness: 1.5,
  },
  {
    number: 1,
    id: '1E',
    note: 'E',
    octave: 4,
    solfege: 'Mi agudo',
    frequency: 329.6276,
    side: 'right',
    thickness: 1.1,
  },
];

export const CHROMATIC_NOTES = [
  { note: 'C', solfege: 'Do' },
  { note: 'C#', solfege: 'Do#' },
  { note: 'D', solfege: 'Re' },
  { note: 'D#', solfege: 'Re#' },
  { note: 'E', solfege: 'Mi' },
  { note: 'F', solfege: 'Fa' },
  { note: 'F#', solfege: 'Fa#' },
  { note: 'G', solfege: 'Sol' },
  { note: 'G#', solfege: 'Sol#' },
  { note: 'A', solfege: 'La' },
  { note: 'A#', solfege: 'La#' },
  { note: 'B', solfege: 'Si' },
] as const;

/** Tolerance in cents within which a string is considered accurately in tune */
export const IN_TUNE_THRESHOLD_CENTS = 5;

/** Close warning zone in cents */
export const CLOSE_TUNE_THRESHOLD_CENTS = 15;
