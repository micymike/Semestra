import { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { Video, ResizeMode } from 'expo-av';
import { BACKEND_URL } from '@/lib/api-config';
import { VisualPlan, VisualizationJobStatus } from '@/lib/visual-plan';

interface MathVisualizationProps {
  jobId: string;
  planHash?: string;
  onComplete?: () => void;
  onFail?: (error: string) => void;
}

export function MathVisualization({ jobId, onComplete, onFail }: MathVisualizationProps) {
  const [status, setStatus] = useState<VisualizationJobStatus>('pending');
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const poll = async () => {
      try {
        const res = await fetch(`${BACKEND_URL}/study/visualizations/${jobId}`);
        if (!res.ok) return;
        const data = await res.json();

        setStatus(data.status);

        if (data.status === 'complete' && data.videoUrl) {
          setVideoUrl(data.videoUrl);
          if (pollRef.current) clearInterval(pollRef.current);
          onComplete?.();
        } else if (data.status === 'failed') {
          setError(data.error || 'Rendering failed');
          if (pollRef.current) clearInterval(pollRef.current);
          onFail?.(data.error || 'Rendering failed');
        }
      } catch {
        // Network error — keep polling
      }
    };

    poll();
    pollRef.current = setInterval(poll, 3000);

    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [jobId, onComplete, onFail]);

  if (status === 'failed') {
    return (
      <View style={styles.container}>
        <View style={styles.errorBox}>
          <Text style={styles.errorIcon}>⚠</Text>
          <Text style={styles.errorTitle}>Visualization unavailable</Text>
          <Text style={styles.errorBody}>
            {error || 'The visualization could not be rendered. The explanation below still covers the concept.'}
          </Text>
        </View>
      </View>
    );
  }

  if (status !== 'complete' || !videoUrl) {
    return (
      <View style={styles.container}>
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color="#10b981" />
          <Text style={styles.loadingTitle}>Generating video explanation…</Text>
          <Text style={styles.loadingStatus}>{statusLabel(status)}</Text>
        </View>
      </View>
    );
  }

  const fullUrl = videoUrl.startsWith('http') ? videoUrl : `${BACKEND_URL}${videoUrl}`;

  return (
    <View style={styles.container}>
      <View style={styles.videoBox}>
        <Video
          source={{ uri: fullUrl }}
          style={styles.video}
          useNativeControls
          resizeMode={ResizeMode.CONTAIN}
          shouldPlay={false}
        />
      </View>
    </View>
  );
}

function statusLabel(status: VisualizationJobStatus): string {
  switch (status) {
    case 'pending': return 'Queued…';
    case 'validating': return 'Validating math…';
    case 'rendering': return 'Rendering animation…';
    case 'narrating': return 'Adding narration…';
    case 'muxing': return 'Finalizing…';
    default: return 'Processing…';
  }
}

const styles = StyleSheet.create({
  container: {
    marginVertical: 12,
    borderRadius: 12,
    overflow: 'hidden',
  },
  videoBox: {
    backgroundColor: '#000',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.2)',
    overflow: 'hidden',
  },
  video: {
    width: '100%',
    height: 220,
    backgroundColor: '#000',
  },
  loadingBox: {
    backgroundColor: '#0a0a0a',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.15)',
    padding: 28,
    alignItems: 'center',
    gap: 8,
  },
  loadingTitle: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  loadingStatus: {
    color: '#6a6a6a',
    fontSize: 12,
  },
  errorBox: {
    backgroundColor: 'rgba(239,68,68,0.06)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.2)',
    padding: 20,
    alignItems: 'center',
    gap: 6,
  },
  errorIcon: {
    fontSize: 28,
    color: '#ef4444',
  },
  errorTitle: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  errorBody: {
    color: '#9a9a9a',
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
});

export default MathVisualization;