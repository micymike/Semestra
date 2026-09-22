import React, { useState } from 'react';
import { Dimensions, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { otpService } from '@/lib/otp-service';

const { width } = Dimensions.get('window');

interface OTPVerificationScreenProps {
  email: string;
  onVerified: () => void;
  onBack: () => void;
}

export default function OTPVerificationScreen({ email, onVerified, onBack }: OTPVerificationScreenProps) {
  const [otp, setOtp] = useState(['', '', '', '', '', '', '', '', '']);
  const [loading, setLoading] = useState(false);
  const [timeLeft, setTimeLeft] = useState(600); // 10 minutes in seconds

  React.useEffect(() => {
    if (timeLeft > 0) {
      const timer = setTimeout(() => {
        setTimeLeft(prev => Math.max(0, prev - 1));
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [timeLeft]);

  const handleOTPChange = (value: string, index: number) => {
    const newOtp = [...otp];
    newOtp[index] = value.slice(-1); // Only keep last character
    setOtp(newOtp);
    
    // Auto-focus next input
    if (value && index < 5) {
      const nextInput = index + 1;
      // In a real implementation, you'd focus the next input
    }
  };

  const handleVerify = async () => {
    const code = otp.join('');
    
    if (code.length !== 6) {
      Alert.alert('Invalid Code', 'Please enter all 6 digits');
      return;
    }

    setLoading(true);
    try {
      const result = await otpService.verifyOTP(email, code);
      
      if (result.success) {
        Alert.alert(
          'Success!',
          'Account verified successfully!',
          [{ text: 'Continue', onPress: onVerified }]
        );
      } else {
        Alert.alert('Error', result.error || 'Verification failed');
      }
    } catch (error) {
      Alert.alert('Error', 'An unexpected error occurred');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    try {
      const result = await otpService.sendOTP(email);
      
      if (result.success) {
        Alert.alert('Code Sent', 'A new verification code has been sent to your email');
        setTimeLeft(600); // Reset timer
      } else {
        Alert.alert('Error', result.error || 'Failed to send code');
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to resend code');
    }
  };

  const formatTime = (seconds: number) => {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Background grid */}
      <View style={styles.grid} pointerEvents="none">
        {Array.from({ length: 8 }).map((_, i) => (
          <View key={i} style={[styles.gridLine, { left: (width / 8) * i }]} />
        ))}
      </View>
      <View style={styles.glowOrb} pointerEvents="none" />

      <LinearGradient
        colors={['#000000', '#050f05', '#000000']}
        style={styles.gradient}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.keyboardView}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Header */}
            <View style={styles.header}>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>◧ VERIFY</Text>
              </View>
              <Text style={styles.title}>Verify Your Email</Text>
              <View style={styles.titleLine} />
              <Text style={styles.subtitle}>
                Enter the 6-digit code sent to {email}
              </Text>
            </View>

            {/* Timer */}
            {timeLeft > 0 && (
              <View style={styles.timerContainer}>
                <Text style={styles.timerText}>Code expires in {formatTime(timeLeft)}</Text>
              </View>
            )}

            {/* OTP Input */}
            <View style={styles.otpContainer}>
              {otp.map((digit, index) => (
                <TextInput
                  key={index}
                  style={styles.otpInput}
                  value={digit}
                  onChangeText={(value) => handleOTPChange(value, index)}
                  keyboardType="number-pad"
                  maxLength={1}
                  secureTextEntry={false}
                  autoFocus={index === 0}
                  selectTextOnFocus
                />
              ))}
            </View>

            {/* Verify Button */}
            <TouchableOpacity
              style={[styles.verifyButton, loading && styles.buttonDisabled]}
              onPress={handleVerify}
              disabled={loading || otp.join('').length !== 6}
            >
              <LinearGradient
                colors={loading ? ['#3a3a3a', '#2a2a2a'] : ['#10b981', '#059669']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.buttonGradient}
              >
                <Text style={styles.buttonText}>
                  {loading ? 'Verifying...' : 'Verify Account'}
                </Text>
              </LinearGradient>
            </TouchableOpacity>

            {/* Resend */}
            <View style={styles.resendContainer}>
              <Text style={styles.resendText}>
                {timeLeft > 0 ? "Didn't receive the code?" : "Code expired?"}
              </Text>
              <TouchableOpacity onPress={handleResend} disabled={timeLeft > 540}>
                <Text style={styles.resendLink}>
                  {timeLeft > 0 ? 'Resend Code' : 'Send New Code'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Back */}
            <TouchableOpacity style={styles.backButton} onPress={onBack}>
              <Text style={styles.backText}>← Back to Login</Text>
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </LinearGradient>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  gradient: {
    flex: 1,
  },
  grid: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 0,
  },
  gridLine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: 'rgba(16,185,129,0.03)',
  },
  glowOrb: {
    position: 'absolute',
    bottom: -80,
    left: -60,
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: 'rgba(16,185,129,0.05)',
    zIndex: 0,
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 40,
  },
  header: {
    alignItems: 'center',
    marginBottom: 40,
  },
  badge: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.35)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 2,
    marginBottom: 20,
  },
  badgeText: {
    fontSize: 10,
    color: '#10b981',
    fontWeight: '700',
    letterSpacing: 2.5,
  },
  title: {
    fontSize: 48,
    fontWeight: '900',
    color: '#ffffff',
    letterSpacing: -1.5,
    marginBottom: 8,
  },
  titleLine: {
    width: 40,
    height: 2,
    backgroundColor: '#10b981',
    marginBottom: 12,
  },
  subtitle: {
    fontSize: 12,
    color: '#4a4a4a',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  timerContainer: {
    alignItems: 'center',
    marginBottom: 30,
  },
  timerText: {
    fontSize: 14,
    color: '#6a6a6a',
  },
  otpContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginBottom: 40,
    gap: 12,
  },
  otpInput: {
    width: 50,
    height: 60,
    backgroundColor: '#0a0a0f',
    borderWidth: 1,
    borderColor: '#1e1e1e',
    borderRadius: 8,
    fontSize: 24,
    fontWeight: '600',
    color: '#ffffff',
    textAlign: 'center',
  },
  verifyButton: {
    borderRadius: 8,
    overflow: 'hidden',
    marginBottom: 20,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonGradient: {
    paddingHorizontal: 24,
    paddingVertical: 16,
    alignItems: 'center',
  },
  buttonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#ffffff',
  },
  resendContainer: {
    alignItems: 'center',
    marginBottom: 20,
  },
  resendText: {
    fontSize: 14,
    color: '#6a6a6a',
  },
  resendLink: {
    fontSize: 14,
    fontWeight: '600',
    color: '#10b981',
  },
  backButton: {
    alignItems: 'center',
  },
  backText: {
    fontSize: 14,
    color: '#6a6a6a',
  },
});
