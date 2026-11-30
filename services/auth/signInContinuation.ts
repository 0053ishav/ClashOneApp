export type SupportedSecondFactor = {
  strategy: string;
};

export type SignInContinuation =
  | { kind: "complete" }
  | { kind: "verify_second_factor"; strategy: "email_code" | "totp" }
  | { kind: "replace_password" }
  | { kind: "unsupported"; status: string };

export function resolveSignInContinuation(
  status: string,
  supportedFactors: readonly SupportedSecondFactor[] = [],
): SignInContinuation {
  if (status === "complete") return { kind: "complete" };
  if (status === "needs_new_password") return { kind: "replace_password" };

  if (status === "needs_client_trust" || status === "needs_second_factor") {
    if (supportedFactors.some((factor) => factor.strategy === "email_code")) {
      return { kind: "verify_second_factor", strategy: "email_code" };
    }
    if (supportedFactors.some((factor) => factor.strategy === "totp")) {
      return { kind: "verify_second_factor", strategy: "totp" };
    }
  }

  return { kind: "unsupported", status };
}

export function isCompromisedPasswordError(code: unknown): boolean {
  return code === "form_password_compromised";
}
