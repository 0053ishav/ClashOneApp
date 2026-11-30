export type AuthStatus = "hydrating" | "signed_out" | "signed_in" | "session_expired";
export interface AuthUser {
  id: string;
  displayName: string;
  email: string;
  avatarUrl?: string | null;
}
export type SyncStatus = "idle" | "syncing" | "synced" | "offline" | "pending" | "error" | "session_expired";
export interface SyncVillage {
  id: string;
  name: string;
  townHallLevel: number;
  playerTag?: string;
  status: SyncStatus;
  lastSyncedAt?: number | null;
}
export interface SyncConflict {
  deviceVillageCount: number;
  deviceChangedAt?: number | null;
  cloudVillageCount: number;
  cloudSyncedAt?: number | null;
}
