import {
  getPasswordValidationMessage,
  PASSWORD_POLICY,
  validatePassword,
} from "@/services/auth/passwordPolicy";

describe("passwordPolicy", () => {
  it("accepts the minimum and maximum supported lengths", () => {
    expect(validatePassword("a".repeat(PASSWORD_POLICY.minLength))).toEqual({ valid: true });
    expect(validatePassword("a".repeat(PASSWORD_POLICY.maxLength))).toEqual({ valid: true });
  });

  it("rejects passwords shorter than 15 characters", () => {
    const result = validatePassword("a".repeat(14));
    expect(result).toEqual({ valid: false, reason: "too_short" });
    expect(getPasswordValidationMessage(result)).toContain("15 characters");
  });

  it("rejects passwords longer than 72 characters", () => {
    const result = validatePassword("a".repeat(73));
    expect(result).toEqual({ valid: false, reason: "too_long" });
    expect(getPasswordValidationMessage(result)).toContain("72 characters");
  });
});
