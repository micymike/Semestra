import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Linking, Clipboard } from 'react-native';
import { Alert } from '@/lib/alert';
import { LinearGradient } from 'expo-linear-gradient';

interface AdminContactProps {
  message?: string;
  customMessage?: string;
}

const ADMIN_WHATSAPP = '+254703222614';
const ADMIN_NAME = 'Semestra Admin';

export default function AdminContact({ 
  message = 'Need help getting your class code? Contact the administrator for assistance.',
  customMessage 
}: AdminContactProps) {
  
  const handleWhatsAppContact = async () => {
    const defaultMessage = customMessage || 
      `Hi ${ADMIN_NAME}, I need help getting my class invite code. I've downloaded the Semestra app but don't have access to my class code yet. Can you please assist me?`;
    
    const whatsappUrl = `whatsapp://send?phone=${ADMIN_WHATSAPP}&text=${encodeURIComponent(defaultMessage)}`;
    
    try {
      // Try to open WhatsApp first
      const supported = await Linking.canOpenURL(whatsappUrl);
      
      if (supported) {
        await Linking.openURL(whatsappUrl);
      } else {
        // Fallback: copy number and show manual instructions
        await Linking.openURL(`tel:${ADMIN_WHATSAPP}`);
        Alert.alert(
          'WhatsApp Not Available',
          `Please contact ${ADMIN_NAME} manually:\n\n📱 WhatsApp: ${ADMIN_WHATSAPP}\n\nOr call the number above.`
        );
      }
    } catch (error) {
      console.error('Error opening WhatsApp:', error);
      Alert.alert(
        'Contact Information',
        `Please contact ${ADMIN_NAME}:\n\n📱 WhatsApp: ${ADMIN_WHATSAPP}\n\nCopy this number and message us on WhatsApp.`
      );
    }
  };

  const handleCopyNumber = async () => {
    try {
      await Clipboard.setString(ADMIN_WHATSAPP);
      Alert.alert(
        'Number Copied!',
        `📱 ${ADMIN_WHATSAPP}\n\nNumber copied to clipboard. Now open WhatsApp and paste the number to message us.`
      );
    } catch (error) {
      console.error('Error copying to clipboard:', error);
      Alert.alert(
        'Admin Contact',
        `📱 WhatsApp: ${ADMIN_WHATSAPP}\n\nCopy this number and message us on WhatsApp for assistance with your class code.`
      );
    }
  };

  return (
    <View style={styles.container}>
      <LinearGradient 
        colors={['rgba(16,185,129,0.1)', 'rgba(16,185,129,0.05)']} 
        style={styles.card}
      >
        <View style={styles.header}>
          <Text style={styles.title}>🆘 Need Help?</Text>
          <Text style={styles.subtitle}>{message}</Text>
        </View>
        
        <View style={styles.contactInfo}>
          <Text style={styles.adminName}>{ADMIN_NAME}</Text>
          <Text style={styles.phoneNumber}>{ADMIN_WHATSAPP}</Text>
        </View>
        
        <TouchableOpacity 
          style={styles.whatsappButton} 
          onPress={handleWhatsAppContact}
        >
          <Text style={styles.whatsappButtonText}>💬 Message on WhatsApp</Text>
        </TouchableOpacity>
        
        <TouchableOpacity 
          style={styles.copyButton} 
          onPress={handleCopyNumber}
        >
          <Text style={styles.copyButtonText}>📋 Copy Number</Text>
        </TouchableOpacity>
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    margin: 16,
  },
  card: {
    borderRadius: 12,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.3)',
  },
  header: {
    marginBottom: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: '#10b981',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    color: '#666',
    lineHeight: 20,
  },
  contactInfo: {
    backgroundColor: 'rgba(0,0,0,0.05)',
    borderRadius: 8,
    padding: 12,
    marginBottom: 16,
  },
  adminName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 4,
  },
  phoneNumber: {
    fontSize: 14,
    color: '#10b981',
    fontWeight: '500',
  },
  whatsappButton: {
    backgroundColor: '#25D366',
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    marginBottom: 8,
  },
  whatsappButtonText: {
    color: 'white',
    fontSize: 14,
    fontWeight: '600',
  },
  copyButton: {
    backgroundColor: 'rgba(16,185,129,0.1)',
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.3)',
  },
  copyButtonText: {
    color: '#10b981',
    fontSize: 14,
    fontWeight: '600',
  },
});
