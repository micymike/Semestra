import { createContext, useContext } from 'react';

export const TabBarVisibilityContext = createContext<(visible: boolean) => void>(() => {});

export function useTabBarVisibility() {
  return useContext(TabBarVisibilityContext);
}
