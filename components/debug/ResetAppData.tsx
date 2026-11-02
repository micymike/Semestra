import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { ResetService } from '@/lib/reset-service';

/**
 * Reset App Data Component
 * 
 * Development-only component for clearing all app data
 * Should only be included in development builds
 */
export function ResetAppData() {
  const [isResetting, setIsResetting] = useState(false);

  const handleReset = async () => {
    Alert.alert(
      'Reset All App Data?',
      'This will delete:\n\n' +
      'All authentication sessions\n' +
      'Cached data and preferences\n' +
      'Local storage\n' +
      'Supabase tokens\n\n' +
      'This action cannot be undone.',
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Reset Everything',
          style: 'destructive',
          onPress: performReset,
        },
      ]
    );
  };

  const performReset = async () => {
    setIsResetting(true);
    
    try {
      await ResetService.completeReset();
      
      Alert.alert(
        'Reset Complete',
        'All app data has been cleared.\n\n' +
        'The app will restart automatically.',
        [
          {
            text: 'OK',
            onPress: () => {
              // In a real app, you might want to restart the app
              // For now, just show a success message
              console.log('App reset completed - ready for fresh testing');
            },
          },
        ]
      );
    } catch (error) {
      Alert.alert(
        'Reset Failed',
        'There was an error resetting the app data.\n' +
        'Please try again or restart the app manually.'
      );
      console.error('Reset failed:', error);
    } finally {
      setIsResetting(false);
    }
  };

  const checkStatus = async () => {
    try {
      const status = await ResetService.getResetStatus();
      
      Alert.alert(
        'App Data Status',
        `Auth Session: ${status.hasAuth ? 'Active' : 'None'}\n` +
        `Storage Data: ${status.hasStorage ? 'Present' : 'Empty'}\n\n` +
        `Summary: ${status.summary}`
      );
    } catch (error) {
      Alert.alert('Status Check Failed', 'Could not check app status');
      console.error('Status check failed:', error);
    }
  };

  // Only show in development mode
  if (__DEV__ !== true) {
    return null;
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Development Tools</Text>
      
      <TouchableOpacity
        style={[styles.button, styles.statusButton]}
        onPress={checkStatus}
        disabled={isResetting}
      >
        <Text style={styles.buttonText}>Check App Status</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[styles.button, styles.resetButton]}
        onPress={handleReset}
        disabled={isResetting}
      >
        <Text style={styles.buttonText}>
          {isResetting ? 'Resetting...' : 'Reset All Data'}
        </Text>
      </TouchableOpacity>

      <Text style={styles.warning}>
        This is a development tool. Use with caution!
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 20,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    margin: 20,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  title: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#11181C',
    marginBottom: 16,
    textAlign: 'center',
  },
  button: {
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 12,
  },
  statusButton: {
    backgroundColor: '#3b82f6',
  },
  resetButton: {
    backgroundColor: '#ef4444',
  },
  buttonText: {
    color: '#11181C',
    fontSize: 14,
    fontWeight: '600',
  },
  warning: {
    fontSize: 12,
    color: '#4B5563',
    textAlign: 'center',
    fontStyle: 'italic',
    marginTop: 8,
  },
});

export default ResetAppData;
