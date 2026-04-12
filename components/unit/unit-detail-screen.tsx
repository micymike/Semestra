import { UnitBulletinTab } from "@/components/tabs/unit-bulletin-tab";
import { VaultTab } from "@/components/tabs/vault-tab";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { createMaterialTopTabNavigator } from "@react-navigation/material-top-tabs";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useRef } from "react";
import {
    Animated,
    Dimensions,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
    Platform
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const { width, height } = Dimensions.get("window");
const Tab = createMaterialTopTabNavigator();

type Unit = {
    id: string;
    name: string;
    code: string;
};

function FadeIn({ delay = 0, children, style }: { delay?: number; children: React.ReactNode; style?: any; }) {
    const opacity = useRef(new Animated.Value(0)).current;
    const tx = useRef(new Animated.Value(15)).current;
    useEffect(() => {
        Animated.parallel([
            Animated.timing(opacity, { toValue: 1, duration: 600, delay, useNativeDriver: true }),
            Animated.timing(tx, { toValue: 0, duration: 600, delay, useNativeDriver: true }),
        ]).start();
    }, []);
    return (
        <Animated.View style={[style, { opacity, transform: [{ translateY: tx }] }]}>
            {children}
        </Animated.View>
    );
}

export function UnitDetailScreen({ unit, onBack }: { unit: Unit; onBack: () => void }) {
    return (
        <SafeAreaView style={styles.container}>
            {/* Background Architecture */}
            <View style={styles.grid} pointerEvents="none">
                {Array.from({ length: 12 }).map((_, i) => (
                    <View key={`v-${i}`} style={[styles.gridLineV, { left: (width / 12) * i }]} />
                ))}
                {Array.from({ length: 20 }).map((_, i) => (
                    <View key={`h-${i}`} style={[styles.gridLineH, { top: (height / 20) * i }]} />
                ))}
            </View>

            <LinearGradient
                colors={["#000000", "#050f05", "#000000"]}
                style={styles.gradient}
            >
                {/* Header Section */}
                <View style={styles.header}>
                    <FadeIn delay={100}>
                        <TouchableOpacity style={styles.backButton} onPress={onBack} activeOpacity={0.7}>
                            <View style={styles.backIconCircle}>
                                <IconSymbol name="chevron.left" size={14} color="#10b981" />
                            </View>
                            <Text style={styles.backText}>ACADEMIC ARCHIVE</Text>
                        </TouchableOpacity>

                        <View style={styles.unitInfo}>
                            <View style={styles.unitBadge}>
                                <Text style={styles.unitBadgeText}>{unit.code}</Text>
                            </View>
                            <Text style={styles.unitName} numberOfLines={2}>{unit.name}</Text>
                            <View style={styles.metaRow}>
                                <View style={styles.statusDot} />
                                <Text style={styles.unitSubtitle}>Active Learning Channel</Text>
                            </View>
                        </View>
                    </FadeIn>
                </View>

                {/* Tab Navigator */}
                <View style={styles.tabContainer}>
                    <Tab.Navigator
                        id="unit-tabs"
                        screenOptions={{
                            tabBarActiveTintColor: "#10b981",
                            tabBarInactiveTintColor: "#4b5563",
                            tabBarIndicatorStyle: { 
                                backgroundColor: "#10b981", 
                                height: 3,
                                borderRadius: 1.5,
                            },
                            tabBarStyle: {
                                backgroundColor: "rgba(0,0,0,0.5)",
                                borderBottomWidth: 1,
                                borderBottomColor: "rgba(255,255,255,0.05)",
                                elevation: 0,
                                shadowOpacity: 0,
                                marginHorizontal: 20,
                            },
                            tabBarLabelStyle: {
                                fontSize: 10,
                                fontWeight: "800",
                                letterSpacing: 2,
                                textTransform: "uppercase",
                            },
                            tabBarItemStyle: {
                                paddingVertical: 12,
                                flexDirection: 'row',
                            },
                            tabBarShowIcon: true,
                        }}
                    >
                        <Tab.Screen
                            name="Bulletin"
                            children={() => <UnitBulletinTab unitId={unit.id} />}
                            options={{
                                tabBarIcon: ({ color }) => (
                                    <IconSymbol name="megaphone" size={14} color={color} />
                                ),
                            }}
                        />
                        <Tab.Screen
                            name="Vault"
                            children={() => <VaultTab unitId={unit.id} />}
                            options={{
                                tabBarIcon: ({ color }) => (
                                    <IconSymbol name="folder" size={14} color={color} />
                                ),
                            }}
                        />
                    </Tab.Navigator>
                </View>
            </LinearGradient>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: { 
        flex: 1, 
        backgroundColor: "#000000" 
    },
    gradient: { 
        flex: 1 
    },
    grid: {
        ...StyleSheet.absoluteFillObject,
        opacity: 0.04,
    },
    gridLineV: { 
        position: "absolute",
        top: 0,
        bottom: 0,
        width: 1, 
        backgroundColor: "#10b981" 
    },
    gridLineH: { 
        position: "absolute",
        left: 0,
        right: 0,
        height: 1, 
        backgroundColor: "#10b981" 
    },
    header: {
        paddingHorizontal: 24,
        paddingTop: 16,
        paddingBottom: 24,
        borderBottomWidth: 1,
        borderBottomColor: 'rgba(16,185,129,0.1)',
    },
    backButton: { 
        flexDirection: "row", 
        alignItems: "center", 
        marginBottom: 24,
    },
    backIconCircle: {
        width: 24,
        height: 24,
        borderRadius: 12,
        backgroundColor: 'rgba(16,185,129,0.1)',
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 10,
        borderWidth: 1,
        borderColor: 'rgba(16,185,129,0.2)',
    },
    backText: { 
        color: "#6b7280", 
        fontWeight: "700", 
        fontSize: 10,
        letterSpacing: 2,
    },
    unitInfo: {
        gap: 8,
    },
    unitBadge: {
        alignSelf: 'flex-start',
        borderLeftWidth: 2,
        borderLeftColor: "#10b981",
        paddingLeft: 10,
        marginBottom: 4,
    },
    unitBadgeText: {
        fontSize: 12,
        color: "#10b981",
        fontWeight: "800",
        letterSpacing: 2,
    },
    unitName: { 
        color: "#ffffff", 
        fontSize: 28, 
        fontWeight: "800",
        lineHeight: 34,
        letterSpacing: -0.5,
    },
    metaRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 4,
    },
    statusDot: {
        width: 6,
        height: 6,
        borderRadius: 3,
        backgroundColor: '#10b981',
        marginRight: 8,
        shadowColor: '#10b981',
        shadowRadius: 4,
        shadowOpacity: 0.5,
    },
    unitSubtitle: { 
        color: "#4b5563", 
        fontSize: 12,
        fontWeight: "600",
        letterSpacing: 0.5,
        textTransform: 'uppercase',
    },
    tabContainer: {
        flex: 1,
    },
});