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

const unavailable = async (set: (partial: Partial<AuthStoreState>) => void): Promise<never> => {
  const message = "Account services aren't connected yet. Please try again later.";
  set({ isLoading: false, error: message });
  throw new Error(message);
};

/** UI contract. Replace these mock actions with the auth provider adapter in a separate integration. */
export const useAuthStore = create<AuthStoreState>((set) => ({
  status: "signed_out",
  user: null,
  isLoading: false,
  error: null,
  signInWithGoogle: async () => { set({ isLoading: true, error: null }); await unavailable(set); },
  signInWithEmail: async () => { set({ isLoading: true, error: null }); await unavailable(set); },
  createAccount: async () => { set({ isLoading: true, error: null }); await unavailable(set); },
  sendPasswordReset: async () => { set({ isLoading: true, error: null }); await unavailable(set); },
  resendVerification: async () => { set({ isLoading: true, error: null }); await unavailable(set); },
  signOut: async () => { await unavailable(set); },
  deleteAccount: async () => { await unavailable(set); },
  clearError: () => set({ error: null }),
}));
