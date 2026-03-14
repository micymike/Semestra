import 'dotenv/config'

export default {
  expo: {
    name: 'semestra',
    slug: 'semestra',
    version: '1.0.0',
    scheme: 'semestra',
    extra: {
      supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
      supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
      R2_ACCOUNT_ID: process.env.EXPO_PUBLIC_R2_ACCOUNT_ID,
      R2_ACCESS_KEY_ID: process.env.EXPO_PUBLIC_R2_ACCESS_KEY_ID,
      R2_SECRET_ACCESS_KEY: process.env.EXPO_PUBLIC_R2_SECRET_ACCESS_KEY,
      R2_BUCKET_NAME: process.env.EXPO_PUBLIC_R2_BUCKET_NAME,
      R2_PUBLIC_URL: process.env.EXPO_PUBLIC_R2_PUBLIC_URL,
    },
  },
}