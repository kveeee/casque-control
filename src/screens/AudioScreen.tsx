import React from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useTheme } from '../hooks/useTheme';
import { useAppStore } from '../store/useAppStore';
import { Section } from '../components/Section';
import { Bar } from '../components/Bar';
import { Chip } from '../components/Chip';
import { ToggleRow } from '../components/ToggleRow';

const EQ_BANDS = ['60', '150', '400', '1k', '2.4k', '15k'];

const PRESETS: Record<string, number[]> = {
  Flat: [0, 0, 0, 0, 0, 0],
  'Bass boost': [7, 6, 3, 0, -2, 0],
  Podcast: [-2, 3, 6, 8, 5, -3],
  Gaming: [6, 3, 0, 4, 9, 4],
  Nuit: [-5, -3, 1, 0, -3, -7],
  'Vocal clair': [-4, 0, 4, 9, 7, 0],
  Concert: [6, 4, 0, 4, 6, 9],
};

export function AudioScreen() {
  const ui = useTheme();
  const eq = useAppStore((s) => s.eq);
  const setEq = useAppStore((s) => s.setEq);
  const preset = useAppStore((s) => s.preset);
  const setPreset = useAppStore((s) => s.setPreset);
  const eqOn = useAppStore((s) => s.eqOn);
  const toggleEq = useAppStore((s) => s.toggleEq);

  const updateBand = (index: number, value: number) => {
    const newEq = [...eq];
    newEq[index] = value;
    setEq(newEq);
    setPreset('Custom');
  };

  const applyPreset = (name: string) => {
    setPreset(name);
    setEq(PRESETS[name] || PRESETS.Flat);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={[styles.title, { color: ui.a.text }]}>Son & Égaliseur</Text>

      <Section icon="🎚" title="Égaliseur" sub="6 bandes de fréquence">
        <View style={styles.toggleRow}>
          <ToggleRow
            label="Activer l'égaliseur"
            desc="Appliquer les réglages audio"
            value={eqOn}
            onChange={toggleEq}
          />
        </View>

        <View style={styles.eqContainer}>
          {EQ_BANDS.map((band, index) => (
            <View key={band} style={styles.band}>
              <Text style={[styles.bandValue, { color: ui.a.text }]}>
                {eq[index] > 0 ? '+' : ''}
                {eq[index]}dB
              </Text>
              <View style={styles.verticalBar}>
                <Bar
                  value={eq[index]}
                  min={-12}
                  max={12}
                  step={1}
                  onChange={(v) => updateBand(index, v)}
                  disabled={!eqOn}
                />
              </View>
              <Text style={[styles.bandLabel, { color: ui.g.sub }]}>{band}Hz</Text>
            </View>
          ))}
        </View>
      </Section>

      <Section icon="💾" title="Presets" sub="Réglages prédéfinis">
        <View style={styles.presets}>
          {Object.keys(PRESETS).map((name) => (
            <Chip
              key={name}
              active={preset === name}
              onPress={() => applyPreset(name)}
            >
              {name}
            </Chip>
          ))}
          <Chip active={preset === 'Custom'} onPress={() => {}}>
            Custom
          </Chip>
        </View>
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
  toggleRow: {
    marginBottom: 16,
  },
  eqContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
  },
  band: {
    alignItems: 'center',
    flex: 1,
  },
  bandValue: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 8,
  },
  verticalBar: {
    width: 40,
    height: 120,
    justifyContent: 'center',
  },
  bandLabel: {
    fontSize: 11,
    marginTop: 8,
  },
  presets: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
});
