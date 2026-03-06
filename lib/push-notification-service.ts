import { supabase } from './supabase-client';

interface SendNotificationParams {
  userIds?: string[];
  courseId?: string;
  periodId?: string;
  groupId?: string;
  title: string;
  body: string;
  data?: any;
}

export class PushNotificationService {
  static async sendToUsers(userIds: string[], title: string, body: string, data?: any) {
    return this.send({ userIds, title, body, data });
  }

  static async sendToCourse(courseId: string, title: string, body: string, data?: any, periodId?: string) {
    return this.send({ courseId, periodId, title, body, data });
  }

  static async sendToGroup(groupId: string, title: string, body: string, data?: any) {
    return this.send({ groupId, title, body, data });
  }

  private static async send(params: SendNotificationParams) {
    try {
      const { data, error } = await supabase.functions.invoke('send-push-notification', {
        body: params,
      });

      if (error) throw error;
      return data;
    } catch (error) {
      console.error('Push notification error:', error);
      throw error;
    }
  }
}
