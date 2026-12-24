import React from 'react';
import { TouchableOpacity, Text, StyleSheet } from 'react-native';
import { useTheme } from '../hooks/useTheme';

interface ChipProps {
  active?: boolean;
  onPress?: () => void;
  children: React.ReactNode;
}

export function Chip({ active, onPress, children }: ChipProps) {
  const ui = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[
        styles.chip,
        active
          ? { backgroundColor: ui.a.mid }
          : { backgroundColor: 'transparent', borderColor: ui.g.chip, borderWidth: 1 },
      ]}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
    >
      <Text
        style={[
          styles.text,
          { color: active ? ui.a.onAccent : ui.g.sub },
          active && styles.textActive,
        ]}
      >
        {children}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  chip: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginRight: 8,
    marginBottom: 8,
    minHeight: 44, // Touch target minimum
    justifyContent: 'center',
  },
  text: {
    fontSize: 14,
  },
  textActive: {
    fontWeight: '600',
  },
});
