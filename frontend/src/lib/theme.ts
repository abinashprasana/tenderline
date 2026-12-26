import { useSyncExternalStore } from "react";

export type Theme = "dark" | "light";

const root = () => document.documentElement;
const listeners = new Set<() => void>();

function persist(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* storage blocked */
  }
}

/** Switches at once: a view transition would freeze the page, and drop clicks, until its fade ends. */
export function setTheme(theme: Theme): void {
  root().dataset.theme = theme;
  persist("tenderline.theme", theme);
  listeners.forEach((listener) => listener());
}

export function setReducedTransparency(on: boolean): void {
  if (on) root().dataset.transparency = "reduced";
  else delete root().dataset.transparency;
  persist("tenderline.transparency", on ? "reduced" : null);
  listeners.forEach((listener) => listener());
}

const SHORTCUTS = "tenderline.shortcuts";

/** Single-key shortcuts (j, k, a, w and so on). On unless someone turned them off; Ctrl K always works. */
export function shortcutsOn(): boolean {
  try {
    return localStorage.getItem(SHORTCUTS) !== "off";
  } catch {
    return true;
  }
}

export function setShortcutsOn(on: boolean): void {
  persist(SHORTCUTS, on ? null : "off");
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, () => (root().dataset.theme === "light" ? "light" : "dark"));
}

export function useReducedTransparency(): boolean {
  return useSyncExternalStore(subscribe, () => root().dataset.transparency === "reduced");
}

export function useShortcutsOn(): boolean {
  return useSyncExternalStore(subscribe, shortcutsOn);
}
