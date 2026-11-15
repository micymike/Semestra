import { Redirect } from 'expo-router';

// This file was a dead expo-router splash route (orange design) that called
// SplashScreen.hideAsync() out-of-band. The single splash is now
// components/splash-screen.tsx gated one-shot in app/_layout.tsx. Keep the
// /splash route as a redirect so no stale deep link can resurrect it.
export default function SplashRoute() {
  return <Redirect href="/(tabs)/ai-tools" />;
}
