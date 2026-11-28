import { resolveAuthRoute } from "./authRoutePolicy";

describe("resolveAuthRoute", () => {
  it("waits until Clerk restores the session", () => {
    expect(
      resolveAuthRoute({
        isLoaded: false,
        isSignedIn: false,
        segments: ["(tabs)", "index"],
        onboardingComplete: true,
      }),
    ).toEqual({ type: "wait" });
  });

  it("waits until Expo Router resolves the initial route", () => {
    expect(
      resolveAuthRoute({
        isLoaded: true,
        isSignedIn: true,
        segments: [],
        onboardingComplete: true,
      }),
    ).toEqual({ type: "wait" });
  });

  it("allows signed-out users to access only the sign-in route", () => {
    expect(
      resolveAuthRoute({
        isLoaded: true,
        isSignedIn: false,
        segments: ["sign-in"],
        onboardingComplete: false,
      }),
    ).toEqual({ type: "allow" });

    expect(
      resolveAuthRoute({
        isLoaded: true,
        isSignedIn: false,
        segments: ["(tabs)", "index"],
        onboardingComplete: true,
      }),
    ).toEqual({ type: "redirect", href: "/sign-in" });
  });

  it("sends a new signed-in user through onboarding", () => {
    expect(
      resolveAuthRoute({
        isLoaded: true,
        isSignedIn: true,
        segments: ["sign-in"],
        onboardingComplete: false,
      }),
    ).toEqual({ type: "redirect", href: "/onboarding" });
  });

  it("sends a returning signed-in user to the dashboard", () => {
    expect(
      resolveAuthRoute({
        isLoaded: true,
        isSignedIn: true,
        segments: ["sign-in"],
        onboardingComplete: true,
      }),
    ).toEqual({ type: "redirect", href: "/(tabs)" });
  });

  it("allows signed-in users to complete onboarding", () => {
    expect(
      resolveAuthRoute({
        isLoaded: true,
        isSignedIn: true,
        segments: ["onboarding"],
        onboardingComplete: false,
      }),
    ).toEqual({ type: "allow" });
  });

  it("redirects completed users away from onboarding", () => {
    expect(
      resolveAuthRoute({
        isLoaded: true,
        isSignedIn: true,
        segments: ["onboarding"],
        onboardingComplete: true,
      }),
    ).toEqual({ type: "redirect", href: "/(tabs)" });
  });

  it("allows signed-in users to access protected setup and app routes", () => {
    for (const segments of [["add-account"], ["(tabs)", "settings"], ["privacy"]]) {
      expect(
        resolveAuthRoute({
          isLoaded: true,
          isSignedIn: true,
          segments,
          onboardingComplete: true,
        }),
      ).toEqual({ type: "allow" });
    }
  });
});
