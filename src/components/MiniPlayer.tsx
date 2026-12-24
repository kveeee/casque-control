import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme } from '../hooks/useTheme';
import { useAppStore } from '../store/useAppStore';

interface MiniPlayerProps {
  onExpand: () => void;
}

export function MiniPlayer({ onExpand }: MiniPlayerProps) {
  const ui = useTheme();
  const player = useAppStore((s) => s.player);
  const setPlayer = useAppStore((s) => s.setPlayer);

  if (!player.track) return null;

  const togglePlay = () => {
    setPlayer({ playing: !player.playing });
  };

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: ui.g.c1, borderColor: ui.a.mid },
      ]}
    >
      <TouchableOpacity
        style={styles.info}
        onPress={onExpand}
        accessibilityLabel="Ouvrir le lecteur"
      >
        <View style={[styles.icon, { backgroundColor: ui.a.mid }]}>
          <Text style={[styles.iconText, { color: ui.a.onAccent }]}>♪</Text>
        </View>
        <View style={styles.trackInfo}>
          <Text
            style={[styles.title, { color: ui.g.txt }]}
            numberOfLines={1}
          >
            {player.track.title}
          </Text>
          <View style={[styles.progressTrack, { backgroundColor: ui.g.chip }]}>
            <View
              style={[
                styles.progressFill,
                { width: `${player.progress}%`, backgroundColor: ui.a.mid },
              ]}
            />
          </View>
        </View>
      </TouchableOpacity>

      <TouchableOpacity
        onPress={togglePlay}
        style={styles.controlBtn}
        accessibilityLabel={player.playing ? 'Pause' : 'Lecture'}
      >
        <Text style={[styles.controlIcon, { color: ui.a.text }]}>
          {player.playing ? '⏸' : '▶'}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 80,
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    padding: 10,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  info: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconText: {
    fontSize: 18,
  },
  trackInfo: {
    flex: 1,
    marginLeft: 12,
  },
  title: {
    fontSize: 14,
    fontWeight: '500',
    marginBottom: 4,
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressFill: {
    height: 4,
    borderRadius: 2,
  },
  controlBtn: {
    padding: 12,
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlIcon: {
    fontSize: 20,
  },
});
