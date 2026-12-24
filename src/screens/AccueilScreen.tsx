import React from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity } from 'react-native';
import { useTheme } from '../hooks/useTheme';
import { useAppStore } from '../store/useAppStore';
import { Card } from '../components/Card';
import { Section } from '../components/Section';
import { Chip } from '../components/Chip';

interface AccueilScreenProps {
  onNavigate: (tab: string) => void;
}

export function AccueilScreen({ onNavigate }: AccueilScreenProps) {
  const ui = useTheme();
  const tracks = useAppStore((s) => s.tracks);
  const volume = useAppStore((s) => s.volume);
  const anc = useAppStore((s) => s.anc);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={[styles.welcome, { color: ui.a.text }]}>Bienvenue sur DÉCLIC</Text>
      <Text style={[styles.subtitle, { color: ui.g.sub }]}>
        Contrôlez votre casque et votre musique
      </Text>

      <Section icon="🎵" title="Musique" sub="Votre bibliothèque">
        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <Text style={[styles.statValue, { color: ui.a.text }]}>{tracks.length}</Text>
            <Text style={[styles.statLabel, { color: ui.g.sub }]}>Titres</Text>
          </View>
          <View style={styles.stat}>
            <Text style={[styles.statValue, { color: ui.a.text }]}>{volume}%</Text>
            <Text style={[styles.statLabel, { color: ui.g.sub }]}>Volume</Text>
          </View>
          <View style={styles.stat}>
            <Text style={[styles.statValue, { color: ui.a.text }]}>{anc ? 'ON' : 'OFF'}</Text>
            <Text style={[styles.statLabel, { color: ui.g.sub }]}>ANC</Text>
          </View>
        </View>
        <TouchableOpacity
          style={[styles.actionBtn, { backgroundColor: ui.a.mid }]}
          onPress={() => onNavigate('musique')}
        >
          <Text style={[styles.actionText, { color: ui.a.onAccent }]}>Ouvrir la musique</Text>
        </TouchableOpacity>
      </Section>

      <Section icon="🎚" title="Accès rapide" sub="Fonctions fréquemment utilisées">
        <View style={styles.quickActions}>
          <Chip onPress={() => onNavigate('audio')}>🎚 Égaliseur</Chip>
          <Chip onPress={() => onNavigate('appareil')}>📱 Appareils</Chip>
          <Chip onPress={() => onNavigate('reglages')}>⚙️ Réglages</Chip>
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
  welcome: {
    fontSize: 28,
    fontWeight: '700',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    marginBottom: 24,
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 16,
  },
  stat: {
    alignItems: 'center',
  },
  statValue: {
    fontSize: 24,
    fontWeight: '700',
  },
  statLabel: {
    fontSize: 12,
    marginTop: 4,
  },
  actionBtn: {
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    minHeight: 48,
    justifyContent: 'center',
  },
  actionText: {
    fontSize: 16,
    fontWeight: '600',
  },
  quickActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
});
