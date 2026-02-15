// Type declarations for Deno modules used in Supabase Edge Functions

declare module 'std/http/server.ts' {
  export function serve(handler: (req: Request) => Promise<Response>): void;
}

declare module 'supabase/' {
  export function createClient(
    url: string,
    key: string,
    options?: {
      global?: {
        headers?: Record<string, string>;
      };
    }
  ): {
    auth: {
      getUser(): Promise<{ data: { user: any } | null; error: any }>;
    };
    from(table: string): {
      select(columns?: string): any;
      insert(data: any): any;
      update(data: any): any;
      delete(): any;
      eq(column: string, value: any): any;
      single(): any;
      order(column: string, options?: { ascending?: boolean }): any;
      limit(count: number): any;
    };
    rpc(name: string, params?: any): Promise<{ data: any; error: any }>;
  };
}

declare namespace Deno {
  export const env: {
    get(key: string): string | undefined;
  };
}
