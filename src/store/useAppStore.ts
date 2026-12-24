import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AppState, PlayerState, Track, AccentName, GrayName } from '../types';

const DEFAULT_STATE: AppState = {
  accentName: 'Menthe',
  customHue: 140,
  grayName: 'Nuit profonde',
  themeAuto: false,
  eq: [0, 0, 0, 0, 0, 0],
  preset: 'Flat',
  eqOn: true,
  bgUri: '',
  bgOn: false,
  bgGrad: 3,
  coverLookup: false,
  volume: 60,
  maxVolume: 85,
  anc: true,
  transparency: false,
  bindings: [
    { id: 'b1', side: 'Droit', gesture: 'Double-tap', holdMs: 800, repeat: 1, steps: [{ type: 'action', name: 'Lecture / Pause' }] },
    { id: 'b2', side: 'Droit', gesture: 'Triple-tap', holdMs: 800, repeat: 1, steps: [{ type: 'action', name: 'Piste suivante' }] },
    { id: 'b3', side: 'Gauche', gesture: 'Appui long', holdMs: 1000, repeat: 1, steps: [{ type: 'action', name: 'ANC on/off' }] },
    { id: 'b4', side: 'Droit', gesture: 'Appui long', holdMs: 1500, repeat: 1, steps: [{ type: 'action', name: 'Assistant vocal' }] },
  ],
  accounts: ['local'],
  limits: {
    dailyLimit: 180,
    log: {},
    scheduleOn: false,
    days: [true, true, true, true, true, false, false],
    eqLocked: false,
    ancLocked: false,
    pinEnabled: false,
  },
  automations: [
    { id: 1, name: '🌙 Réveil doux', desc: 'Connexion entre 6h et 9h → preset Nuit + volume 40 %', on: true },
    { id: 2, name: '🎯 Passage en Focus', desc: "Ouverture d'une app de travail → mood Focus + ANC forcé", on: true },
    { id: 3, name: '🔌 Batterie faible', desc: 'Sous 15 % de batterie → ANC off et volume plafonné à 50 %', on: false },
  ],
  tracks: [],
};

const DEFAULT_PLAYER: PlayerState = {
  track: null,
  playing: false,
  progress: 0,
  position: 0,
  duration: 0,
  sleepMin: 0,
};

interface AppStore extends AppState {
  player: PlayerState;
  // Actions
  setAccent: (name: AccentName) => void;
  setCustomHue: (hue: number) => void;
  setGray: (name: GrayName) => void;
  setThemeAuto: (auto: boolean) => void;
  setVolume: (volume: number) => void;
  setMaxVolume: (max: number) => void;
  setEq: (eq: number[]) => void;
  setPreset: (preset: string) => void;
  toggleEq: () => void;
  toggleAnc: () => void;
  toggleTransparency: () => void;
  addTrack: (track: Track) => void;
  removeTrack: (id: string) => void;
  updateTrack: (id: string, patch: Partial<Track>) => void;
  setPlayer: (patch: Partial<PlayerState>) => void;
  resetAll: () => void;
}

export const useAppStore = create<AppStore>()(
  persist(
    (set, get) => ({
      ...DEFAULT_STATE,
      player: DEFAULT_PLAYER,

      setAccent: (name) => set({ accentName: name }),
      setCustomHue: (hue) => set({ customHue: hue }),
      setGray: (name) => set({ grayName: name }),
      setThemeAuto: (auto) => set({ themeAuto: auto }),
      setVolume: (volume) => set({ volume: Math.max(0, Math.min(100, volume)) }),
      setMaxVolume: (max) => set({ maxVolume: Math.max(0, Math.min(100, max)) }),
      setEq: (eq) => set({ eq }),
      setPreset: (preset) => set({ preset }),
      toggleEq: () => set((state) => ({ eqOn: !state.eqOn })),
      toggleAnc: () => set((state) => ({ anc: !state.anc })),
      toggleTransparency: () => set((state) => ({ transparency: !state.transparency })),
      addTrack: (track) => set((state) => ({ tracks: [...state.tracks, track] })),
      removeTrack: (id) => set((state) => ({ tracks: state.tracks.filter((t) => t.id !== id) })),
      updateTrack: (id, patch) =>
        set((state) => ({
          tracks: state.tracks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
        })),
      setPlayer: (patch) => set((state) => ({ player: { ...state.player, ...patch } })),
      resetAll: () => set({ ...DEFAULT_STATE, player: DEFAULT_PLAYER }),
    }),
    {
      name: 'declic-storage',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => {
        const { player, ...persisted } = state;
        return persisted;
      },
    }
  )
);
