/**
 * NotificationBell — bell with unread badge + announcements sheet.
 * Tapping the sheet open marks everything seen.
 */
import React, { useEffect, useState } from 'react';
import {
  FlatList,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { formatNotifTime, type HallAnnouncement } from '@/lib/notifications';

interface Props {
  unread: number;
  items: HallAnnouncement[];
  onOpen: () => void;
  dark?: boolean;
  /** Increment to open the sheet from outside (e.g. the new-item banner). */
  openRequest?: number;
}

export function NotificationBell({ unread, items, onOpen, dark, openRequest }: Props) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if ((openRequest ?? 0) > 0) setVisible(true);
  }, [openRequest]);

  useEffect(() => {
    if (visible) onOpen();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const c = {
    card: dark ? '#122019' : '#fff',
    text: dark ? '#e6fffa' : '#11181C',
    muted: dark ? '#6b9e94' : '#5f6b6b',
    border: dark ? '#134e4a' : '#ccfbf1',
    bg: dark ? '#0B1512' : '#fff',
  };

  return (
    <>
      <TouchableOpacity
        onPress={() => setVisible(true)}
        activeOpacity={0.8}
        accessibilityLabel={unread > 0 ? `${unread} unread notifications` : 'Notifications'}
        style={[styles.bell, { backgroundColor: c.card, borderColor: c.border }]}
      >
        <Text style={styles.bellIcon}>🔔</Text>
        {unread > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{unread > 9 ? '9+' : unread}</Text>
          </View>
        ) : null}
      </TouchableOpacity>

      <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setVisible(false)}>
        <View style={[styles.root, { backgroundColor: c.bg }]}>
          <View style={[styles.header, { borderBottomColor: c.border }]}>
            <Text style={[styles.title, { color: c.text }]}>🔔 Notifications</Text>
            <TouchableOpacity onPress={() => setVisible(false)} hitSlop={10} accessibilityLabel="Close notifications">
              <Text style={[styles.close, { color: c.muted }]}>✕</Text>
            </TouchableOpacity>
          </View>
          <FlatList
            data={items}
            keyExtractor={(i) => i.id}
            contentContainerStyle={styles.list}
            ListEmptyComponent={
              <Text style={[styles.empty, { color: c.muted }]}>
                Nothing yet — class announcements will land here. 🌱
              </Text>
            }
            renderItem={({ item }) => (
              <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                <View style={styles.cardTop}>
                  {item.priority && item.priority !== 'normal' ? (
                    <Text style={styles.priority}>⚡ {item.priority}</Text>
                  ) : null}
                  <Text style={[styles.unit, { color: c.muted }]} numberOfLines={1}>{item.unitName}</Text>
                </View>
                <Text style={[styles.cardTitle, { color: c.text }]}>{item.title}</Text>
                {item.content ? (
                  <Text style={[styles.cardBody, { color: c.muted }]} numberOfLines={3}>{item.content}</Text>
                ) : null}
                <Text style={[styles.time, { color: c.muted }]}>{formatNotifTime(item.createdAt)}</Text>
              </View>
            )}
          />
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  bell: {
    width: 36, height: 36, borderRadius: 18,
    borderWidth: 1, alignItems: 'center', justifyContent: 'center',
  },
  bellIcon: { fontSize: 16 },
  badge: {
    position: 'absolute', top: -4, right: -4,
    backgroundColor: '#ef4444', borderRadius: 10,
    minWidth: 18, height: 18, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: 1 },
  title: { fontSize: 18, fontWeight: '800' },
  close: { fontSize: 20, padding: 6 },
  list: { padding: 16, gap: 10 },
  empty: { textAlign: 'center', marginTop: 32, fontSize: 14, lineHeight: 22 },
  card: { padding: 12, borderRadius: 12, borderWidth: 1, gap: 4 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  priority: { fontSize: 11, fontWeight: '800', color: '#d97706' },
  unit: { fontSize: 11, flex: 1 },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  cardBody: { fontSize: 13, lineHeight: 19 },
  time: { fontSize: 11, marginTop: 2 },
});

export default NotificationBell;
