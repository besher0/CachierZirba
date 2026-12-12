import { createContext, useContext } from "react";

import type { useAppController } from "../controllers/useAppController";

type Controller = ReturnType<typeof useAppController>;
export type AppScreenContextValue = Controller["appScreenContext"];
export type AppShellContextValue = Controller["appShellContext"];

export const AppScreenContext = createContext<AppScreenContextValue | null>(null);
export const AppShellContext = createContext<AppShellContextValue | null>(null);

export function useAppScreenContext(): AppScreenContextValue {
  const value = useContext(AppScreenContext);
  if (!value) {
    throw new Error("App screen context is not available.");
  }

  return value;
}

export function useAppShellContext(): AppShellContextValue {
  const value = useContext(AppShellContext);
  if (!value) {
    throw new Error("App shell context is not available.");
  }

  return value;
}
