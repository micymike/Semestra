const Notifications = {
  setNotificationHandler: () => {},
  requestPermissionsAsync: async () => ({ status: 'granted', granted: true }),
  getPermissionsAsync: async () => ({ status: 'granted', granted: true }),
  scheduleNotificationAsync: async (_: any) => {},
  getExpoPushTokenAsync: async (_?: any) => ({ data: '' }),
  setNotificationChannelAsync: async (_: string, __: any) => {},
  getLastNotificationResponseAsync: async () => null,
  addNotificationResponseReceivedListener: (_: any) => ({ remove: () => {} }),
  removeNotificationSubscription: () => {},
  dismissAllNotificationsAsync: async () => {},
  dismissNotificationAsync: async (_: string) => {},
  setBadgeNumberAsync: async (_: number) => {},
  getBadgeNumberAsync: async () => 0,
  AndroidImportance: { MAX: 5 },
  AndroidNotificationPriority: { HIGH: 2 },
}

export default Notifications
export { Notifications }
export const setNotificationHandler = Notifications.setNotificationHandler
export const requestPermissionsAsync = Notifications.requestPermissionsAsync
export const getPermissionsAsync = Notifications.getPermissionsAsync
export const scheduleNotificationAsync = Notifications.scheduleNotificationAsync
export const getExpoPushTokenAsync = Notifications.getExpoPushTokenAsync
export const setNotificationChannelAsync = Notifications.setNotificationChannelAsync
export const AndroidImportance = Notifications.AndroidImportance
export const AndroidNotificationPriority = Notifications.AndroidNotificationPriority
