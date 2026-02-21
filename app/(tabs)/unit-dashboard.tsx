import { AIChartsInterface } from '@/components/ai/ai-charts-interface';
import { AITutorFab } from '@/components/ai/ai-tutor-fab';
import { AITutorModal } from '@/components/ai/ai-tutor-modal';
import { UnitBulletinTab } from '@/components/tabs/unit-bulletin-tab';
import { VaultTab } from '@/components/tabs/vault-tab';
import { createMaterialTopTabNavigator } from '@react-navigation/material-top-tabs';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const { width } = Dimensions.get('window');
const Tab = createMaterialTopTabNavigator();

type Unit = {
  id: string;
  name: string;
  code: string;
};

// Current semester/year - set by admin
const CURRENT_ACADEMIC_PERIOD = {
  year: 2,
  semester: 2,
};

const CURRENT_UNITS: Unit[] = [
  { id: 'u8', name: 'Linear Algebra', code: 'MAT 202' },
  { id: 'u9', name: 'Operating Systems', code: 'CS 302' },
  { id: 'u10', name: 'Database Systems', code: 'CS 303' },
];

function FadeIn({ delay = 0, children, style }: { delay?: number; children: React.ReactNode; style?: any }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const tx = useRef(new Animated.Value(10)).current;
  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 500, delay, useNativeDriver: true }),
      Animated.timing(tx, { toValue: 0, duration: 500, delay, useNativeDriver: true }),
    ]).start();
  }, []);
  return <Animated.View style={[style, { opacity, transform: [{ translateY: tx }] }]}>{children}</Animated.View>;
}

function CurrentUnitsView({ onSelectUnit }: { onSelectUnit: (unit: Unit) => void }) {
  const [selectedUnit, setSelectedUnit] = useState<string | null>(null);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.grid} pointerEvents="none">
        {Array.from({ length: 8 }).map((_, i) => (
          <View key={i} style={[styles.gridLine, { left: (width / 8) * i }]} />
        ))}
      </View>
      <View style={styles.glow} pointerEvents="none" />

      <LinearGradient colors={['#000000', '#050f05', '#000000']} style={styles.gradient}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          <FadeIn delay={0} style={styles.header}>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>◈ YEAR {CURRENT_ACADEMIC_PERIOD.year} • SEMESTER {CURRENT_ACADEMIC_PERIOD.semester}</Text>
            </View>
            <Text style={styles.title}>Current{'\n'}Units</Text>
            <View style={styles.titleLine} />
            <Text style={styles.subtitle}>{CURRENT_UNITS.length} active units</Text>
          </FadeIn>

          <FadeIn delay={100} style={styles.tree}>
            {CURRENT_UNITS.map((unit, index) => (
              <TouchableOpacity
                key={unit.id}
                onPress={() => {
                  setSelectedUnit(unit.id);
                  onSelectUnit(unit);
                }}
                activeOpacity={0.7}
              >
                <View style={[styles.unitCard, selectedUnit === unit.id && styles.unitCardSelected]}>
                  <View style={styles.unitIcon}>
                    <Text style={styles.unitIconText}>◈</Text>
                  </View>
                  <View style={styles.unitInfo}>
                    <Text style={styles.unitName}>{unit.name}</Text>
                    <Text style={styles.unitCode}>{unit.code}</Text>
                  </View>
                  <Text style={styles.unitArrow}>›</Text>
                </View>
              </TouchableOpacity>
            ))}
          </FadeIn>

          <View style={{ height: 48 }} />
        </ScrollView>
      </LinearGradient>
    </SafeAreaView>
  );
}

