// Electron push notification service — uses Supabase Realtime + native Notification API
import { supabase } from '@/lib/supabase-client'
import { windowsStorage } from './electron-storage'

let notificationChannel: any = null
let hasPermission = false

export async function initElectronNotifications(userId: string): Promise<boolean> {
  // Request browser notification permission
  if ('Notification' in window) {
    const result = await Notification.requestPermission()
    hasPermission = result === 'granted'
  }

  if (!hasPermission) return false

  // Subscribe to realtime changes on announcements + files for user's classes
  const { data: enrollments } = await supabase
    .from('class_enrollments')
    .select('class_id')
    .eq('user_id', userId)

  if (!enrollments?.length) return false

  const classIds = enrollments.map(e => e.class_id)

  // Listen for new announcements
  notificationChannel = supabase
    .channel('electron-notifications')
    .on('postgres_changes', {
      event: 'INSERT',
      schema: 'public',
      table: 'announcements',
      filter: `class_id=in.(${classIds.join(',')})`,
    }, (payload) => {
      const a = payload.new as any
      showDesktopNotification({
        title: a.title || 'New Announcement',
        body: a.content?.substring(0, 120) || 'Check the bulletin for details',
        tag: `announcement-${a.id}`,
        data: { type: 'announcement', id: a.id, class_id: a.class_id },
      })
    })
    .on('postgres_changes', {
      event: 'INSERT',
      schema: 'public',
      table: 'files',
      filter: `class_id=in.(${classIds.join(',')})`,
    }, (payload) => {
      const f = payload.new as any
      showDesktopNotification({
        title: 'New File Uploaded',
        body: `${f.title || 'Untitled'} was uploaded to your class`,
        tag: `file-${f.id}`,
        data: { type: 'document', id: f.id, unit_id: f.unit_id, class_id: f.class_id },
      })
    })
    .subscribe()

  return true
}

export function showDesktopNotification(opts: {
  title: string
  body: string
  tag?: string
  data?: Record<string, string>
}) {
  if (!hasPermission || !('Notification' in window)) return
  if (Notification.permission !== 'granted') return

  const notif = new Notification(opts.title, {
    body: opts.body,
    icon: '/icon.png',
    tag: opts.tag,
    data: opts.data,
  })

  notif.onclick = () => {
    window.focus()
    // Navigate based on notification data
    const data = opts.data
    if (data?.type === 'announcement') {
      window.dispatchEvent(new CustomEvent('semestra-navigate', { detail: { view: 'bulletin' } }))
    } else if (data?.type === 'document') {
      window.dispatchEvent(new CustomEvent('semestra-navigate', { detail: { view: 'vault' } }))
    } else if (data?.type === 'unit') {
      window.dispatchEvent(new CustomEvent('semestra-navigate', { detail: { view: 'units' } }))
    }
    notif.close()
  }
}

export function cleanupNotifications() {
  if (notificationChannel) {
    supabase.removeChannel(notificationChannel)
    notificationChannel = null
  }
}

export function getNotificationPermission(): boolean {
  return hasPermission
}
