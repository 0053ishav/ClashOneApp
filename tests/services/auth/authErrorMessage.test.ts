import { getAuthErrorMessage } from "@/services/auth/authErrorMessage";

describe("getAuthErrorMessage", () => {
  it.each([
    ["form_password_length_too_short", "at least 15 characters"],
    ["form_password_length_too_long", "no more than 72 characters"],
    ["form_password_no_lowercase", "lowercase letter"],
    ["form_password_no_uppercase", "uppercase letter"],
    ["form_password_no_number", "at least one number"],
    ["form_password_no_special_char", "special character"],
    ["form_password_not_strong_enough", "too easy to guess"],
    ["form_password_pwned", "known data breach"],
    ["form_password_compromised", "flagged as compromised"],
    ["form_password_matches_identifier", "cannot be your email address"],
    ["form_password_size_in_bytes_exceeded", "too long"],
    ["form_password_incorrect", "Email or password is incorrect"],
    ["form_identifier_not_found", "Email or password is incorrect"],
    ["form_password_validation_failed", "couldn't verify your password"],
  ])("maps %s to a safe explanation", (code, expectedMessage) => {
    expect(getAuthErrorMessage({ code })).toContain(expectedMessage);
  });

  it("extracts codes from Clerk API error arrays", () => {
    expect(
      getAuthErrorMessage({
        errors: [{ code: "form_password_pwned", message: "raw internal detail" }],
      }),
    ).toContain("known data breach");
  });

  it("extracts codes from nested response errors", () => {
    expect(
      getAuthErrorMessage({
        response: { errors: [{ code: "form_password_no_number" }] },
      }),
    ).toContain("at least one number");
  });

  it("uses a safe network message for fetch failures", () => {
    expect(getAuthErrorMessage(new TypeError("Failed to fetch"))).toContain(
      "internet connection",
    );
  });

  it("does not expose raw unknown Clerk messages", () => {
    expect(
      getAuthErrorMessage({
        code: "some_unknown_code",
        message: "internal server response with sensitive details",
      }),
    ).toBe("Something went wrong. Please try again.");
  });

  it("supports a caller-provided safe fallback", () => {
    expect(getAuthErrorMessage(null, "Please try again later.")).toBe(
      "Please try again later.",
    );
  });
});
