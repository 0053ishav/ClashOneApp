export type AuthRouteDecision =
  | { type: "wait" }
  | { type: "allow" }
  | { type: "redirect"; href: "/" | "/onboarding" | "/(tabs)" };

export interface AuthRouteState {
  isLoaded: boolean;
  isSignedIn: boolean;
  segments: readonly string[];
  onboardingComplete: boolean;
}

/**
 * Central route policy for the app.
 *
 * Expo Router segments include route groups, so the root auth route
 * (["index"]) is distinguishable from the dashboard (["(tabs)", "index"]).
 */
export function resolveAuthRoute({
  isLoaded,
  isSignedIn,
  segments,
  onboardingComplete,
}: AuthRouteState): AuthRouteDecision {
  if (!isLoaded) {
    return { type: "wait" };
  }

  const isAuthRoute = segments.length === 1 && segments[0] === "index";
  const isOnboardingRoute = segments[0] === "onboarding";

  if (!isSignedIn) {
    return isAuthRoute ? { type: "allow" } : { type: "redirect", href: "/" };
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
