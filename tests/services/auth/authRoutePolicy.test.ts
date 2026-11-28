import { resolveAuthRouteAccess } from "@/services/auth/authRoutePolicy";

describe("resolveAuthRouteAccess", () => {
  it("keeps all routes unavailable until Clerk restores the session", () => {
    expect(
      resolveAuthRouteAccess({
        isLoaded: false,
        isSignedIn: false,
        onboardingComplete: true,
      }),
    ).toEqual({
      isReady: false,
      canAccessSignIn: false,
      canAccessOnboarding: false,
      canAccessApp: false,
    });
  });

  it("allows only sign-in for signed-out users", () => {
    expect(
      resolveAuthRouteAccess({
        isLoaded: true,
        isSignedIn: false,
        onboardingComplete: true,
      }),
    ).toEqual({
      isReady: true,
      canAccessSignIn: true,
      canAccessOnboarding: false,
      canAccessApp: false,
    });
  });

  it("allows only onboarding for a signed-in user who has not completed setup", () => {
    expect(
      resolveAuthRouteAccess({
        isLoaded: true,
        isSignedIn: true,
        onboardingComplete: false,
      }),
    ).toEqual({
      isReady: true,
      canAccessSignIn: false,
      canAccessOnboarding: true,
      canAccessApp: false,
    });
  });

  it("allows the app and disables auth routes for returning users", () => {
    expect(
      resolveAuthRouteAccess({
        isLoaded: true,
        isSignedIn: true,
        onboardingComplete: true,
      }),
    ).toEqual({
      isReady: true,
      canAccessSignIn: false,
      canAccessOnboarding: false,
      canAccessApp: true,
    });
  });

  it("keeps app routes locked when the user signs out", () => {
    const signedOutAccess = resolveAuthRouteAccess({
      isLoaded: true,
      isSignedIn: false,
      onboardingComplete: true,
    });

    expect(signedOutAccess.canAccessApp).toBe(false);
    expect(signedOutAccess.canAccessOnboarding).toBe(false);
  });
});
