import DiscordIcon from "@/assets/images/auth/discord.svg";
import GoogleIcon from "@/assets/images/auth/google.svg";
import { HOME_BRANDING_ICON } from "@/config/branding";
import { ENV } from "@/config/env";
import { getAuthErrorMessage } from "@/services/auth/authErrorMessage";
import {
  clearPendingAuthProvider,
  setPendingAuthProvider,
} from "@/services/auth/authProviderStorage";
import {
  getPasswordValidationMessage,
  validatePassword,
} from "@/services/auth/passwordPolicy";
import {
  isCompromisedPasswordError,
  resolveSignInContinuation,
} from "@/services/auth/signInContinuation";
import { useHomeColors } from "@/theme/useHomeColors";
import { useSignIn, useSignUp, useSSO } from "@clerk/expo";
import { Ionicons } from "@expo/vector-icons";
import * as AuthSession from "expo-auth-session";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  ImageBackground,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

WebBrowser.maybeCompleteAuthSession();

const AUTH_BACKGROUND_IMAGE = require("@/assets/images/auth/auth-background.png");

type AuthMode = "sign-in" | "sign-up";
type AuthStep =
  | "credentials"
  | "verification"
  | "second-factor"
  | "compromised-code";

type SocialStrategy = "oauth_google" | "oauth_discord";

function isOAuthCancellation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { code?: string; message?: string };
  return (
    candidate.code === "ERR_REQUEST_CANCELED" ||
    candidate.code === "SIGN_IN_CANCELLED" ||
    candidate.code === "DISMISS" ||
    candidate.code === "-5" ||
    candidate.message?.toLowerCase().includes("cancel") === true
  );
}

