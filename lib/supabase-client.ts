import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import { Platform } from "react-native";

const rawSupabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const rawSupabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

// createClient at module scope throws synchronously when url/key are
// missing (e.g. an EAS profile that missed env injection). A module-scope
// throw kills the whole bundle before any ErrorBoundary can catch it, so a
// missing env var looks exactly like the 51-user startup
// `reportException` cluster in Play. Fall back to a placeholder so the app
// boots, the misconfiguration logs loudly, and auth calls fail gracefully
// (caught) instead of the app never launching. Prod builds with env set
// are unchanged.
const PLACEHOLDER_URL = 'https://placeholder.supabase.co';
const PLACEHOLDER_KEY = 'placeholder-anon-key';
const supabaseUrl = rawSupabaseUrl && rawSupabaseUrl.length > 0 ? rawSupabaseUrl : PLACEHOLDER_URL;
export const supabaseAnonKey =
  rawSupabaseAnonKey && rawSupabaseAnonKey.length > 0 ? rawSupabaseAnonKey : PLACEHOLDER_KEY;

if (!rawSupabaseUrl || !rawSupabaseAnonKey) {
  // console.error (not the silenced log) so misconfiguration is visible in
  // logcat in release builds too.
  console.error(
    '[Supabase] EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY missing — using placeholder. Check eas.json env profile.',
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    // On web the provider redirects back to an https:// route, so Supabase has
    // to read the session/code out of the URL itself. Native gets the
    // semestra:// deep link instead and handles it in auth-context.
    // Use both Platform.OS and window check for robust web detection.
    detectSessionInUrl: Platform.OS === 'web' ||
      (typeof window !== 'undefined' && !!window.location?.origin),
  },
});

// Optional: quick test to see network and env variables
export async function testSupabaseConnection() {
  console.log("Running Supabase connection test...");
  const { data, error } = await supabase.from("users").select("*").limit(1);
  console.log("Supabase Test Data:", data);
  console.log("Supabase Test Error:", error);
}
// Helper functions for common operations
export class SupabaseHelper {
  /**
   * Get current authenticated user
   */
  static async getCurrentUser() {
    try {
      const {
        data: { session },
        error,
      } = await supabase.auth.getSession();

      if (error) {
        console.warn("Session error:", error.message);
        return null;
      }

      return session?.user ?? null;
    } catch (err) {
      console.error("Error getting current user:", err);
      return null;
    }
  }

  /**
   * Check if user has specific role
   */
  static async hasRole(
    role: "student" | "class_rep" | "lecturer" | "admin" | "super_admin",
  ): Promise<boolean> {
    try {
      const user = await this.getCurrentUser();
      if (!user) return false;

      const { data } = await supabase
        .from("users")
        .select("role")
        .eq("id", user.id)
        .single();

      return data?.role === role;
    } catch (error) {
      console.error("Role check error:", error);
      return false;
    }
  }

  /**
   * Check if user has ANY of the given roles.
   * Use this for privileged actions (e.g. upload = rep OR lecturer OR admin).
   */
  static async hasAnyRole(
    roles: Array<"student" | "class_rep" | "lecturer" | "admin" | "super_admin">,
  ): Promise<boolean> {
    try {
      const user = await this.getCurrentUser();
      if (!user) return false;

      const { data } = await supabase
        .from("users")
        .select("role")
        .eq("id", user.id)
        .single();

      return !!data?.role && (roles as string[]).includes(data.role);
    } catch (error) {
      console.error("Role check error:", error);
      return false;
    }
  }

  /**
   * Get user's enrolled units
   */
  static async getUserUnits() {
    try {
      const user = await this.getCurrentUser();
      if (!user) return [];

      const { data } = await supabase
        .from("unit_enrollments")
        .select(
          `
          unit_id,
          role,
          units (
            id,
            name,
            code,
            semester (
              id,
              name,
              is_current,
              is_archived
            )
          )
        `,
        )
        .eq("user_id", user.id);

      return data || [];
    } catch (error) {
      console.error("Get user units error:", error);
      return [];
    }
  }

  /**
   * Check if user is enrolled in specific unit
   */
  static async isEnrolledInUnit(unitId: string): Promise<boolean> {
    try {
      const user = await this.getCurrentUser();
      if (!user) return false;

      const { data } = await supabase
        .from("unit_enrollments")
        .select("id")
        .eq("user_id", user.id)
        .eq("unit_id", unitId)
        .single();

      return !!data;
    } catch (error) {
      console.error("Enrollment check error:", error);
      return false;
    }
  }

