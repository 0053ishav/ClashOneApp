const AUTH_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  form_password_length_too_short: "Your password must contain at least 15 characters.",
  form_password_length_too_long: "Your password must be no more than 72 characters.",
  form_password_no_lowercase: "Include at least one lowercase letter.",
  form_password_no_uppercase: "Include at least one uppercase letter.",
  form_password_no_number: "Include at least one number.",
  form_password_no_special_char: "Include a special character.",
  form_password_not_strong_enough: "This password is too easy to guess. Try a longer, less predictable passphrase.",
  form_password_pwned: "This password was found in a known data breach. Please choose another.",
  form_password_compromised: "Your password has been flagged as compromised. Verify your identity to reset it.",
  form_password_matches_identifier: "Your password cannot be your email address, phone number, or username.",
  form_password_size_in_bytes_exceeded: "Your password is too long. Try a shorter one.",
  form_password_incorrect: "Email or password is incorrect.",
  form_identifier_not_found: "Email or password is incorrect.",
  form_password_validation_failed: "We couldn't verify your password. Please try again.",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function getErrorCodes(error: unknown): string[] {
  if (!isRecord(error)) return [];

  const codes: string[] = [];
  if (typeof error.code === "string") codes.push(error.code);

  const collect = (candidate: unknown) => {
    if (!Array.isArray(candidate)) return;
    for (const item of candidate) {
      if (isRecord(item) && typeof item.code === "string") {
        codes.push(item.code);
      }
    }
  };

  collect(error.errors);
  if (isRecord(error.response)) collect(error.response.errors);

  return codes;
}

function isNetworkError(error: unknown): boolean {
  if (!isRecord(error)) return false;
  if (error.name === "NetworkError") return true;
  if (typeof error.message !== "string") return false;

  return /network request failed|failed to fetch|network error|internet connection|offline/i.test(
    error.message,
  );
}

export function getAuthErrorMessage(
  error: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  const code = getErrorCodes(error).find((candidate) =>
    Object.prototype.hasOwnProperty.call(AUTH_ERROR_MESSAGES, candidate),
  );

  if (code) return AUTH_ERROR_MESSAGES[code];
  if (isNetworkError(error)) {
    return "Unable to connect. Check your internet connection and try again.";
  }

  return fallback;
}
