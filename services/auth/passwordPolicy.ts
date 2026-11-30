export const PASSWORD_POLICY = {
  minLength: 15,
  maxLength: 72,
} as const;

export type PasswordValidation =
  | { valid: true }
  | { valid: false; reason: "too_short" | "too_long" };

export function validatePassword(password: string): PasswordValidation {
  if (password.length < PASSWORD_POLICY.minLength) {
    return { valid: false, reason: "too_short" };
  }
  if (password.length > PASSWORD_POLICY.maxLength) {
    return { valid: false, reason: "too_long" };
  }
  return { valid: true };
}

export function getPasswordValidationMessage(
  validation: PasswordValidation,
): string | null {
  if (validation.valid) return null;
  return validation.reason === "too_short"
    ? `Password must be at least ${PASSWORD_POLICY.minLength} characters.`
    : `Password must be no more than ${PASSWORD_POLICY.maxLength} characters.`;
}
