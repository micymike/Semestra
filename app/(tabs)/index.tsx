import { Redirect } from 'expo-router';

/**
 * Home tab removed — Study Hub (ai-tools) is the landing tab.
 * This route stays as a redirect so stale deep links / cached
 * destinations land on Study Hub instead of a blank screen.
 */
export default function IndexRedirect() {
  return <Redirect href="/(tabs)/ai-tools" />;
}
