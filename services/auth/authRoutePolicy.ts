export type AuthRouteDecision =
  | { type: "wait" }
  | { type: "allow" }
  | { type: "redirect"; href: "/sign-in" | "/onboarding" | "/(tabs)" };

export interface AuthRouteState {
  isLoaded: boolean;
  isSignedIn: boolean;
  segments: readonly string[];
  onboardingComplete: boolean;
}

/**
 * Central route policy for the app.
 *
 * The sign-in screen has its own URL (/sign-in). The dashboard remains the
 * index route inside the (tabs) group, which resolves to the app's root URL.
 */
export function resolveAuthRoute({
  isLoaded,
  isSignedIn,
  segments,
  onboardingComplete,
}: AuthRouteState): AuthRouteDecision {
  if (!isLoaded || segments.length === 0) {
    return { type: "wait" };
  }

  const isAuthRoute = segments.length === 1 && segments[0] === "sign-in";
  const isOnboardingRoute = segments[0] === "onboarding";

  if (!isSignedIn) {
    return isAuthRoute ? { type: "allow" } : { type: "redirect", href: "/sign-in" };
  }

  if (isAuthRoute) {
    return {
      type: "redirect",
      href: onboardingComplete ? "/(tabs)" : "/onboarding",
    };
  }

  if (!onboardingComplete && !isOnboardingRoute) {
    return { type: "redirect", href: "/onboarding" };
  }

  if (onboardingComplete && isOnboardingRoute) {
    return { type: "redirect", href: "/(tabs)" };
  }

  return { type: "allow" };
}
