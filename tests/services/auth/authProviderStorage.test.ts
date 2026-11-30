import { storage } from "@/storage/mmkv";
import {
  clearPendingAuthProvider,
  consumePendingAuthProvider,
  getAuthProvider,
  getAuthProviderLabel,
  recordAuthProvider,
  setPendingAuthProvider,
} from "@/services/auth/authProviderStorage";

jest.mock("@/storage/mmkv", () => ({
  storage: {
    getString: jest.fn(),
    set: jest.fn(),
  },
}));

const mockGetString = jest.mocked(storage.getString);
const mockSet = jest.mocked(storage.set);

describe("auth provider storage", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetString.mockReturnValue(undefined);
    clearPendingAuthProvider();
  });

  it("consumes a pending provider exactly once", () => {
    setPendingAuthProvider("google");

    expect(consumePendingAuthProvider()).toBe("google");
    expect(consumePendingAuthProvider()).toBeNull();
  });

  it("clears a pending provider", () => {
    setPendingAuthProvider("discord");
    clearPendingAuthProvider();

    expect(consumePendingAuthProvider()).toBeNull();
  });

  it("returns null when no provider is pending", () => {
    expect(consumePendingAuthProvider()).toBeNull();
  });

  it("records the provider against the authenticated Clerk user", () => {
    recordAuthProvider("user_google", "google");

    expect(mockSet).toHaveBeenCalledWith(
      "auth_providers_by_user",
      JSON.stringify({ user_google: "google" }),
    );
  });

  it("preserves provider records for other users", () => {
    mockGetString.mockReturnValue(JSON.stringify({ user_google: "google" }));

    recordAuthProvider("user_email", "email_password");

    expect(mockSet).toHaveBeenCalledWith(
      "auth_providers_by_user",
      JSON.stringify({
        user_google: "google",
        user_email: "email_password",
      }),
    );
  });

  it("returns the provider recorded for a user without confusing linked accounts", () => {
    mockGetString.mockReturnValue(
      JSON.stringify({ user_google: "google", user_email: "email_password" }),
    );

    expect(getAuthProvider("user_google")).toBe("google");
    expect(getAuthProvider("user_email")).toBe("email_password");
    expect(getAuthProvider("unknown_user")).toBeNull();
  });

  it("ignores malformed storage and unsupported provider values", () => {
    mockGetString.mockReturnValue("{invalid");
    expect(getAuthProvider("user_google")).toBeNull();

    mockGetString.mockReturnValue(
      JSON.stringify({ user_google: "google", user_unknown: "github" }),
    );
    expect(getAuthProvider("user_unknown")).toBeNull();
  });

  it("uses explicit labels for supported providers", () => {
    expect(getAuthProviderLabel("google")).toBe("Google");
    expect(getAuthProviderLabel("discord")).toBe("Discord");
    expect(getAuthProviderLabel("email_password")).toBe("Email & password");
    expect(getAuthProviderLabel(null)).toBe("Login method not recorded");
  });
});
