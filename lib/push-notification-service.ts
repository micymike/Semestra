import { supabase, supabaseAnonKey } from "./supabase-client";

interface SendNotificationParams {
  userIds?: string[];
  courseId?: string;
  periodId?: string;
  groupId?: string;
  title: string;
  body: string;
  data?: any;
  categoryId?: string;
}

export class PushNotificationService {
  static async sendToUsers(
    userIds: string[],
    title: string,
    body: string,
    data?: any,
    categoryId?: string,
  ) {
    return this.send({ userIds, title, body, data, categoryId });
  }

  static async sendToCourse(
    courseId: string,
    title: string,
    body: string,
    data?: any,
    periodId?: string,
  ) {
    return this.send({ courseId, periodId, title, body, data });
  }

  static async sendToGroup(
    groupId: string,
    title: string,
    body: string,
    data?: any,
  ) {
    return this.send({ groupId, title, body, data });
  }

  static async sendViaAnon(params: SendNotificationParams) {
    try {
      // Fall back to explicit anon key route for environments where supabase.functions.invoke auth is failing
      const response = await fetch(
        `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/send-push-notification`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: supabaseAnonKey,
            Authorization: `Bearer ${supabaseAnonKey}`,
          },
          body: JSON.stringify(params),
        },
      );

      if (!response.ok) {
        const text = await response.text();
        throw new Error(
          `supabase edge function direct call failed: ${response.status} ${text}`,
        );
      }

      return response.json();
    } catch (error) {
      console.error("Push notification direct edge function error:", error);
      throw error;
    }
  }

  private static async send(params: SendNotificationParams) {
    try {
      const { data, error } = await supabase.functions.invoke(
        "send-push-notification",
        {
          body: params,
          headers: {
            apikey: supabaseAnonKey,
            Authorization: `Bearer ${supabaseAnonKey}`,
          },
        },
      );

      if (error) {
        // If we get a 401/403 from function invocation, fallback to direct fetch path
        console.warn(
          "Push notification invoke returned error, using direct fallback:",
          error,
        );
        return this.sendViaAnon(params);
      }

      return data;
    } catch (error) {
      console.error("Push notification error:", error);
      // Another fallback, we still want to try direct call.
      return this.sendViaAnon(params);
    }
  }
}
