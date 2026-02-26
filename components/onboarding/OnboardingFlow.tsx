import { useAuth } from '@/contexts/auth-context';
import { OnboardingStep } from '@/lib/onboarding-service';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

interface OnboardingFlowProps {
  onComplete: () => void;
}

export function OnboardingFlow({ onComplete }: OnboardingFlowProps) {
  const { user, onboardingStep, checkOnboardingStatus } = useAuth();

  const handleComplete = async () => {
    await checkOnboardingStatus();
    onComplete();
  };

  const renderStepContent = () => {
    switch (onboardingStep) {
      case OnboardingStep.WELCOME:
        return (
          <View style={styles.stepContainer}>
            <Text style={styles.title}>Welcome to Semestra!</Text>
            <Text style={styles.subtitle}>Let's get you set up for success</Text>
          </View>
        );
      
      case OnboardingStep.PROFILE_SETUP:
        return (
          <View style={styles.stepContainer}>
            <Text style={styles.title}>Set Up Your Profile</Text>
            <Text style={styles.subtitle}>Tell us a bit about yourself</Text>
          </View>
        );
      
      case OnboardingStep.COURSE_SELECTION:
        return (
          <View style={styles.stepContainer}>
            <Text style={styles.title}>Choose Your Course</Text>
            <Text style={styles.subtitle}>Select your academic program</Text>
          </View>
        );
      
      case OnboardingStep.ACADEMIC_INFO:
        return (
          <View style={styles.stepContainer}>
            <Text style={styles.title}>Academic Information</Text>
            <Text style={styles.subtitle}>Set your academic year and preferences</Text>
          </View>
        );
      
      case OnboardingStep.GROUP_SELECTION:
        return (
          <View style={styles.stepContainer}>
            <Text style={styles.title}>Join a Group</Text>
            <Text style={styles.subtitle}>Connect with your classmates</Text>
          </View>
        );
      
      default:
        return null;
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.progressContainer}>
        <View style={styles.progressBar}>
          <View style={[styles.progressFill, { width: '60%' }]} />
        </View>
        <Text style={styles.progressText}>Step 3 of 5</Text>
      </View>
      
      {renderStepContent()}
      
      <View style={styles.actions}>
        <Text style={styles.skipText}>Skip for now</Text>
        <Text style={styles.nextText} onPress={handleComplete}>
          Continue
        </Text>
      </View>

      <View style={styles.signUpRow}>
        <Text style={styles.signUpText}>New here?</Text>
        <Text style={styles.signUpLink} onPress={() => router.push('/auth?mode=signup')}>
          Sign Up
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 20,
    backgroundColor: '#fff',
  },
  progressContainer: {
    alignItems: 'center',
    marginBottom: 40,
  },
  progressBar: {
    width: '100%',
    height: 4,
    backgroundColor: '#E5E7EB',
    borderRadius: 2,
    marginBottom: 8,
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#3B82F6',
    borderRadius: 2,
  },
  progressText: {
    fontSize: 14,
    color: '#6B7280',
  },
  stepContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#1F2937',
    textAlign: 'center',
    marginBottom: 16,
  },
  subtitle: {
    fontSize: 16,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 24,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 20,
  },
  signUpRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: 14,
    gap: 8,
  },
  signUpText: {
    fontSize: 14,
    color: '#6B7280',
  },
  signUpLink: {
    fontSize: 14,
    color: '#3B82F6',
    fontWeight: '600',
  },
  skipText: {
    fontSize: 16,
    color: '#6B7280',
  },
  nextText: {
    fontSize: 16,
    color: '#3B82F6',
    fontWeight: '600',
  },
});

export default OnboardingFlow;
