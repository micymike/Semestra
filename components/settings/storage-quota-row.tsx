import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/contexts/theme-context';
import { useAuth } from '@/contexts/auth-context';
import { ARow } from './account-ui';
import { StorageQuotaService, formatBytes } from '@/lib/storage-quota-service';

/** Storage meter row for the Account → Plan section. Silent when logged out. */
export function StorageQuotaRow() {
  const { palette } = useTheme();
  const { user } = useAuth();
  const [quota, setQuota] = useState<{ usedBytes: number; limitBytes: number; percent: number } | null>(null);

  useEffect(() => {
    if (!user) return;
    let live = true;
    StorageQuotaService.getQuota()
      .then((q) => {
        if (live) setQuota(q);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [user]);

  if (!user || !quota) return null;
  const hot = quota.percent >= 90;
  const color = hot ? '#ef4444' : quota.percent >= 70 ? '#f59e0b' : palette.primary;

  return (
    <ARow
      icon="archivebox"
      label="Storage"
      sub={
        hot
          ? `${formatBytes(quota.usedBytes)} of ${formatBytes(quota.limitBytes)} — almost full`
          : `${formatBytes(quota.usedBytes)} of ${formatBytes(quota.limitBytes)} used`
      }
      right={
        <View style={styles.right}>
          <Text style={[styles.pct, { color }]}>{quota.percent}%</Text>
          <View style={[styles.track, { backgroundColor: palette.border }]}>
            <View style={[styles.fill, { width: `${quota.percent}%`, backgroundColor: color }]} />
          </View>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  right: { alignItems: 'flex-end', gap: 6, minWidth: 110 },
  pct: { fontSize: 13, fontWeight: '800' },
  track: { width: 110, height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
});
