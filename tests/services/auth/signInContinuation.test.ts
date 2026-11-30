import {
  isCompromisedPasswordError,
  resolveSignInContinuation,
} from "@/services/auth/signInContinuation";

describe("resolveSignInContinuation", () => {
  it("allows a completed sign-in to finalize", () => {
    expect(resolveSignInContinuation("complete")).toEqual({ kind: "complete" });
  });

  it.each(["needs_client_trust", "needs_second_factor"])(
    "selects email verification for %s when supported",
    (status) => {
      expect(resolveSignInContinuation(status, [{ strategy: "email_code" }])).toEqual({
        kind: "verify_second_factor",
        strategy: "email_code",
      });
    },
  );

  it("supports authenticator TOTP when email code is unavailable", () => {
    expect(resolveSignInContinuation("needs_second_factor", [{ strategy: "totp" }])).toEqual({
      kind: "verify_second_factor",
      strategy: "totp",
    });
  });

  it("prefers email code when both supported factors are available", () => {
    expect(resolveSignInContinuation("needs_client_trust", [
      { strategy: "totp" },
      { strategy: "email_code" },
    ])).toEqual({ kind: "verify_second_factor", strategy: "email_code" });
  });

  it("routes password replacement requirements to recovery", () => {
    expect(resolveSignInContinuation("needs_new_password")).toEqual({ kind: "replace_password" });
  });

  it("does not silently accept unsupported states or factors", () => {
    expect(resolveSignInContinuation("needs_protect_check")).toEqual({
      kind: "unsupported",
      status: "needs_protect_check",
    });
    expect(resolveSignInContinuation("needs_client_trust", [{ strategy: "email_link" }])).toEqual({
      kind: "unsupported",
      status: "needs_client_trust",
    });
  });
});

describe("isCompromisedPasswordError", () => {
  it("recognizes Clerk's compromised-password response", () => {
    expect(isCompromisedPasswordError("form_password_compromised")).toBe(true);
    expect(isCompromisedPasswordError("form_password_incorrect")).toBe(false);
    expect(isCompromisedPasswordError(undefined)).toBe(false);
  });
});
