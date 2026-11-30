import { resolveAuthRouteAccess, type AuthRouteInput, type AuthRouteState } from "@/services/auth/authRoutePolicy";

describe("resolveAuthRouteAccess", () => {
  it("resolves all 16 combinations and exposes exactly one route group", () => {
    const expected = (input: AuthRouteInput): AuthRouteState => {
      if (!input.isLoaded) return "restoring";
      if (!input.isSignedIn) return "signed_out";
      if (!input.onboardingComplete) return "needs_onboarding";
      if (!input.bootReady) return "bootstrapping";
      return "ready";
    };

    for (const isLoaded of [false, true]) {
      for (const isSignedIn of [false, true]) {
        for (const onboardingComplete of [false, true]) {
          for (const bootReady of [false, true]) {
            const input = { isLoaded, isSignedIn, onboardingComplete, bootReady };
            const access = resolveAuthRouteAccess(input);
            const flags = [
              access.canAccessLoading,
              access.canAccessSignIn,
              access.canAccessOnboarding,
              access.canAccessApp,
            ];

            expect(access.state).toBe(expected(input));
            expect(flags.filter(Boolean)).toHaveLength(1);
            expect(access.canAccessLoading).toBe(
              access.state === "restoring" || access.state === "bootstrapping",
            );
            expect(access.canAccessSignIn).toBe(access.state === "signed_out");
            expect(access.canAccessOnboarding).toBe(access.state === "needs_onboarding");
            expect(access.canAccessApp).toBe(access.state === "ready");
          }
        }
      }
    }
  });
});
