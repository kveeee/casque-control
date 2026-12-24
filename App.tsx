import React, { useState } from 'react';
import { View, StyleSheet, StatusBar, SafeAreaView } from 'react-native';
import { useTheme } from './src/hooks/useTheme';
import { TabBar, TabId } from './src/components/TabBar';
import { MiniPlayer } from './src/components/MiniPlayer';
import { AccueilScreen } from './src/screens/AccueilScreen';
import { MusiqueScreen } from './src/screens/MusiqueScreen';
import { AppareilScreen } from './src/screens/AppareilScreen';
import { ReglagesScreen } from './src/screens/ReglagesScreen';
import { AudioScreen } from './src/screens/AudioScreen';

type ScreenId = TabId | 'audio';

export default function App() {
  const ui = useTheme();
  const [tab, setTab] = useState<ScreenId>('accueil');
  const [playerExpanded, setPlayerExpanded] = useState(false);

  const renderScreen = () => {
    switch (tab) {
      case 'accueil':
        return <AccueilScreen onNavigate={(t) => setTab(t as ScreenId)} />;
      case 'musique':
        return <MusiqueScreen />;
      case 'appareil':
        return <AppareilScreen />;
      case 'reglages':
        return <ReglagesScreen />;
      case 'audio':
        return <AudioScreen />;
      default:
        return <AccueilScreen onNavigate={(t) => setTab(t as ScreenId)} />;
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: ui.g.bg }]}>
      <StatusBar barStyle={ui.dark ? 'light-content' : 'dark-content'} />

      <View style={styles.content}>{renderScreen()}</View>

      <MiniPlayer onExpand={() => setPlayerExpanded(true)} />

      <TabBar activeTab={tab as TabId} onTabChange={setTab} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
});
