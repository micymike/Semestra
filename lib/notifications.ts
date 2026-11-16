/**
 * Lightweight unread-announcements feed for the notification bell.
 *
 * Reuses the same class → units → announcements path as HomeDataService,
 * but standalone and capped (no files, no discussions). Seen-state lives
 * in AsyncStorage per user — no backend migration needed.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { supabase } from './supabase-client';

export interface HallAnnouncement {
  id: string;
  title: string;
  content: string | null;
  priority: string | null;
  createdAt: string;
  unitName: string;
}

const seenKey = (userId: string) => `notifications.seenAt.v1.${userId}`;

export function formatNotifTime(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const mins = Math.max(0, Math.floor(ms / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const h = Math.floor(mins / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'yesterday' : `${d}d ago`;
}

// ─── expo-notifications (native primary; web falls back to the in-app banner) ─

let foregroundHandlerSet = false;

/** Show foreground notifications as a system banner instead of swallowing them. Native only. */
function ensureForegroundHandler() {
  if (foregroundHandlerSet || Platform.OS === 'web') return;
  foregroundHandlerSet = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

/**
 * Fire a system notification for a new announcement. Returns false on web
 * (caller shows the in-app banner instead) or when permission is denied.
 */
export async function showSystemAnnouncementAlert(item: HallAnnouncement): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    ensureForegroundHandler();
    const { status } = await Notifications.requestPermissionsAsync();
    if (status !== 'granted') return false;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `📢 ${item.unitName}`,
        body: item.title.slice(0, 120),
        data: { announcementId: item.id },
      },
      trigger: null, // immediate
    });
    return true;
  } catch (e) {
    console.error('[Notifications] system alert failed:', (e as Error)?.message);
    return false;
  }
}

/** Subscribe to notification taps. Returns an unsubscribe fn. Native only. */
export function onAnnouncementTap(cb: (announcementId?: string) => void): () => void {
  if (Platform.OS === 'web') return () => {};
  const sub = Notifications.addNotificationResponseReceivedListener((resp) => {
    const id = (resp.notification.request.content.data as any)?.announcementId;
    cb(typeof id === 'string' ? id : undefined);
  });
  return () => sub.remove();
}

export function useUnreadAnnouncements(userId?: string | null) {
  const [items, setItems] = useState<HallAnnouncement[]>([]);
  const [seenAt, setSeenAt] = useState<number>(0);

  useEffect(() => {
    if (!userId) { setItems([]); return; }
    let live = true;
    (async () => {
      try {
        const [seenRaw] = await Promise.all([
          AsyncStorage.getItem(seenKey(userId)),
        ]);
        if (live && seenRaw) setSeenAt(Number(seenRaw) || 0);
      } catch { /* seen defaults to 0 = all unread */ }

      try {
        const { data: enrollment } = await supabase
          .from('class_enrollments')
          .select('class_id')
          .eq('user_id', userId)
          .eq('is_active', true)
          .maybeSingle();
        if (!live || !enrollment?.class_id) return;
        const { data: units } = await supabase
          .from('units')
          .select('id')
          .eq('class_id', enrollment.class_id)
          .eq('is_active', true);
        const unitIds = (units ?? []).map((u: any) => u.id);
        if (!live || unitIds.length === 0) return;
        const { data: rows } = await supabase
          .from('announcements')
          .select('id, title, content, priority, created_at, units ( name )')
          .in('unit_id', unitIds)
          .order('created_at', { ascending: false })
          .limit(10);
        if (!live) return;
        setItems((rows ?? []).map((r: any) => ({
          id: String(r.id),
          title: r.title ?? 'Announcement',
          content: r.content ?? null,
          priority: r.priority ?? null,
          createdAt: r.created_at,
          unitName: r.units?.name ?? 'Class',
        })));
      } catch (e) {
        console.error('[Notifications] fetch failed:', (e as Error)?.message);
      }
    })();
    return () => { live = false; };
  }, [userId]);

  const unread = items.filter((i) => new Date(i.createdAt).getTime() > seenAt).length;

  const markSeen = useCallback(() => {
    if (!userId) return;
    const now = Date.now();
    setSeenAt(now);
    AsyncStorage.setItem(seenKey(userId), String(now)).catch(() => {});
  }, [userId]);

  return { items, unread, markSeen };
}
