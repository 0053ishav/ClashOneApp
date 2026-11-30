import { create } from "zustand";
import type { SyncConflict, SyncStatus, SyncVillage } from "@/types/accountSync";

export interface SyncStoreState {
  status: SyncStatus;
  lastSyncedAt: number | null;
  pendingChanges: number;
  autoSync: boolean;
  wifiOnly: boolean;
  villages: SyncVillage[];
  conflict: SyncConflict | null;
  error: string | null;
  syncNow: () => Promise<void>;
  setAutoSync: (enabled: boolean) => void;
  setWifiOnly: (enabled: boolean) => void;
  resolveConflict: (choice: "device" | "cloud") => Promise<void>;
  clearError: () => void;
}

/** UI contract with safe mock actions; cloud provider integration is intentionally separate. */
export const useSyncStore = create<SyncStoreState>((set) => ({
  status: "offline",
  lastSyncedAt: null,
  pendingChanges: 0,
  autoSync: true,
  wifiOnly: false,
  villages: [],
  conflict: null,
  error: null,
  syncNow: async () => set({
    status: "error",
    error: "Cloud sync isn't connected yet. Your village data is still saved on this device.",
  }),
  setAutoSync: (autoSync) => set({ autoSync }),
  setWifiOnly: (wifiOnly) => set({ wifiOnly }),
  resolveConflict: async () => set({
    error: "Cloud sync isn't connected yet. No local data was changed.",
  }),
  clearError: () => set({ error: null }),
}));
