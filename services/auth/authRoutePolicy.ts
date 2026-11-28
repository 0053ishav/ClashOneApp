export interface AuthRouteAccessState {
  isLoaded: boolean;
  isSignedIn: boolean;
  onboardingComplete: boolean;
}

export interface AuthRouteAccess {
  isReady: boolean;
  canAccessSignIn: boolean;
  canAccessOnboarding: boolean;
  canAccessApp: boolean;
}

/**
 * Derives the only three valid navigation states for Clash One.
 *
 * Expo Router's Stack.Protected consumes these guards and enforces them when
 * users navigate directly to a route or when their auth state changes.
 */
export function resolveAuthRouteAccess({
  isLoaded,
  isSignedIn,
  onboardingComplete,
}: AuthRouteAccessState): AuthRouteAccess {
  if (!isLoaded) {
    return {
      isReady: false,
      canAccessSignIn: false,
      canAccessOnboarding: false,
      canAccessApp: false,
    };
  }

  return {
    isReady: true,
    canAccessSignIn: !isSignedIn,
    canAccessOnboarding: isSignedIn && !onboardingComplete,
    canAccessApp: isSignedIn && onboardingComplete,
  };
}
