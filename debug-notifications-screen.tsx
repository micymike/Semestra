// Debug screen for testing push notifications
// Add this screen to your app to test notifications

import {
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    View
} from "react-native";
import {
    forceNotificationPermission,
    showNotificationStatus,
    testLocalNotification,
} from "./force-notification-permission";

export default function DebugNotificationsScreen() {
  return (
    <ScrollView style={styles.container}>
      <Text style={styles.title}>🔔 Push Notifications Debug</Text>
      <Text style={styles.subtitle}>Test and configure push notifications</Text>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>📋 Status Check</Text>
        <TouchableOpacity
          style={[styles.button, styles.primary]}
          onPress={() => showNotificationStatus()}
        >
          <Text style={styles.buttonText}>Check Current Status</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>🔔 Enable Notifications</Text>
        <TouchableOpacity
          style={[styles.button, styles.success]}
          onPress={() => forceNotificationPermission()}
        >
          <Text style={styles.buttonText}>Force Permission Request</Text>
        </TouchableOpacity>
        <Text style={styles.description}>
          This will show a permission dialog and register your device for push
          notifications.
        </Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>🧪 Test Local Notification</Text>
        <TouchableOpacity
          style={[styles.button, styles.warning]}
          onPress={() => testLocalNotification()}
        >
          <Text style={styles.buttonText}>Send Test Notification</Text>
        </TouchableOpacity>
        <Text style={styles.description}>
          This will send a test notification to your device right now.
        </Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>📱 How to Use</Text>
        <Text style={styles.description}>
          1. Click "Check Current Status" to see your current notification
          settings{"\n"}
          2. Click "Force Permission Request" to enable push notifications{"\n"}
          3. Click "Send Test Notification" to verify local notifications work
          {"\n"}
          4. After enabling permissions, restart the app to register push tokens
          {"\n"}
          5. Check logs for push token registration status
        </Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>🔍 Troubleshooting</Text>
        <Text style={styles.description}>
          • If permission denied: Go to Settings &gt; Notifications &gt;
          Semestra{"\n"}• If no token appears: Restart the app after granting
          permission{"\n"}• If test notification works: Local notifications are
          working{"\n"}• If push tokens appear: Push notifications should work
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f8f9fa",
    padding: 20,
  },
  title: {
    fontSize: 24,
    fontWeight: "bold",
    color: "#1a1a1a",
    marginBottom: 8,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 16,
    color: "#666",
    marginBottom: 20,
    textAlign: "center",
  },
  section: {
    backgroundColor: "white",
    padding: 20,
    marginBottom: 20,
    borderRadius: 12,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#333",
    marginBottom: 12,
  },
  description: {
    fontSize: 14,
    color: "#666",
    lineHeight: 20,
    marginBottom: 16,
  },
  button: {
    padding: 15,
    borderRadius: 8,
    alignItems: "center",
    marginBottom: 12,
  },
  primary: {
    backgroundColor: "#007AFF",
  },
  success: {
    backgroundColor: "#10b981",
  },
  warning: {
    backgroundColor: "#f59e0b",
  },
  buttonText: {
    color: "white",
    fontSize: 16,
    fontWeight: "bold",
  },
});
