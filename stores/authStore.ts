import { create } from "zustand";
import type { AuthStatus, AuthUser } from "@/types/accountSync";

export interface AuthStoreState {
  status: AuthStatus;
  user: AuthUser | null;
  isLoading: boolean;
  error: string | null;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  createAccount: (email: string, password: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  clearError: () => void;
}

const unavailable = async (set: (partial: Partial<AuthStoreState>) => void) => {
  set({ isLoading: false, error: "Account services aren't connected yet. Please try again later." });
};

/** UI contract. Replace these mock actions with the auth provider adapter in a separate integration. */
export const useAuthStore = create<AuthStoreState>((set) => ({
  status: "signed_out",
  user: null,
  isLoading: false,
  error: null,
  signInWithGoogle: () => unavailable(set),
  signInWithEmail: async () => unavailable(set),
  createAccount: async () => unavailable(set),
  sendPasswordReset: async () => unavailable(set),
  resendVerification: async () => unavailable(set),
  signOut: async () => unavailable(set),
  deleteAccount: async () => unavailable(set),
  clearError: () => set({ error: null }),
}));
