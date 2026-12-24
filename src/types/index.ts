// Types TypeScript pour DÉCLIC

export type AccentName =
  | 'Menthe'
  | 'Émeraude'
  | 'Cyan'
  | 'Saphir'
  | 'Violet'
  | 'Rubis'
  | 'Rouge'
  | 'Ambre'
  | 'Or'
  | 'Custom';

export type GrayName =
  | 'Nuit profonde'
  | 'Graphite'
  | 'Pierre claire'
  | 'Porcelaine';

export type Mood =
  | 'Détente'
  | 'Motivation'
  | 'Focus'
  | 'Triste'
  | 'Fête';

export type TabId =
  | 'accueil'
  | 'musique'
  | 'appareil'
  | 'reglages'
  | 'audio'
  | 'touches';

export interface Track {
  id: string;
  title: string;
  artist: string;
  url: string;
  mood?: Mood;
  duration?: number;
  artUri?: string;
}

export interface PlayerState {
  track: Track | null;
  playing: boolean;
  progress: number;
  position: number;
  duration: number;
  sleepMin: number;
}

export interface Limits {
  dailyLimit: number;
  log: Record<string, number>;
  scheduleOn: boolean;
  days: boolean[];
  eqLocked: boolean;
  ancLocked: boolean;
  pinEnabled: boolean;
  pinCode?: string;
}

export interface Automation {
  id: number;
  name: string;
  desc: string;
  on: boolean;
}

export interface Binding {
  id: string;
  side: 'Droit' | 'Gauche';
  gesture: string;
  holdMs: number;
  repeat: number;
  steps: Array<{ type: 'action' | 'delay'; name?: string; s?: number }>;
}

export interface Account {
  id: string;
  name: string;
  desc: string;
}

export interface AppState {
  accentName: AccentName;
  customHue: number;
  grayName: GrayName;
  themeAuto: boolean;
  eq: number[];
  preset: string;
  eqOn: boolean;
  bgUri: string;
  bgOn: boolean;
  bgGrad: number;
  coverLookup: boolean;
  volume: number;
  maxVolume: number;
  anc: boolean;
  transparency: boolean;
  bindings: Binding[];
  accounts: string[];
  limits: Limits;
  automations: Automation[];
  tracks: Track[];
}

export interface UITheme {
  a: {
    base: string;
    mid: string;
    light: string;
    deep: string;
    onAccent: string;
    glow: string;
    text: string;
  };
  g: {
    bg: string;
    c1: string;
    c2: string;
    line: string;
    txt: string;
    sub: string;
    icon: string;
    soft: string;
    chip: string;
  };
  accentName: AccentName;
  dark: boolean;
  hue: number;
}

export interface DeviceOutput {
  name: string;
  type: string;
  bluetooth?: boolean;
  wired?: boolean;
}
