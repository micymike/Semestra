import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, StyleSheet, TouchableOpacity, View } from 'react-native';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useTheme } from '@/contexts/theme-context';
import {
  VoiceService,
  startNativeRecording,
  startWebRecording,
  type NativeRecorder,
  type WebRecorder,
} from '@/lib/voice-service';

interface VoiceInputButtonProps {
  onTranscript: (text: string) => void;
  disabled?: boolean;
  size?: number;
}

/**
 * Mic button for the tutor composer. Tap to record, tap again to stop —
 * the transcript is handed to onTranscript (the tutor sends it as a message).
 */
export function VoiceInputButton({ onTranscript, disabled, size = 22 }: VoiceInputButtonProps) {
  const { palette } = useTheme();
  const [state, setState] = useState<'idle' | 'recording' | 'working'>('idle');
  const recorder = useRef<NativeRecorder | WebRecorder | null>(null);

  const handlePress = async () => {
    if (disabled || state === 'working') return;
    try {
      if (state === 'idle') {
        recorder.current =
          Platform.OS === 'web' ? await startWebRecording() : await startNativeRecording();
        setState('recording');
      } else {
        const rec = recorder.current;
        recorder.current = null;
        if (!rec) {
          setState('idle');
          return;
        }
        setState('working');
        const asset = await rec.stop();
        const text = await VoiceService.transcribe(asset);
        setState('idle');
        if (text.trim()) onTranscript(text.trim());
      }
    } catch (e: any) {
      recorder.current = null;
      setState('idle');
      Alert.alert('Voice input failed', e?.message || 'Please type your question instead.');
    }
  };

  const recording = state === 'recording';
  return (
    <TouchableOpacity
      onPress={handlePress}
      disabled={disabled || state === 'working'}
      activeOpacity={0.8}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      accessibilityLabel={recording ? 'Stop recording' : 'Record a voice note'}
      style={[
        styles.btn,
        recording && { backgroundColor: '#ef4444' },
        (disabled || state === 'working') && styles.off,
      ]}
    >
      {state === 'working' ? (
        <ActivityIndicator size="small" color={palette.primary} />
      ) : (
        <View style={styles.micWrap}>
          <IconSymbol name="mic.fill" size={size} color={recording ? '#FFFFFF' : palette.primary} />
          {recording && <View style={styles.liveDot} />}
        </View>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  btn: { padding: 6, borderRadius: 999 },
  off: { opacity: 0.4 },
  micWrap: { position: 'relative', padding: 2 },
  liveDot: {
    position: 'absolute', top: 0, right: 0,
    width: 8, height: 8, borderRadius: 4, backgroundColor: '#FFFFFF',
  },
});