function UnitDashboard({ unit }: { unit: Unit }) {
  const [showAITutor, setShowAITutor] = useState(false);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.grid} pointerEvents="none">
        {Array.from({ length: 8 }).map((_, i) => (
          <View key={i} style={[styles.gridLine, { left: (width / 8) * i }]} />
        ))}
      </View>
      <View style={styles.glow} pointerEvents="none" />

      <LinearGradient colors={['#000000', '#050f05', '#000000']} style={styles.gradient}>
        <FadeIn delay={0} style={styles.dashHeader}>
          <View style={styles.unitMeta}>
            <View style={styles.unitBadge}>
              <Text style={styles.unitBadgeText}>◈ {unit.code}</Text>
            </View>
          </View>
          <Text style={styles.dashUnitName}>{unit.name}</Text>
          <View style={styles.unitLine} />
          <Text style={styles.unitSub}>Unit Channel</Text>
        </FadeIn>

        <Tab.Navigator
          screenOptions={{
            tabBarActiveTintColor: '#10b981',
            tabBarInactiveTintColor: '#3a3a3a',
            tabBarIndicatorStyle: { backgroundColor: '#10b981', height: 1 },
            tabBarStyle: { backgroundColor: '#080808', borderBottomWidth: 1, borderBottomColor: '#141414' },
            tabBarLabelStyle: { fontSize: 9, fontWeight: '700', letterSpacing: 1.5 },
          }}
        >
          <Tab.Screen name="Bulletin" children={() => <UnitBulletinTab unitId={unit.id} />} />
          <Tab.Screen name="Vault" component={VaultTab} />
          <Tab.Screen name="AI" component={AIChartsInterface} />
        </Tab.Navigator>

        <AITutorFab isVisible={true} onPress={() => setShowAITutor(true)} />
        <AITutorModal isVisible={showAITutor} onClose={() => setShowAITutor(false)} unitName={unit.name} />
      </LinearGradient>
    </SafeAreaView>
  );
}

export default function UnitExplorer() {
  const [selectedUnit, setSelectedUnit] = useState<Unit | null>(null);

  if (selectedUnit) {
    return <UnitDashboard unit={selectedUnit} />;
  }

  return <CurrentUnitsView onSelectUnit={setSelectedUnit} />;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  gradient: { flex: 1 },
  grid: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 0 },
  gridLine: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(16,185,129,0.03)' },
  glow: { position: 'absolute', top: -100, right: -60, width: 260, height: 260, borderRadius: 130, backgroundColor: 'rgba(16,185,129,0.06)', zIndex: 0 },
  scroll: { paddingHorizontal: 20, paddingTop: 8 },
  header: { paddingTop: 16, paddingBottom: 32 },
  badge: { alignSelf: 'flex-start', borderWidth: 1, borderColor: 'rgba(16,185,129,0.35)', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 2, marginBottom: 20 },
  badgeText: { fontSize: 10, color: '#10b981', fontWeight: '700', letterSpacing: 2.5 },
  title: { fontSize: 48, fontWeight: '900', color: '#ffffff', letterSpacing: -1.5, lineHeight: 52, marginBottom: 14 },
  titleLine: { width: 48, height: 2, backgroundColor: '#10b981', marginBottom: 12 },
  subtitle: { fontSize: 12, color: '#4a4a4a', letterSpacing: 1, textTransform: 'uppercase' },
  tree: { backgroundColor: '#080808', borderRadius: 2, borderWidth: 1, borderColor: '#141414', padding: 16 },
  unitCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#0a0a0f', borderRadius: 8, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: '#1e1e1e' },
  unitCardSelected: { backgroundColor: 'rgba(16,185,129,0.08)', borderColor: '#10b981' },
  unitIcon: { width: 40, height: 40, borderRadius: 8, backgroundColor: '#10b981', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  unitIconText: { fontSize: 18, color: '#000000' },
  unitInfo: { flex: 1 },
  unitName: { fontSize: 14, fontWeight: '600', color: '#ffffff', marginBottom: 4 },
  unitCode: { fontSize: 11, color: '#6b7280', letterSpacing: 1 },
  unitArrow: { fontSize: 20, color: '#3a3a3a' },
  dashHeader: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 20 },
  unitMeta: { marginBottom: 12 },
  unitBadge: { alignSelf: 'flex-start', borderWidth: 1, borderColor: 'rgba(16,185,129,0.35)', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 2 },
  unitBadgeText: { fontSize: 10, color: '#10b981', fontWeight: '700', letterSpacing: 2 },
  dashUnitName: { fontSize: 32, fontWeight: '900', color: '#ffffff', letterSpacing: -0.8, lineHeight: 36, marginBottom: 12 },
  unitLine: { width: 36, height: 2, backgroundColor: '#10b981', marginBottom: 8 },
  unitSub: { fontSize: 11, color: '#4a4a4a', letterSpacing: 1.5, textTransform: 'uppercase' },
});