  /**
   * Get user's permissions for a unit
   */
  static async getUnitPermissions(unitId: string) {
    try {
      const user = await this.getCurrentUser();
      if (!user) return null;

      const { data } = await supabase
        .from("unit_enrollments")
        .select("role")
        .eq("user_id", user.id)
        .eq("unit_id", unitId)
        .single();

      return data;
    } catch (error) {
      console.error("Unit permissions error:", error);
      return null;
    }
  }

  /**
   * Subscribe to real-time updates for a unit
   */
  static subscribeToUnit(unitId: string, callback: (payload: any) => void) {
    return supabase
      .channel(`unit-${unitId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "announcements",
          filter: `unit_id=eq.${unitId}`,
        },
        callback,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "discussions",
          filter: `unit_id=eq.${unitId}`,
        },
        callback,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "files",
          filter: `unit_id=eq.${unitId}`,
        },
        callback,
      )
      .subscribe();
  }

  /**
   * Subscribe to user-specific updates
   */
  static async subscribeToUserUpdates(callback: (payload: any) => void) {
    const user = await this.getCurrentUser();
    return supabase
      .channel("user-updates")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "unit_enrollments",
          filter: `user_id=eq.${user?.id}`,
        },
        callback,
      )
      .subscribe();
  }

  /**
   * Upload file with metadata
   */
  static async uploadFile(
    file: File | Blob,
    path: string,
    metadata: Record<string, any> = {},
  ) {
    try {
      const user = await this.getCurrentUser();
      if (!user) throw new Error("User not authenticated");

      const { data, error } = await supabase.storage
        .from("files")
        .upload(path, file, {
          metadata: {
            ...metadata,
            uploaded_by: user.id,
            uploaded_at: new Date().toISOString(),
          },
          upsert: false,
        });

      if (error) throw error;

      return data;
    } catch (error) {
      console.error("File upload error:", error);
      throw error;
    }
  }

  /**
   * Get public URL for file
   */
  static getFileUrl(path: string): string {
    const { data } = supabase.storage.from("files").getPublicUrl(path);

    return data.publicUrl;
  }

  /**
   * Delete file
   */
  static async deleteFile(path: string) {
    try {
      const { error } = await supabase.storage.from("files").remove([path]);

      if (error) throw error;
    } catch (error) {
      console.error("File deletion error:", error);
      throw error;
    }
  }

  /**
   * Handle authentication state changes
   */
  static onAuthStateChange(callback: (event: string, session: any) => void) {
    return supabase.auth.onAuthStateChange(callback);
  }

  /**
   * Sign out user
   */
  static async signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  }

  /**
   * Refresh session
   */
  static async refreshSession() {
    const { data, error } = await supabase.auth.refreshSession();
    if (error) throw error;
    return data;
  }

  /**
   * Execute RPC function with error handling
   */
  static async rpc<T = any>(
    functionName: string,
    params: Record<string, any> = {},
  ): Promise<T> {
    try {
      const { data, error } = await supabase.rpc(functionName, params);
      if (error) throw error;
      return data;
    } catch (error) {
      console.error(`RPC ${functionName} error:`, error);
      throw error;
    }
  }

  /**
   * Paginated query helper
   */
  static async getPaginated<T = any>(
    table: string,
    page: number = 1,
    pageSize: number = 20,
    options: {
      select?: string;
      filter?: Record<string, any>;
      orderBy?: Record<string, "asc" | "desc">;
    } = {},
  ) {
    try {
      const from = (page - 1) * pageSize;
      const to = from + pageSize - 1;

      let query = supabase
        .from(table)
        .select(options.select || "*", { count: "exact" });

      if (options.filter) {
        Object.entries(options.filter).forEach(([key, value]) => {
          query = query.eq(key, value);
        });
      }

      if (options.orderBy) {
        Object.entries(options.orderBy).forEach(([key, direction]) => {
          query = query.order(key, { ascending: direction === "asc" });
        });
      }

      const { data, error, count } = await query.range(from, to);

      if (error) throw error;

      return {
        data: data as T[],
        count: count || 0,
        page,
        pageSize,
        totalPages: Math.ceil((count || 0) / pageSize),
        hasNextPage: from + pageSize < (count || 0),
        hasPreviousPage: page > 1,
      };
    } catch (error) {
      console.error("Paginated query error:", error);
      throw error;
    }
  }
}
