import { useTheme } from '@/contexts/theme-context';
import { RateReviewService } from '@/lib/rate-review-service';
import React, { useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';

/**
 * Gentle "enjoying Semestra?" nudge. Parent decides visibility via
 * RateReviewService.shouldShowRatePrompt(); this card just renders.
 */
export function RateAppBanner({ onDone }: { onDone: () => void }) {
  const { palette } = useTheme();
  const [busy, setBusy] = useState(false);

  const handleRate = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await RateReviewService.requestReview();
    } finally {
      setBusy(false);
      onDone();
    }
  };

  const handleLater = async () => {
    await RateReviewService.snooze();
    onDone();
  };

  const handleNever = async () => {
    await RateReviewService.optOut();
    onDone();
  };

  return (
    <View
      style={{
        borderWidth: 1,
        borderRadius: 20,
        padding: 18,
        marginBottom: 16,
        backgroundColor: palette.primarySoft,
        borderColor: palette.tintBorder,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 }}>
        <View
          style={{
            width: 38,
            height: 38,
            borderRadius: 19,
            backgroundColor: palette.primary,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontSize: 18 }}>★</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: palette.text, fontSize: 16, fontWeight: '800' }}>
            Enjoying Semestra?
          </Text>
          <Text style={{ color: palette.muted, fontSize: 12, marginTop: 2 }}>
            A Play Store rating takes 10 seconds and keeps the app free.
          </Text>
        </View>
        <TouchableOpacity onPress={handleNever} hitSlop={12} activeOpacity={0.7}>
          <Text style={{ color: palette.muted, fontSize: 16 }}>✕</Text>
        </TouchableOpacity>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <TouchableOpacity
          style={{
            flex: 2,
            borderRadius: 12,
            paddingVertical: 12,
            alignItems: 'center',
            backgroundColor: palette.primary,
            opacity: busy ? 0.6 : 1,
          }}
          onPress={handleRate}
          disabled={busy}
          activeOpacity={0.85}
        >
          {busy ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '800' }}>Rate us ★</Text>
          )}
        </TouchableOpacity>
        <TouchableOpacity
          style={{
            flex: 1,
            borderRadius: 12,
            paddingVertical: 12,
            alignItems: 'center',
            borderWidth: 1,
            borderColor: palette.tintBorder,
          }}
          onPress={handleLater}
          activeOpacity={0.7}
        >
          <Text style={{ color: palette.primary, fontSize: 13, fontWeight: '700' }}>Later</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}
