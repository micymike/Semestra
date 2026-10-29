import { createContext, useContext } from 'react';

export type TabBarMode = 'visible' | 'hidden';

export interface TabBarVisibility {
  mode: TabBarMode;
  setMode: (mode: TabBarMode) => void;
}

export const TabBarVisibilityContext = createContext<TabBarVisibility>({
  mode: 'visible',
  setMode: () => {},
});

export function useTabBarVisibility() {
  return useContext(TabBarVisibilityContext);
}
