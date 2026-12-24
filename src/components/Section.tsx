import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../hooks/useTheme';
import { Card } from './Card';

interface SectionProps {
  icon: string;
  title: string;
  sub?: string;
  children: React.ReactNode;
}

export function Section({ icon, title, sub, children }: SectionProps) {
  const ui = useTheme();
  return (
    <Card style={styles.section}>
      <View style={styles.header}>
        <Text style={[styles.icon, { color: ui.a.mid }]}>{icon}</Text>
        <View style={styles.titleContainer}>
          <Text style={[styles.title, { color: ui.g.txt }]}>{title}</Text>
          {sub && <Text style={[styles.sub, { color: ui.g.sub }]}>{sub}</Text>}
        </View>
      </View>
      {children}
    </Card>
  );
}

const styles = StyleSheet.create({
  section: {
    marginBottom: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  icon: {
    fontSize: 20,
    marginRight: 10,
  },
  titleContainer: {
    flex: 1,
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
  },
  sub: {
    fontSize: 13,
    marginTop: 2,
  },
});