export default function SignInScreen() {
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  const { startSSOFlow } = useSSO();
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const router = useRouter();
  const themeColors = useHomeColors();
  const palette = useMemo(
    () => ({
      navy: themeColors.background,
      ink: themeColors.textDark,
      navySoft: themeColors.surfaceRaised,
      surface: themeColors.surface,
      surfaceRaised: themeColors.surfaceRaised,
      border: themeColors.border,
      gold: themeColors.gold,
      goldBright: themeColors.gold,
      text: themeColors.textPrimary,
      muted: themeColors.textSecondary,
      danger: themeColors.dangerLight,
      success: themeColors.success,
    }),
    [themeColors],
  );
  const styles = useMemo(() => createStyles(palette), [palette]);
  const isLightTheme = themeColors.background === "#F4F6FA";

  const [authMode, setAuthMode] = useState<AuthMode>(
    mode === "sign-in" ? "sign-in" : "sign-up",
  );
  const [step, setStep] = useState<AuthStep>("credentials");
  const [emailAddress, setEmailAddress] = useState("");
  const [password, setPassword] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [secondFactorStrategy, setSecondFactorStrategy] = useState<
    "email_code" | "totp" | null
  >(null);
  const [legalAccepted, setLegalAccepted] = useState(false);
  const [verificationResendCooldown, setVerificationResendCooldown] =
    useState(0);
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  const TERMS_URL = ENV.LEGAL.TERMS_URL;
  const PRIVACY_URL = ENV.LEGAL.PRIVACY_URL;
  useEffect(() => {
    if (verificationResendCooldown <= 0) return;
    const timeout = setTimeout(
      () =>
        setVerificationResendCooldown((remaining) =>
          Math.max(0, remaining - 1),
        ),
      1000,
    );
    return () => clearTimeout(timeout);
  }, [verificationResendCooldown]);

  useEffect(() => {
    if (mode === "sign-in" || mode === "sign-up") {
      setAuthMode(mode);
      setStep("credentials");
      setErrorMessage(null);
      setNoticeMessage(null);
    }
  }, [mode]);

  const handleCreateAccount = async () => {
    if (!signUp || isSubmitting) return;

    setErrorMessage(null);
    setNoticeMessage(null);
    const validationMessage = getPasswordValidationMessage(
      validatePassword(password),
    );
    if (validationMessage) {
      setErrorMessage(validationMessage);
      return;
    }
    setIsSubmitting(true);

    try {
      if (!legalAccepted) {
        setErrorMessage(
          "Please accept the Terms of Service and Privacy Policy to create an account.",
        );
        return;
      }
      const { error } = await signUp.password({
        emailAddress: emailAddress.trim(),
        password,
        legalAccepted: true,
      });

      if (error) {
        setErrorMessage(getAuthErrorMessage(error));
        return;
      }

      const { error: verificationError } =
        await signUp.verifications.sendEmailCode();
      setVerificationResendCooldown(30);

      if (verificationError) {
        setErrorMessage(getAuthErrorMessage(verificationError));
        return;
      }

      setStep("verification");
      setNoticeMessage("Check your inbox for the verification code.");
    } catch (error) {
      clearPendingAuthProvider();
      setErrorMessage(getAuthErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignIn = async () => {
    if (!signIn || isSubmitting) return;

    setErrorMessage(null);
    setNoticeMessage(null);
    setIsSubmitting(true);

    try {
      const { error } = await signIn.password({
        emailAddress: emailAddress.trim(),
        password,
      });

      if (error) {
        if (isCompromisedPasswordError(error.code)) {
          const { error: codeError } = await signIn.emailCode.sendCode();
          if (codeError) {
            setErrorMessage(
              "Your password is compromised. We could not send an email sign-in code. Try again later or contact support.",
            );
            return;
          }
          setVerificationCode("");
          setVerificationResendCooldown(30);
          setStep("compromised-code");
          setNoticeMessage(
            "Your password is compromised. Verify your email to continue, then Clerk will require you to set a new password.",
          );
          return;
        }
        setErrorMessage(getAuthErrorMessage(error));
        return;
      }

      const continuation = resolveSignInContinuation(
        signIn.status,
        signIn.supportedSecondFactors ?? [],
      );

      if (continuation.kind === "verify_second_factor") {
        if (continuation.strategy === "email_code") {
          const { error: codeError } = await signIn.mfa.sendEmailCode();
          if (codeError) {
            setErrorMessage(getAuthErrorMessage(codeError));
            return;
          }
          setVerificationResendCooldown(30);
          setNoticeMessage(
            "A verification code was sent to your verified email address.",
          );
        } else {
          setNoticeMessage("Enter the code from your authenticator app.");
        }
        setSecondFactorStrategy(continuation.strategy);
        setStep("second-factor");
        return;
      }

      if (continuation.kind === "unsupported") {
        setErrorMessage(
          "Clerk requires another authentication step (" +
            continuation.status +
            ") that this version of Clash One does not support. Please contact support.",
        );
        return;
      }

      setPendingAuthProvider("email_password");
      const { error: finalizeError } = await signIn.finalize();
      if (finalizeError) {
        clearPendingAuthProvider();
        setErrorMessage(getAuthErrorMessage(finalizeError));
        return;
      }
    } catch (error) {
      clearPendingAuthProvider();
      setErrorMessage(getAuthErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendCompromisedCode = async () => {
    if (!signIn || isSubmitting || verificationResendCooldown > 0) return;
    setErrorMessage(null);
    setNoticeMessage(null);
    setIsSubmitting(true);
    try {
      const { error } = await signIn.emailCode.sendCode();
      if (error) {
        setErrorMessage(
          "We couldn’t send another sign-in code right now. Please wait and try again.",
        );
        return;
      }
      setVerificationResendCooldown(30);
      setNoticeMessage("A new sign-in code has been sent.");
    } catch {
      setErrorMessage(
        "We couldn’t send another sign-in code right now. Please wait and try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendSecondFactorCode = async () => {
    if (!signIn || isSubmitting || verificationResendCooldown > 0) return;
    setErrorMessage(null);
    setNoticeMessage(null);
    setIsSubmitting(true);
    try {
      const { error } = await signIn.mfa.sendEmailCode();
      if (error) {
        setErrorMessage(
          "We couldn’t send another verification code right now. Please wait and try again.",
        );
        return;
      }
      setVerificationResendCooldown(30);
      setNoticeMessage("A new verification code has been sent.");
    } catch {
      setErrorMessage(
        "We couldn’t send another verification code right now. Please wait and try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyCompromisedCode = async () => {
    if (!signIn || isSubmitting) return;
    setErrorMessage(null);
    setNoticeMessage(null);
    setIsSubmitting(true);
    try {
      const { error } = await signIn.emailCode.verifyCode({
        code: verificationCode.trim(),
      });
      if (error) {
        setErrorMessage(
          "That code could not be verified. Check it and try again.",
        );
        return;
      }
      const continuation = resolveSignInContinuation(
        signIn.status,
        signIn.supportedSecondFactors ?? [],
      );
      if (continuation.kind === "verify_second_factor") {
        if (continuation.strategy === "email_code") {
          const { error: factorError } = await signIn.mfa.sendEmailCode();
          if (factorError) {
            setErrorMessage(getAuthErrorMessage(factorError));
            return;
          }
          setVerificationResendCooldown(30);
          setNoticeMessage(
            "A verification code was sent to your verified email address.",
          );
        } else {
          setNoticeMessage("Enter the code from your authenticator app.");
        }
        setSecondFactorStrategy(continuation.strategy);
        setStep("second-factor");
        return;
      }
      if (continuation.kind !== "complete") {
        setErrorMessage(
          "Email verification is not complete yet. Check the code and try again.",
        );
        return;
      }
      setPendingAuthProvider("email_password");
      const { error: finalizeError } = await signIn.finalize();
      if (finalizeError) {
        clearPendingAuthProvider();
        setErrorMessage(getAuthErrorMessage(finalizeError));
      }
      // Clerk's reset-password session task is routed by ClerkProvider.taskUrls.
    } catch (error) {
      clearPendingAuthProvider();
      setErrorMessage(getAuthErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifySecondFactor = async () => {
    if (!signIn || !secondFactorStrategy || isSubmitting) return;
    setErrorMessage(null);
    setNoticeMessage(null);
    setIsSubmitting(true);
    try {
      const result =
        secondFactorStrategy === "email_code"
          ? await signIn.mfa.verifyEmailCode({ code: verificationCode.trim() })
          : await signIn.mfa.verifyTOTP({ code: verificationCode.trim() });
      if (result.error) {
        setErrorMessage(getAuthErrorMessage(result.error));
        return;
      }
      if (signIn.status !== "complete") {
        setErrorMessage(
          "Verification is not complete yet. Check the code and try again.",
        );
        return;
      }
      setPendingAuthProvider("email_password");
      const { error: finalizeError } = await signIn.finalize();
      if (finalizeError) {
        clearPendingAuthProvider();
        setErrorMessage(getAuthErrorMessage(finalizeError));
      }
    } catch (error) {
      clearPendingAuthProvider();
      setErrorMessage(getAuthErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendVerificationCode = async () => {
    if (!signUp || isSubmitting || verificationResendCooldown > 0) return;
    setErrorMessage(null);
    setNoticeMessage(null);
    setIsSubmitting(true);
    try {
      const { error } = await signUp.verifications.sendEmailCode();
      if (error) {
        setErrorMessage(
          "We couldn’t send another code right now. Please wait and try again.",
        );
        return;
      }
      setVerificationResendCooldown(30);
      setNoticeMessage("A new verification code has been sent.");
    } catch {
      setErrorMessage(
        "We couldn’t send another code right now. Please wait and try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyEmail = async () => {
    if (!signUp || isSubmitting) return;

    setErrorMessage(null);
    setNoticeMessage(null);
    setIsSubmitting(true);

    try {
      const { error } = await signUp.verifications.verifyEmailCode({
        code: verificationCode.trim(),
      });

      if (error) {
        setErrorMessage(getAuthErrorMessage(error));
        return;
      }

      if (signUp.status !== "complete") {
        setErrorMessage(
          "Email verification is not complete yet. Please try again.",
        );
        return;
      }

      setPendingAuthProvider("email_password");
      const { error: finalizeError } = await signUp.finalize();
      if (finalizeError) {
        clearPendingAuthProvider();
        setErrorMessage(getAuthErrorMessage(finalizeError));
        return;
      }
    } catch (error) {
      clearPendingAuthProvider();
      setErrorMessage(getAuthErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSocialSignIn = async (strategy: SocialStrategy) => {
    if (isSubmitting) return;

    setErrorMessage(null);
    setNoticeMessage(null);
    setIsSubmitting(true);

    try {
      if (authMode === "sign-up" && !legalAccepted) {
        setErrorMessage(
          "Please accept the Terms of Service and Privacy Policy before creating an account with Google or Discord.",
        );
        return;
      }

      const {
        createdSessionId,
        setActive,
        signUp: oauthSignUp,
      } = await startSSOFlow({
        strategy,
        redirectUrl: AuthSession.makeRedirectUri({
          scheme: "clashone",
          path: "sign-in",
        }),
      });

      if (
        oauthSignUp?.status === "missing_requirements" &&
        oauthSignUp.missingFields.includes("legal_accepted")
      ) {
        if (authMode !== "sign-up" || !legalAccepted) {
          setErrorMessage(
            "This looks like a new account. Switch to Create account and accept the Terms of Service and Privacy Policy to continue.",
          );
          return;
        }
        const updatedOAuthSignUp = await oauthSignUp.update({
          legalAccepted: true,
        });
        if (
          updatedOAuthSignUp.status === "complete" &&
          updatedOAuthSignUp.createdSessionId &&
          setActive
        ) {
          setPendingAuthProvider(
            strategy === "oauth_google" ? "google" : "discord",
          );
          await setActive({ session: updatedOAuthSignUp.createdSessionId });
          return;
        }
        setErrorMessage(
          "Your account still has required sign-up information missing. Please contact support.",
        );
        return;
      }

      if (!createdSessionId || !setActive) {
        setErrorMessage(
          "The sign-in provider did not complete authentication. Please try again.",
        );
        return;
      }

      setPendingAuthProvider(
        strategy === "oauth_google" ? "google" : "discord",
      );
      await setActive({ session: createdSessionId });
    } catch (error) {
      clearPendingAuthProvider();
      if (!isOAuthCancellation(error)) {
        setErrorMessage(getAuthErrorMessage(error));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const switchAuthMode = (nextMode: AuthMode) => {
    setAuthMode(nextMode);
    setStep("credentials");
    setVerificationCode("");
    setErrorMessage(null);
    setNoticeMessage(null);
  };

  const goBackToCredentials = () => {
    setStep("credentials");
    setVerificationCode("");
    setErrorMessage(null);
    setNoticeMessage(null);
    void signIn?.reset();
  };

  const submitLabel =
    step === "compromised-code"
      ? "Verify and continue"
      : step === "second-factor"
        ? "Verify sign-in"
        : step === "verification"
          ? "Verify email"
          : authMode === "sign-in"
            ? "Sign in"
            : "Create account";

  const isSubmitDisabled =
    isSubmitting ||
    (step === "credentials"
      ? !emailAddress.trim() ||
        !password ||
        (authMode === "sign-up" &&
          (!validatePassword(password).valid || !legalAccepted))
      : step === "verification"
        ? !verificationCode.trim()
        : !verificationCode.trim());

  const handleSubmit = () => {
    if (step === "compromised-code") return void handleVerifyCompromisedCode();
    if (step === "second-factor") return void handleVerifySecondFactor();
    if (step === "verification") return void handleVerifyEmail();
    if (authMode === "sign-in") return void handleSignIn();
    return void handleCreateAccount();
  };

  return (
    <View style={styles.screen}>
      {AUTH_BACKGROUND_IMAGE ? (
        <ImageBackground
          source={AUTH_BACKGROUND_IMAGE}
          resizeMode="cover"
          style={StyleSheet.absoluteFill}
        >
          <View
            style={[styles.imageScrim, isLightTheme && styles.lightImageScrim]}
          />
        </ImageBackground>
      ) : (
        <View pointerEvents="none" style={styles.backgroundPlaceholder}>
          <View style={styles.backgroundGlowTop} />
          <View style={styles.backgroundGlowBottom} />
          <View style={styles.backgroundGrid} />
        </View>
      )}

      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.flex}
        >
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.brandHeader}>
              <Image
                source={HOME_BRANDING_ICON}
                style={styles.brandIcon}
                resizeMode="contain"
                accessibilityLabel="Clash One app icon"
              />
              <Text style={styles.brandName}>CLASH ONE</Text>
              <Text style={styles.brandCaption}>
                YOUR VILLAGE. YOUR PROGRESS.
              </Text>
            </View>

            <View style={styles.authCard}>
              <View style={styles.cardTopLine} />
              <Text style={styles.eyebrow}>
                {step === "compromised-code"
                  ? "PASSWORD SECURITY CHECK"
                  : step === "second-factor"
                    ? "VERIFY YOUR IDENTITY"
                    : step === "verification"
                      ? "SECURE YOUR ACCOUNT"
                      : authMode === "sign-up"
                        ? "GET STARTED"
                        : "WELCOME BACK"}
              </Text>
              <Text style={styles.title}>
                {step === "compromised-code"
                  ? "Verify your email"
                  : step === "second-factor"
                    ? "Verify it’s you"
                    : step === "verification"
                      ? "Verify your email"
                      : authMode === "sign-up"
                        ? "Create your account"
                        : "Good to see you"}
              </Text>
              <Text style={styles.subtitle}>
                {step === "compromised-code"
                  ? `Enter the sign-in code sent to ${emailAddress.trim()}.`
                  : step === "second-factor"
                    ? secondFactorStrategy === "totp"
                      ? "Enter the six-digit code from your authenticator app."
                      : `Enter the verification code sent to ${emailAddress.trim()}.`
                    : step === "verification"
                      ? `Enter the verification code sent to ${emailAddress.trim()}.`
                      : authMode === "sign-up"
                        ? "Track every upgrade, plan your progression, and keep your villages in sync."
                        : "Sign in to pick up right where your village left off."}
              </Text>

              {step === "credentials" ? (
                <>
                  {authMode === "sign-up" && (
                    <View style={styles.benefitRow}>
                      <View style={styles.benefitItem}>
                        <Ionicons
                          name="cloud-done-outline"
                          size={14}
                          color={palette.gold}
                        />
                        <Text style={styles.benefitText}>Cloud sync</Text>
                      </View>
                      <View style={styles.benefitItem}>
                        <Ionicons
                          name="time-outline"
                          size={14}
                          color={palette.gold}
                        />
                        <Text style={styles.benefitText}>Upgrade tracking</Text>
                      </View>
                    </View>
                  )}

                  <Text style={styles.label}>Email address</Text>
                  <View style={styles.inputShell}>
                    <Ionicons
                      name="mail-outline"
                      size={18}
                      color={palette.muted}
                    />
                    <TextInput
                      autoCapitalize="none"
                      autoComplete="email"
                      autoCorrect={false}
                      editable={!isSubmitting}
                      keyboardType="email-address"
                      onChangeText={setEmailAddress}
                      placeholder="you@example.com"
                      placeholderTextColor={palette.muted}
                      returnKeyType="next"
                      style={styles.input}
                      value={emailAddress}
                    />
                  </View>

                  <View style={styles.passwordLabelRow}>
                    <Text style={styles.label}>Password</Text>
                    {authMode === "sign-in" && (
                      <Pressable
                        accessibilityRole="button"
                        disabled={isSubmitting}
                        onPress={() =>
                          router.push({
                            pathname: "/forgot-password",
                            params: emailAddress.trim()
                              ? { email: emailAddress.trim() }
                              : {},
                          })
                        }
                        hitSlop={8}
                      >
                        <Text style={styles.forgotPassword}>
                          Forgot password?
                        </Text>
                      </Pressable>
                    )}
                  </View>
                  <View style={styles.inputShell}>
                    <Ionicons
                      name="lock-closed-outline"
                      size={18}
                      color={palette.muted}
                    />
                    <TextInput
                      autoCapitalize="none"
                      autoComplete={
                        authMode === "sign-in"
                          ? "current-password"
                          : "new-password"
                      }
                      editable={!isSubmitting}
                      onChangeText={setPassword}
                      onSubmitEditing={handleSubmit}
                      placeholder={
                        authMode === "sign-in"
                          ? "Enter your password"
                          : "15–72 characters"
                      }
                      placeholderTextColor={palette.muted}
                      returnKeyType="done"
                      secureTextEntry={!showPassword}
                      maxLength={72}
                      style={styles.input}
                      value={password}
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={
                        showPassword ? "Hide password" : "Show password"
                      }
                      onPress={() => setShowPassword((visible) => !visible)}
                      hitSlop={10}
                      style={styles.eyeButton}
                    >
                      <Ionicons
                        name={showPassword ? "eye-off-outline" : "eye-outline"}
                        size={19}
                        color={palette.muted}
                      />
                    </Pressable>
                  </View>
                  {authMode === "sign-up" && (
                    <Text style={styles.helperText}>Use 15–72 characters.</Text>
                  )}

                  {authMode === "sign-up" && (
                    <View style={styles.legalConsentRow}>
                      <Pressable
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: legalAccepted }}
                        accessibilityLabel="Accept Terms of Service and Privacy Policy"
                        onPress={() =>
                          setLegalAccepted((accepted) => !accepted)
                        }
                        hitSlop={8}
                      >
                        <Ionicons
                          name={legalAccepted ? "checkbox" : "square-outline"}
                          size={20}
                          color={legalAccepted ? palette.gold : palette.muted}
                        />
                      </Pressable>
                      <Text style={styles.legalConsentText}>
                        I agree to the{" "}
                        <Text
                          onPress={() => void Linking.openURL(TERMS_URL)}
                          style={styles.legalConsentLink}
                        >
                          Terms of Service
                        </Text>{" "}
                        and{" "}
                        <Text
                          onPress={() => void Linking.openURL(PRIVACY_URL)}
                          style={styles.legalConsentLink}
                        >
                          Privacy Policy
                        </Text>
                        .
                      </Text>
                    </View>
                  )}
                </>
              ) : step === "verification" ||
                step === "second-factor" ||
                step === "compromised-code" ? (
                <>
                  <Text style={styles.label}>
                    {step === "second-factor" && secondFactorStrategy === "totp"
                      ? "Authenticator code"
                      : "Verification code"}
                  </Text>
                  <View style={styles.inputShell}>
                    <Ionicons
                      name="keypad-outline"
                      size={18}
                      color={palette.muted}
                    />
                    <TextInput
                      autoComplete="one-time-code"
                      autoFocus
                      editable={!isSubmitting}
                      keyboardType="number-pad"
                      onChangeText={setVerificationCode}
                      placeholder="Enter 6-digit code"
                      placeholderTextColor={palette.muted}
                      style={styles.input}
                      value={verificationCode}
                    />
                  </View>
                  {step === "verification" ||
                  step === "compromised-code" ||
                  (step === "second-factor" &&
                    secondFactorStrategy === "email_code") ? (
                    <Pressable
                      accessibilityRole="button"
                      disabled={isSubmitting || verificationResendCooldown > 0}
                      onPress={() =>
                        void (step === "compromised-code"
                          ? handleResendCompromisedCode()
                          : step === "second-factor"
                            ? handleResendSecondFactorCode()
                            : handleResendVerificationCode())
                      }
                      style={styles.inlineBackButton}
                    >
                      <Text style={styles.inlineBackText}>
                        {verificationResendCooldown > 0
                          ? "Resend code in " + verificationResendCooldown + "s"
                          : "Resend verification code"}
                      </Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    disabled={isSubmitting}
                    onPress={goBackToCredentials}
                    style={styles.inlineBackButton}
                  >
                    <Ionicons
                      name="arrow-back"
                      size={14}
                      color={palette.muted}
                    />
                    <Text style={styles.inlineBackText}>
                      Change email or go back
                    </Text>
                  </Pressable>
                </>
              ) : null}

              {errorMessage ? (
                <View style={styles.messageError}>
                  <Ionicons
                    name="alert-circle-outline"
                    size={17}
                    color={palette.danger}
                  />
                  <Text accessibilityRole="alert" style={styles.errorText}>
                    {errorMessage}
                  </Text>
                </View>
              ) : null}
              {noticeMessage ? (
                <View style={styles.messageNotice}>
                  <Ionicons
                    name="information-circle-outline"
                    size={17}
                    color={palette.success}
                  />
                  <Text style={styles.noticeText}>{noticeMessage}</Text>
                </View>
              ) : null}

              <Pressable
                accessibilityRole="button"
                disabled={isSubmitDisabled}
                onPress={handleSubmit}
                style={({ pressed }) => [
                  styles.primaryButton,
                  pressed && styles.primaryButtonPressed,
                  isSubmitDisabled && styles.primaryButtonDisabled,
                ]}
              >
                {isSubmitting ? (
                  <ActivityIndicator color={palette.ink} />
                ) : (
                  <>
                    <Text style={styles.primaryButtonText}>{submitLabel}</Text>
                    <Ionicons
                      name="arrow-forward"
                      size={18}
                      color={palette.ink}
                    />
                  </>
                )}
              </Pressable>

              {step === "credentials" ? (
                <>
                  <View style={styles.divider}>
                    <View style={styles.dividerLine} />
                    <Text style={styles.dividerText}>OR CONTINUE WITH</Text>
                    <View style={styles.dividerLine} />
                  </View>

                  <View style={styles.socialRow}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={isSubmitting}
                      onPress={() => void handleSocialSignIn("oauth_google")}
                      style={({ pressed }) => [
                        styles.socialButton,
                        pressed && styles.socialButtonPressed,
                      ]}
                    >
                      <GoogleIcon width={19} height={20} />
                      <Text style={styles.socialButtonText}>Google</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      disabled={isSubmitting}
                      onPress={() => void handleSocialSignIn("oauth_discord")}
                      style={({ pressed }) => [
                        styles.socialButton,
                        pressed && styles.socialButtonPressed,
                      ]}
                    >
                      <DiscordIcon width={23} height={18} />
                      <Text style={styles.socialButtonText}>Discord</Text>
                    </Pressable>
                  </View>

                  <View style={styles.modeSwitch}>
                    <Text style={styles.modeSwitchText}>
                      {authMode === "sign-in"
                        ? "New to Clash One?"
                        : "Already have an account?"}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      disabled={isSubmitting}
                      onPress={() =>
                        switchAuthMode(
                          authMode === "sign-in" ? "sign-up" : "sign-in",
                        )
                      }
                      hitSlop={8}
                    >
                      <Text style={styles.modeSwitchAction}>
                        {authMode === "sign-in" ? "Create account" : "Sign in"}
                      </Text>
                    </Pressable>
                  </View>
                </>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  disabled={isSubmitting}
                  onPress={goBackToCredentials}
                  style={styles.secondaryButton}
                >
                  <Text style={styles.secondaryButtonText}>
                    Back to sign in
                  </Text>
                </Pressable>
              )}
            </View>

            <View style={styles.footer}>
              <View style={styles.footerSecurity}>
                <Ionicons
                  name="shield-checkmark-outline"
                  size={13}
                  color={palette.muted}
                />
                <Text style={styles.footerSecurityText}>
                  Secure authentication powered by Clerk
                </Text>
              </View>
              <Text style={styles.footerLegal}>
                By continuing, you agree to keep your account credentials
                secure.
              </Text>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

type AuthPalette = {
  navy: string;
  ink: string;
  navySoft: string;
  surface: string;
  surfaceRaised: string;
  border: string;
  gold: string;
  goldBright: string;
  text: string;
  muted: string;
  danger: string;
  success: string;
};

const createStyles = (colors: AuthPalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    screen: { flex: 1, backgroundColor: colors.navy },
    safeArea: { flex: 1 },
    loadingContainer: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.navy,
    },
    backgroundPlaceholder: {
      ...StyleSheet.absoluteFillObject,
      overflow: "hidden",
      backgroundColor: colors.navy,
    },
    backgroundGlowTop: {
      position: "absolute",
      top: -180,
      right: -120,
      width: 420,
      height: 420,
      borderRadius: 210,
      backgroundColor: "rgba(246, 196, 83, 0.12)",
    },
    backgroundGlowBottom: {
      position: "absolute",
      bottom: -260,
      left: -150,
      width: 480,
      height: 480,
      borderRadius: 240,
      backgroundColor: "rgba(49, 91, 145, 0.24)",
    },
    backgroundGrid: {
      ...StyleSheet.absoluteFillObject,
      borderTopWidth: 1,
      borderColor: "rgba(255,255,255,0.025)",
      opacity: 0.6,
    },
    imageScrim: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: "rgba(4, 12, 26, 0.78)",
    },
    lightImageScrim: {
      backgroundColor: "rgba(255, 255, 255, 0.22)",
    },
    content: {
      flexGrow: 1,
      justifyContent: "center",
      paddingHorizontal: 22,
      paddingTop: 28,
      paddingBottom: 30,
    },
    brandHeader: {
      alignItems: "center",
      marginBottom: 25,
    },
    brandIcon: {
      width: 64,
      height: 64,
      marginBottom: 12,
    },
    brandName: {
      color: colors.text,
      fontSize: 15,
      fontWeight: "900",
      letterSpacing: 3.2,
    },
    brandCaption: {
      color: colors.muted,
      fontSize: 9,
      fontWeight: "700",
      letterSpacing: 2,
      marginTop: 5,
    },
    authCard: {
      width: "100%",
      maxWidth: 460,
      alignSelf: "center",
      paddingHorizontal: 22,
      paddingTop: 15,
      paddingBottom: 20,
      borderRadius: 23,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: "hidden",
      shadowColor: "#000",
      shadowOpacity: 0.3,
      shadowRadius: 28,
      shadowOffset: { width: 0, height: 14 },
      elevation: 10,
    },
    cardTopLine: {
      position: "absolute",
      top: 0,
      left: 24,
      right: 24,
      height: 2,
      backgroundColor: colors.gold,
      opacity: 0.85,
    },
    accountNotice: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 10,
      padding: 12,
      borderRadius: 13,
      backgroundColor: "rgba(246, 196, 83, 0.09)",
      borderWidth: 1,
      borderColor: "rgba(246, 196, 83, 0.2)",
      marginBottom: 20,
    },
    accountNoticeCopy: { flex: 1, gap: 3 },
    accountNoticeTitle: {
      color: colors.goldBright,
      fontSize: 12,
      fontWeight: "800",
    },
    accountNoticeText: { color: colors.muted, fontSize: 11, lineHeight: 16 },
    eyebrow: {
      color: colors.gold,
      fontSize: 10,
      fontWeight: "900",
      letterSpacing: 2.2,
    },
    title: {
      color: colors.text,
      fontSize: 27,
      fontWeight: "900",
      letterSpacing: -0.7,
      marginTop: 9,
    },
    subtitle: {
      color: colors.muted,
      fontSize: 13,
      lineHeight: 20,
      marginTop: 8,
      marginBottom: 20,
    },
    benefitRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 14,
      marginBottom: 6,
    },
    benefitItem: { flexDirection: "row", alignItems: "center", gap: 5 },
    benefitText: { color: colors.muted, fontSize: 10, fontWeight: "700" },
    label: {
      color: colors.text,
      fontSize: 12,
      fontWeight: "800",
      marginBottom: 8,
      marginTop: 13,
    },
    passwordLabelRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    forgotPassword: {
      color: colors.gold,
      fontSize: 11,
      fontWeight: "800",
      marginTop: 13,
      marginBottom: 8,
    },
    inputShell: {
      minHeight: 52,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 14,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: "rgba(148, 163, 184, 0.22)",
      backgroundColor: colors.navy,
    },
    input: {
      flex: 1,
      minWidth: 0,
      minHeight: 50,
      color: colors.text,
      paddingVertical: 0,
      fontSize: 14,
    },
    eyeButton: {
      width: 32,
      height: 40,
      alignItems: "center",
      justifyContent: "center",
    },
    helperText: {
      color: colors.muted,
      fontSize: 10,
      marginTop: 7,
    },
    messageError: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 8,
      padding: 11,
      borderRadius: 10,
      backgroundColor: "rgba(251, 113, 133, 0.09)",
      marginTop: 14,
    },
    errorText: { flex: 1, color: colors.danger, fontSize: 12, lineHeight: 17 },
    messageNotice: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 8,
      padding: 11,
      borderRadius: 10,
      backgroundColor: "rgba(110, 231, 183, 0.08)",
      marginTop: 14,
    },
    noticeText: {
      flex: 1,
      color: colors.success,
      fontSize: 12,
      lineHeight: 17,
    },
    primaryButton: {
      minHeight: 53,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 10,
      borderRadius: 13,
      backgroundColor: colors.gold,
      marginTop: 22,
      shadowColor: colors.gold,
      shadowOpacity: 0.14,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 },
      elevation: 3,
    },
    primaryButtonPressed: { opacity: 0.86, transform: [{ scale: 0.99 }] },
    primaryButtonDisabled: { opacity: 0.42 },
    primaryButtonText: {
      color: colors.ink,
      fontSize: 14,
      fontWeight: "900",
      letterSpacing: 0.2,
    },
    divider: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      marginVertical: 21,
    },
    dividerLine: {
      flex: 1,
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
    },
    dividerText: {
      color: colors.muted,
      fontSize: 9,
      fontWeight: "800",
      letterSpacing: 1.2,
    },
    socialRow: { flexDirection: "row", gap: 10 },
    socialButton: {
      flex: 1,
      minHeight: 48,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 9,
      borderRadius: 11,
      borderWidth: 1,
      borderColor: "rgba(148, 163, 184, 0.24)",
      backgroundColor: colors.surfaceRaised,
    },
    socialButtonPressed: { backgroundColor: colors.border },
    socialButtonText: { color: colors.text, fontSize: 12, fontWeight: "800" },
    modeSwitch: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "center",
      alignItems: "center",
      gap: 5,
      marginTop: 23,
    },
    modeSwitchText: { color: colors.muted, fontSize: 12 },
    modeSwitchAction: { color: colors.gold, fontSize: 12, fontWeight: "900" },
    inlineBackButton: {
      alignSelf: "flex-start",
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingVertical: 12,
    },
    inlineBackText: { color: colors.muted, fontSize: 11, fontWeight: "700" },
    secondaryButton: { alignItems: "center", paddingVertical: 17 },
    secondaryButtonText: {
      color: colors.gold,
      fontSize: 12,
      fontWeight: "800",
    },
    footer: { alignItems: "center", gap: 7, marginTop: 21 },
    footerSecurity: { flexDirection: "row", alignItems: "center", gap: 6 },
    footerSecurityText: {
      color: colors.muted,
      fontSize: 10,
      fontWeight: "700",
    },
    legalConsentRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 9,
      marginBottom: 16,
    },
    legalConsentText: {
      flex: 1,
      color: colors.muted,
      fontSize: 11,
      lineHeight: 17,
    },
    legalConsentLink: { color: colors.gold, fontWeight: "700" },
    footerLegal: {
      color: colors.muted,
      fontSize: 9,
      textAlign: "center",
      lineHeight: 14,
    },
    returnButton: { paddingVertical: 8 },
    returnButtonText: { color: colors.gold, fontSize: 11, fontWeight: "800" },
  });
