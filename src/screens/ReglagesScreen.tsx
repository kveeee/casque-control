import React from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useTheme } from '../hooks/useTheme';
import { useAppStore } from '../store/useAppStore';
import { Section } from '../components/Section';
import { ToggleRow } from '../components/ToggleRow';
import { Bar } from '../components/Bar';
import { Chip } from '../components/Chip';
import type { AccentName, GrayName } from '../types';

const ACCENTS: AccentName[] = [
  'Menthe', 'Émeraude', 'Cyan', 'Saphir', 'Violet',
  'Rubis', 'Rouge', 'Ambre', 'Or', 'Custom',
];

const GRAYS: GrayName[] = [
  'Nuit profonde', 'Graphite', 'Pierre claire', 'Porcelaine',
];

export function ReglagesScreen() {
  const ui = useTheme();
  const accentName = useAppStore((s) => s.accentName);
  const setAccent = useAppStore((s) => s.setAccent);
  const grayName = useAppStore((s) => s.grayName);
  const setGray = useAppStore((s) => s.setGray);
  const themeAuto = useAppStore((s) => s.themeAuto);
  const setThemeAuto = useAppStore((s) => s.setThemeAuto);
  const volume = useAppStore((s) => s.volume);
  const setVolume = useAppStore((s) => s.setVolume);
  const maxVolume = useAppStore((s) => s.maxVolume);
  const setMaxVolume = useAppStore((s) => s.setMaxVolume);
  const anc = useAppStore((s) => s.anc);
  const toggleAnc = useAppStore((s) => s.toggleAnc);
  const transparency = useAppStore((s) => s.transparency);
  const toggleTransparency = useAppStore((s) => s.toggleTransparency);
  const resetAll = useAppStore((s) => s.resetAll);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={[styles.title, { color: ui.a.text }]}>Réglages</Text>

      <Section icon="🎨" title="Apparence" sub="Thème et couleurs">
        <Text style={[styles.label, { color: ui.g.sub }]}>Couleur d'accent</Text>
        <View style={styles.chips}>
          {ACCENTS.map((accent) => (
            <Chip
              key={accent}
              active={accentName === accent}
              onPress={() => setAccent(accent)}
            >
              {accent}
            </Chip>
          ))}
        </View>

        <Text style={[styles.label, { color: ui.g.sub, marginTop: 16 }]}>Nuance de gris</Text>
        <View style={styles.chips}>
          {GRAYS.map((gray) => (
            <Chip
              key={gray}
              active={grayName === gray}
              onPress={() => setGray(gray)}
            >
              {gray}
            </Chip>
          ))}
        </View>

        <View style={styles.toggleRow}>
          <ToggleRow
            label="Suivre le thème système"
            desc="Mode clair automatiquement"
            value={themeAuto}
            onChange={setThemeAuto}
          />
        </View>
      </Section>

      <Section icon="🔊" title="Audio" sub="Volume et ANC">
        <View style={styles.sliderRow}>
          <Text style={[styles.label, { color: ui.g.sub }]}>Volume</Text>
          <Text style={[styles.value, { color: ui.a.text }]}>{volume}%</Text>
        </View>
        <Bar value={volume} min={0} max={maxVolume} onChange={setVolume} />

        <View style={styles.sliderRow}>
          <Text style={[styles.label, { color: ui.g.sub }]}>Volume maximum</Text>
          <Text style={[styles.value, { color: ui.a.text }]}>{maxVolume}%</Text>
        </View>
        <Bar value={maxVolume} min={50} max={100} onChange={setMaxVolume} />

        <View style={styles.toggleRow}>
          <ToggleRow
            label=" ANC (Réduction de bruit)"
            desc="Réduction active du bruit"
            value={anc}
            onChange={toggleAnc}
          />
        </View>
        <View style={styles.toggleRow}>
          <ToggleRow
            label="Mode transparence"
            desc="Laisser passer les sons ambient"
            value={transparency}
            onChange={toggleTransparency}
          />
        </View>
      </Section>

      <Section icon="🔄" title="Actions" sub="Réinitialisation">
        <Text
          style={[styles.resetBtn, { color: '#ff6b6b' }]}
          onPress={resetAll}
          accessibilityRole="button"
        >
          🗑 Réinitialiser tous les réglages
        </Text>
      </Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 100,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    marginBottom: 16,
  },
  label: {
    fontSize: 14,
    marginBottom: 8,
  },
  value: {
    fontSize: 14,
    fontWeight: '600',
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 8,
  },
  sliderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
    marginBottom: 4,
  },
  toggleRow: {
    marginTop: 8,
  },
  resetBtn: {
    fontSize: 15,
    paddingVertical: 12,
    textAlign: 'center',
  },
});
