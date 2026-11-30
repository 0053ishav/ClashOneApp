import {
  clearPendingAuthProvider,
  consumePendingAuthProvider,
  getAuthProvider,
  recordAuthProvider,
  setPendingAuthProvider,
} from "@/services/auth/authProviderStorage";

jest.mock("@/storage/mmkv", () => ({
  storage: {
    getString: jest.fn(),
    set: jest.fn(),
  },
}));

import { storage } from "@/storage/mmkv";

describe("auth provider storage", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clearPendingAuthProvider();
    (storage.getString as jest.Mock).mockReturnValue(undefined);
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

  it("keeps persisted provider recording behavior unchanged", () => {
    recordAuthProvider("user_123", "email_password");

    expect(storage.set).toHaveBeenCalledWith(
      expect.any(String),
      JSON.stringify({ user_123: "email_password" }),
    );
    (storage.getString as jest.Mock).mockReturnValue(JSON.stringify({ user_123: "email_password" }));
    expect(getAuthProvider("user_123")).toBe("email_password");
  });
});
