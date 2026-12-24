import React from 'react';
import { View, Text, Switch, StyleSheet } from 'react-native';
import { useTheme } from '../hooks/useTheme';

interface ToggleRowProps {
  label: string;
  desc?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}

export function ToggleRow({ label, desc, value, onChange, disabled }: ToggleRowProps) {
  const ui = useTheme();
  return (
    <View style={styles.row}>
      <View style={styles.textContainer}>
        <Text style={[styles.label, { color: ui.g.txt }]}>{label}</Text>
        {desc && <Text style={[styles.desc, { color: ui.g.sub }]}>{desc}</Text>}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ false: ui.g.chip, true: ui.a.mid }}
        thumbColor={value ? ui.a.onAccent : ui.g.sub}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    minHeight: 56,
  },
  textContainer: {
    flex: 1,
    paddingRight: 16,
  },
  label: {
    fontSize: 15,
  },
  desc: {
    fontSize: 13,
    marginTop: 4,
  },
});
