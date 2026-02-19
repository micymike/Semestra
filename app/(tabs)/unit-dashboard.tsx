import { AIChartsInterface } from '@/components/ai/ai-charts-interface';
import { AITutorFab } from '@/components/ai/ai-tutor-fab';
import { AITutorModal } from '@/components/ai/ai-tutor-modal';
import { BulletinTab } from '@/components/tabs/bulletin-tab';
import { CommonsTab } from '@/components/tabs/commons-tab';
import { VaultTab } from '@/components/tabs/vault-tab';
import { createMaterialTopTabNavigator } from '@react-navigation/material-top-tabs';
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const Tab = createMaterialTopTabNavigator();

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0a0f',
  },
  header: {
    backgroundColor: '#1a1a2e',
    borderBottomWidth: 1,
    borderBottomColor: '#16213e',
  },
  headerContent: {
    paddingHorizontal: 24,
    paddingVertical: 16,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#f8fafc',
    fontFamily: 'Georgia',
  },
  subtitle: {
    fontSize: 14,
    color: '#a0a0a0',
    marginTop: 4,
  },
});

export default function UnitDashboard() {
  const [showAITutor, setShowAITutor] = useState(false);
  const [showCharts, setShowCharts] = useState(false);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerContent}>
            <Text style={styles.title}>Unit Dashboard</Text>
            <Text style={styles.subtitle}>Academic Stream Management</Text>
          </View>
        </View>

        {/* Tab Navigation */}
        <Tab.Navigator
          screenOptions={{
            tabBarActiveTintColor: '#e94560',
            tabBarInactiveTintColor: '#a0a0a0',
            tabBarIndicatorStyle: {
              backgroundColor: '#e94560',
              height: 3,
            },
            tabBarStyle: {
              backgroundColor: '#1a1a2e',
              borderBottomWidth: 1,
              borderBottomColor: '#16213e',
            },
            tabBarLabelStyle: {
              fontFamily: 'Georgia',
              fontSize: 14,
              fontWeight: '600',
            },
          }}
        >
          <Tab.Screen
            name="Bulletin"
            component={BulletinTab}
            options={{
              tabBarLabel: 'Bulletin',
            }}
          />
          <Tab.Screen
            name="Vault"
            component={VaultTab}
            options={{
              tabBarLabel: 'Vault',
            }}
          />
          <Tab.Screen
            name="Commons"
            component={CommonsTab}
            options={{
              tabBarLabel: 'Commons',
            }}
          />
          <Tab.Screen
            name="AICharts"
            component={AIChartsInterface}
            options={{
              tabBarLabel: 'AI Analytics',
            }}
          />
        </Tab.Navigator>

        {/* AI Tutor Floating Action Button */}
        <AITutorFab
          isVisible={true}
          onPress={() => setShowAITutor(true)}
        />

        {/* AI Tutor Modal */}
        <AITutorModal
          isVisible={showAITutor}
          onClose={() => setShowAITutor(false)}
          unitName="Advanced Mathematics"
        />
      </View>
    </SafeAreaView>
  );
}
