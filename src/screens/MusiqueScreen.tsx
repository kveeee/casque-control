import React from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, FlatList } from 'react-native';
import { useTheme } from '../hooks/useTheme';
import { useAppStore } from '../store/useAppStore';
import { Section } from '../components/Section';
import { Chip } from '../components/Chip';
import { AccentButton } from '../components/AccentButton';
import { Bar } from '../components/Bar';
import type { Track } from '../types';

const MOODS = ['Détente', 'Motivation', 'Focus', 'Triste', 'Fête'] as const;

export function MusiqueScreen() {
  const ui = useTheme();
  const tracks = useAppStore((s) => s.tracks);
  const player = useAppStore((s) => s.player);
  const volume = useAppStore((s) => s.volume);
  const setVolume = useAppStore((s) => s.setVolume);
  const addTrack = useAppStore((s) => s.addTrack);
  const removeTrack = useAppStore((s) => s.removeTrack);
  const setPlayer = useAppStore((s) => s.setPlayer);

  const [filter, setFilter] = React.useState<string>('Tous');

  const filteredTracks =
    filter === 'Tous' ? tracks : tracks.filter((t) => t.mood === filter);

  const handlePlay = (track: Track) => {
    setPlayer({ track, playing: true, progress: 0, position: 0, duration: track.duration || 0 });
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={[styles.title, { color: ui.a.text }]}>Ma musique</Text>

      <Section icon="🎛" title="Contrôle rapide" sub="Volume et lecture">
        <View style={styles.volumeRow}>
          <Text style={[styles.label, { color: ui.g.sub }]}>Volume</Text>
          <Text style={[styles.value, { color: ui.a.text }]}>{volume}%</Text>
        </View>
        <Bar value={volume} min={0} max={100} onChange={setVolume} />

        {player.track && (
          <View style={styles.nowPlaying}>
            <Text style={[styles.nowPlayingLabel, { color: ui.g.sub }]}>En cours</Text>
            <Text style={[styles.nowPlayingTitle, { color: ui.g.txt }]}>
              {player.track.title}
            </Text>
            <Text style={[styles.nowPlayingArtist, { color: ui.g.sub }]}>
              {player.track.artist}
            </Text>
          </View>
        )}
      </Section>

      <Section icon="🏷" title="Filtres" sub="Par mood">
        <View style={styles.chips}>
          <Chip active={filter === 'Tous'} onPress={() => setFilter('Tous')}>
            Tous
          </Chip>
          {MOODS.map((mood) => (
            <Chip key={mood} active={filter === mood} onPress={() => setFilter(mood)}>
              {mood}
            </Chip>
          ))}
        </View>
      </Section>

      <Section
        icon="📀"
        title="Bibliothèque"
        sub={`${filteredTracks.length} titre(s)`}
      >
        {filteredTracks.length === 0 ? (
          <View style={styles.empty}>
            <Text style={[styles.emptyText, { color: ui.g.sub }]}>
              Aucun titre. Importez de la musique locale.
            </Text>
            <AccentButton onPress={() => {}} style={styles.importBtn}>
              + Importer de la musique
            </AccentButton>
          </View>
        ) : (
          <FlatList
            data={filteredTracks}
            keyExtractor={(item) => item.id}
            scrollEnabled={false}
            renderItem={({ item }) => (
              <View style={[styles.trackRow, { borderBottomColor: ui.g.line }]}>
                <TouchableOpacity
                  style={styles.playBtn}
                  onPress={() => handlePlay(item)}
                >
                  <Text style={[styles.playIcon, { color: ui.a.text }]}>▶</Text>
                </TouchableOpacity>
                <View style={styles.trackInfo}>
                  <Text style={[styles.trackTitle, { color: ui.g.txt }]}>{item.title}</Text>
                  <Text style={[styles.trackArtist, { color: ui.g.sub }]}>
                    {item.artist} {item.mood && `· ${item.mood}`}
                  </Text>
                </View>
                <TouchableOpacity onPress={() => removeTrack(item.id)}>
                  <Text style={styles.deleteBtn}>🗑</Text>
                </TouchableOpacity>
              </View>
            )}
          />
        )}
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
  volumeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  label: {
    fontSize: 14,
  },
  value: {
    fontSize: 14,
    fontWeight: '600',
  },
  nowPlaying: {
    marginTop: 16,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(128,128,128,0.1)',
  },
  nowPlayingLabel: {
    fontSize: 12,
    marginBottom: 4,
  },
  nowPlayingTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  nowPlayingArtist: {
    fontSize: 14,
    marginTop: 2,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  empty: {
    alignItems: 'center',
    paddingVertical: 24,
  },
  emptyText: {
    fontSize: 14,
    marginBottom: 16,
    textAlign: 'center',
  },
  importBtn: {
    minWidth: 200,
  },
  trackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  playBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  playIcon: {
    fontSize: 18,
  },
  trackInfo: {
    flex: 1,
  },
  trackTitle: {
    fontSize: 15,
    fontWeight: '500',
  },
  trackArtist: {
    fontSize: 13,
    marginTop: 2,
  },
  deleteBtn: {
    fontSize: 18,
    padding: 8,
  },
});
