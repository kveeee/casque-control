import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useTheme } from '../hooks/useTheme';
import { Section } from '../components/Section';
import { AccentButton } from '../components/AccentButton';
import type { DeviceOutput } from '../types';

// Module natif pour les sorties audio
let CasqueAudio: any = null;
try {
  CasqueAudio = require('../../modules/casque-audio').default;
} catch (e) {}

export function AppareilScreen() {
  const ui = useTheme();
  const [outputs, setOutputs] = useState<DeviceOutput[]>([]);
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState(false);
  const [deviceName, setDeviceName] = useState<string>('');

  const refresh = async () => {
    if (!CasqueAudio?.listOutputs) return;
    setBusy(true);
    try {
      const outs = await CasqueAudio.listOutputs();
      setOutputs(outs || []);
      const bt = (outs || []).find((o: DeviceOutput) => o.bluetooth);
      if (bt) {
        setConnected(true);
        setDeviceName(bt.name || 'Casque Bluetooth');
      } else {
        setConnected(false);
        setDeviceName('');
      }
    } catch (e) {
      console.error(e);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  const getDeviceIcon = (o: DeviceOutput) => {
    if (o.bluetooth) return '🎧';
    if (o.wired) return '🔌';
    return '📻';
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={[styles.title, { color: ui.a.text }]}>Appareil</Text>

      <Section
        icon="📱"
        title="Sorties audio"
        sub={connected ? `Connecté : ${deviceName}` : 'Aucun appareil connecté'}
      >
        {busy ? (
          <ActivityIndicator color={ui.a.mid} style={styles.loader} />
        ) : outputs.length === 0 ? (
          <View style={styles.empty}>
            <Text style={[styles.emptyText, { color: ui.g.sub }]}>
              Aucun périphérique audio détecté
            </Text>
            <AccentButton onPress={refresh} style={styles.refreshBtn}>
              🔄 Revérifier
            </AccentButton>
          </View>
        ) : (
          <View>
            {outputs.map((o, i) => (
              <View
                key={i}
                style={[styles.deviceRow, { borderBottomColor: ui.g.line }]}
              >
                <Text style={styles.deviceIcon}>{getDeviceIcon(o)}</Text>
                <View style={styles.deviceInfo}>
                  <Text style={[styles.deviceName, { color: ui.g.txt }]}>{o.name}</Text>
                  <Text style={[styles.deviceType, { color: ui.g.sub }]}>
                    {o.bluetooth ? 'Bluetooth' : o.wired ? 'Filaire' : o.type}
                  </Text>
                </View>
                {o.bluetooth && connected && (
                  <View style={[styles.badge, { backgroundColor: ui.a.mid }]}>
                    <Text style={[styles.badgeText, { color: ui.a.onAccent }]}>Connecté</Text>
                  </View>
                )}
              </View>
            ))}
            <AccentButton onPress={refresh} style={styles.refreshBtn}>
              🔄 Revérifier
            </AccentButton>
          </View>
        )}
      </Section>

      <Section icon="ℹ️" title="Informations" sub="Détails du périphérique">
        <View style={styles.infoRow}>
          <Text style={[styles.infoLabel, { color: ui.g.sub }]}>Statut</Text>
          <Text style={[styles.infoValue, { color: ui.g.txt }]}>
            {connected ? '✅ Connecté' : '❌ Déconnecté'}
          </Text>
        </View>
        {connected && (
          <View style={styles.infoRow}>
            <Text style={[styles.infoLabel, { color: ui.g.sub }]}>Nom</Text>
            <Text style={[styles.infoValue, { color: ui.g.txt }]}>{deviceName}</Text>
          </View>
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
  loader: {
    marginVertical: 20,
  },
  empty: {
    alignItems: 'center',
    paddingVertical: 24,
  },
  emptyText: {
    fontSize: 14,
    marginBottom: 16,
  },
  refreshBtn: {
    marginTop: 12,
  },
  deviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  deviceIcon: {
    fontSize: 24,
    marginRight: 12,
  },
  deviceInfo: {
    flex: 1,
  },
  deviceName: {
    fontSize: 15,
    fontWeight: '500',
  },
  deviceType: {
    fontSize: 13,
    marginTop: 2,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  infoLabel: {
    fontSize: 14,
  },
  infoValue: {
    fontSize: 14,
    fontWeight: '500',
  },
});
