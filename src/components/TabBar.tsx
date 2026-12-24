import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme } from '../hooks/useTheme';

export type TabId = 'accueil' | 'musique' | 'appareil' | 'reglages';

interface TabBarProps {
  activeTab: TabId;
  onTabChange: (tab: TabId) => void;
}

const TABS: { id: TabId; label: string; icon: string }[] = [
  { id: 'accueil', label: 'Accueil', icon: '🏠' },
  { id: 'musique', label: 'Musique', icon: '🎵' },
  { id: 'appareil', label: 'Appareil', icon: '📱' },
  { id: 'reglages', label: 'Réglages', icon: '⚙️' },
];

export function TabBar({ activeTab, onTabChange }: TabBarProps) {
  const ui = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: ui.g.c2, borderColor: ui.g.line }]}>
      {TABS.map((tab) => {
        const active = activeTab === tab.id;
        return (
          <TouchableOpacity
            key={tab.id}
            style={styles.tab}
            onPress={() => onTabChange(tab.id)}
            accessibilityLabel={`Onglet ${tab.label}`}
            accessibilityState={{ selected: active }}
          >
            <Text
              style={[
                styles.icon,
                { color: active ? ui.a.text : ui.g.icon },
              ]}
            >
              {tab.icon}
            </Text>
            <Text
              style={[
                styles.label,
                { color: active ? ui.a.text : ui.g.icon },
                active && styles.labelActive,
              ]}
            >
              {tab.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: 8,
    paddingBottom: 20,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    minHeight: 56,
    justifyContent: 'center',
  },
  icon: {
    fontSize: 22,
    marginBottom: 4,
  },
  label: {
    fontSize: 11,
  },
  labelActive: {
    fontWeight: '600',
  },
};
