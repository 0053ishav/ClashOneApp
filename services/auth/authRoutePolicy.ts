export type AuthRouteState =
  | "restoring"
  | "signed_out"
  | "needs_onboarding"
  | "bootstrapping"
  | "ready";

export interface AuthRouteInput {
  isLoaded: boolean;
  isSignedIn: boolean;
  onboardingComplete: boolean;
  bootReady: boolean;
}

export interface AuthRouteAccess {
  state: AuthRouteState;
  canAccessLoading: boolean;
  canAccessSignIn: boolean;
  canAccessOnboarding: boolean;
  canAccessApp: boolean;
}

/**
 * Derives the only route group that may be active from Clerk, onboarding,
 * and owner-scoped bootstrap readiness. Exactly one route group is available
 * for every possible input combination.
 */
export function resolveAuthRouteAccess({
  isLoaded,
  isSignedIn,
  onboardingComplete,
  bootReady,
}: AuthRouteInput): AuthRouteAccess {
  let state: AuthRouteState;

  if (!isLoaded) {
    state = "restoring";
  } else if (!isSignedIn) {
    state = "signed_out";
  } else if (!onboardingComplete) {
    state = "needs_onboarding";
  } else if (!bootReady) {
    state = "bootstrapping";
  } else {
    state = "ready";
  }

  return {
    state,
    canAccessLoading: state === "restoring" || state === "bootstrapping",
    canAccessSignIn: state === "signed_out",
    canAccessOnboarding: state === "needs_onboarding",
    canAccessApp: state === "ready",
  };
}
