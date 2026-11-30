import { createContext, useContext } from "react";

export enum BootStage {
  Initializing = "initializing",
  Database = "database",
  LoadingAccounts = "loading_accounts",
  LoadingActiveAccount = "loading_active_account",
  Ready = "ready",
  Fatal = "fatal",
}

export enum BootErrorCode {
  DATABASE_INIT = "BOOT_DATABASE_INIT",
  LOAD_ACCOUNTS = "BOOT_LOAD_ACCOUNTS",
  LOAD_ACTIVE_ACCOUNT = "BOOT_LOAD_ACTIVE_ACCOUNT",
  UNKNOWN = "BOOT_UNKNOWN",
}

export interface BootError {
  code: BootErrorCode;
  stage: BootStage;
  message: string;
  error: unknown;
}

export interface BootContextValue {
  stage: BootStage;
  error: BootError | null;
  retryCount: number;
  onRetry: () => void;
  onOpenSupport: () => Promise<string>;
}

export const BootContext = createContext<BootContextValue | null>(null);

export function useBootContext(): BootContextValue {
  const value = useContext(BootContext);
  if (!value) throw new Error("BOOT_CONTEXT_UNAVAILABLE");
  return value;
}
