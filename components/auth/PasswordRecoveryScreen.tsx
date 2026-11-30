import { useAuth, useClerk, useSignIn, useUser } from "@clerk/expo";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { recordAuthProvider } from "@/services/auth/authProviderStorage";
import { isOnboardingComplete } from "@/storage/appConfig";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type RecoveryStep = "email" | "code" | "password";

interface PasswordRecoveryScreenProps {
  step: RecoveryStep;
}

function getErrorMessage(error: unknown): string {
  if (typeof error === "object" && error !== null && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "Something went wrong. Please try again.";
}

export function PasswordRecoveryScreen({ step }: PasswordRecoveryScreenProps) {
  const { signIn } = useSignIn();
  const { isLoaded: isAuthLoaded, isSignedIn } = useAuth();
  const { isLoaded: isUserLoaded, user } = useUser();
  const { signOut } = useClerk();
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? "");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [passwordResetCompleted, setPasswordResetCompleted] = useState(false);

  useEffect(() => {
    if (
      !passwordResetCompleted ||
      !isAuthLoaded ||
      !isUserLoaded ||
      !isSignedIn ||
      !user?.id
    ) {
      return;
    }

    recordAuthProvider(user.id, "email_password");
    router.replace(isOnboardingComplete() ? "/(tabs)" : "/onboarding");
  }, [
    isAuthLoaded,
    isUserLoaded,
    isSignedIn,
    passwordResetCompleted,
    router,
    user?.id,
  ]);

  const submit = async () => {
    if (!signIn || isSubmitting) return;
    setError(null);
    setNotice(null);
    setIsSubmitting(true);
    try {
      if (step === "email") {
        const identifier = email.trim().toLowerCase();
        if (!identifier) {
          setError("Enter the email address associated with your account.");
          return;
        }
        // Clerk rejects a new sign-in attempt while this device has an active
        // single-session account. End that session before starting recovery.
        if (isSignedIn) {
          await signOut();
        }

        const { error: createError } = await signIn.create({ identifier });
        if (createError) {
          setError(createError.message);
          return;
        }
        const { error: sendError } = await signIn.resetPasswordEmailCode.sendCode();
        if (sendError) {
          setError(sendError.message);
          return;
        }
        router.push({ pathname: "/reset-password-code", params: { email: identifier } });
        return;
      }

      if (step === "code") {
        const { error: verifyError } = await signIn.resetPasswordEmailCode.verifyCode({ code: code.trim() });
        if (verifyError) {
          setError(verifyError.message);
          return;
        }
        router.push({ pathname: "/reset-password", params: { email: email.trim() } });
        return;
      }

      if (password.length < 8) {
        setError("Your new password must contain at least 8 characters.");
        return;
      }
      const { error: passwordError } = await signIn.resetPasswordEmailCode.submitPassword({ password });
      if (passwordError) {
        setError(passwordError.message);
        return;
      }
      if (signIn.status !== "complete") {
        setError("Your password was not updated. Please try again.");
        return;
      }
      const { error: finalizeError } = await signIn.finalize();
      if (finalizeError) {
        setError(finalizeError.message);
        return;
      }
      setPasswordResetCompleted(true);
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setIsSubmitting(false);
    }
  };

  const resendCode = async () => {
    if (!signIn || isSubmitting) return;
    setError(null);
    setNotice(null);
    setIsSubmitting(true);
    try {
      const { error: resendError } = await signIn.resetPasswordEmailCode.sendCode();
      if (resendError) setError(resendError.message);
      else setNotice("A new password reset code has been sent.");
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setIsSubmitting(false);
    }
  };

  const title = step === "email" ? "Reset your password" : step === "code" ? "Check your inbox" : "Create a new password";
  const subtitle = step === "email"
    ? "Enter the email linked to your Clash One account. We’ll send you a secure reset code."
    : step === "code"
      ? `Enter the password reset code sent to ${email}.`
      : "Choose a strong password you haven’t used before.";

  return (
    <View style={styles.screen}>
      <View pointerEvents="none" style={styles.background}>
        <View style={styles.glowTop} />
        <View style={styles.glowBottom} />
      </View>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.flex}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <View style={styles.brand}>
              <View style={styles.brandMark}><Text style={styles.brandMarkText}>C</Text></View>
              <Text style={styles.brandName}>CLASH ONE</Text>
              <Text style={styles.brandCaption}>ACCOUNT RECOVERY</Text>
            </View>
            <View style={styles.card}>
              <View style={styles.cardAccent} />
              <View style={styles.stepRow}>
                {(["email", "code", "password"] as const).map((item, index) => (
                  <View key={item} style={styles.stepItem}>
                    <View style={[styles.stepDot, index <= (step === "email" ? 0 : step === "code" ? 1 : 2) && styles.stepDotActive]} />
                    <Text style={styles.stepLabel}>{["EMAIL", "VERIFY", "NEW PASSWORD"][index]}</Text>
                  </View>
                ))}
              </View>
              <Text style={styles.eyebrow}>SECURE ACCOUNT RECOVERY</Text>
              <Text style={styles.title}>{title}</Text>
              <Text style={styles.subtitle}>{subtitle}</Text>

              {step === "email" ? (
                <>
                  <Text style={styles.label}>Email address</Text>
                  <View style={styles.inputShell}>
                    <Ionicons name="mail-outline" size={18} color={palette.muted} />
                    <TextInput value={email} onChangeText={setEmail} placeholder="you@example.com" placeholderTextColor={palette.muted} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" editable={!isSubmitting} returnKeyType="done" onSubmitEditing={() => void submit()} style={styles.input} />
                  </View>
                  {isSignedIn ? (
                    <Text style={styles.helper}>
                      You’re currently signed in. Continuing will sign you out on this device before sending the reset code.
                    </Text>
                  ) : null}
                </>
              ) : step === "code" ? (
                <>
                  <Text style={styles.label}>6-digit reset code</Text>
                  <View style={styles.inputShell}>
                    <Ionicons name="keypad-outline" size={18} color={palette.muted} />
                    <TextInput value={code} onChangeText={setCode} placeholder="Enter your code" placeholderTextColor={palette.muted} keyboardType="number-pad" autoComplete="one-time-code" autoFocus editable={!isSubmitting} style={styles.input} />
                  </View>
                  <Pressable accessibilityRole="button" disabled={isSubmitting} onPress={() => void resendCode()} style={styles.textAction}>
                    <Text style={styles.textActionLabel}>Resend code</Text>
                  </Pressable>
                </>
              ) : (
                <>
                  <Text style={styles.label}>New password</Text>
                  <View style={styles.inputShell}>
                    <Ionicons name="lock-closed-outline" size={18} color={palette.muted} />
                    <TextInput value={password} onChangeText={setPassword} placeholder="At least 8 characters" placeholderTextColor={palette.muted} secureTextEntry={!showPassword} autoComplete="new-password" autoCapitalize="none" editable={!isSubmitting} style={styles.input} />
                    <Pressable accessibilityRole="button" accessibilityLabel={showPassword ? "Hide password" : "Show password"} onPress={() => setShowPassword((visible) => !visible)} hitSlop={10}>
                      <Ionicons name={showPassword ? "eye-off-outline" : "eye-outline"} size={19} color={palette.muted} />
                    </Pressable>
                  </View>
                  <Text style={styles.helper}>Use at least 8 characters.</Text>
                </>
              )}

              {error ? <View style={styles.errorBox}><Ionicons name="alert-circle-outline" size={17} color={palette.danger} /><Text accessibilityRole="alert" style={styles.errorText}>{error}</Text></View> : null}
              {notice ? <View style={styles.noticeBox}><Ionicons name="checkmark-circle-outline" size={17} color={palette.success} /><Text style={styles.noticeText}>{notice}</Text></View> : null}

              <Pressable accessibilityRole="button" disabled={isSubmitting || (step === "email" ? !email.trim() : step === "code" ? !code.trim() : password.length < 8)} onPress={() => void submit()} style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed, (isSubmitting || (step === "email" ? !email.trim() : step === "code" ? !code.trim() : password.length < 8)) && styles.disabled]}>
                {isSubmitting ? <ActivityIndicator color={palette.navy} /> : <><Text style={styles.primaryText}>{step === "email" ? (isSignedIn ? "Sign out & send reset code" : "Send reset code") : step === "code" ? "Verify code" : "Update password"}</Text><Ionicons name="arrow-forward" size={18} color={palette.navy} /></>}
              </Pressable>
              <Pressable accessibilityRole="button" disabled={isSubmitting} onPress={() => router.replace("/sign-in?mode=sign-in")} style={styles.backButton}>
                <Ionicons name="arrow-back" size={15} color={palette.muted} />
                <Text style={styles.backText}>Back to sign in</Text>
              </Pressable>
            </View>
            <Text style={styles.footer}>Secure authentication powered by Clerk</Text>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const palette = { navy: "#071326", surface: "#101f37", surfaceRaised: "#152742", border: "rgba(148,163,184,0.18)", gold: "#f6c453", text: "#f8fafc", muted: "#91a2b9", danger: "#fb7185", success: "#6ee7b7" };
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.navy },
  background: { ...StyleSheet.absoluteFillObject, overflow: "hidden" },
  glowTop: { position: "absolute", top: -170, right: -90, width: 330, height: 330, borderRadius: 165, backgroundColor: "rgba(246,196,83,0.09)" },
  glowBottom: { position: "absolute", bottom: -210, left: -120, width: 360, height: 360, borderRadius: 180, backgroundColor: "rgba(59,130,246,0.08)" },
  safeArea: { flex: 1 },
  flex: { flex: 1 },
  content: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 22, paddingVertical: 28 },
  brand: { alignItems: "center", marginBottom: 26, gap: 5 },
  brandMark: { width: 46, height: 46, borderRadius: 14, backgroundColor: palette.gold, alignItems: "center", justifyContent: "center", marginBottom: 5 },
  brandMarkText: { color: palette.navy, fontSize: 29, fontWeight: "900" },
  brandName: { color: palette.text, fontSize: 17, fontWeight: "900", letterSpacing: 3 },
  brandCaption: { color: palette.muted, fontSize: 9, fontWeight: "800", letterSpacing: 2 },
  card: { backgroundColor: palette.surface, borderRadius: 22, borderWidth: 1, borderColor: palette.border, padding: 22, overflow: "hidden" },
  cardAccent: { position: "absolute", top: 0, left: 0, right: 0, height: 3, backgroundColor: palette.gold },
  stepRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 25 },
  stepItem: { alignItems: "center", gap: 7 },
  stepDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#334155" },
  stepDotActive: { backgroundColor: palette.gold },
  stepLabel: { color: palette.muted, fontSize: 8, fontWeight: "800", letterSpacing: 1 },
  eyebrow: { color: palette.gold, fontSize: 9, fontWeight: "900", letterSpacing: 1.8 },
  title: { color: palette.text, fontSize: 25, fontWeight: "900", letterSpacing: -0.6, marginTop: 8 },
  subtitle: { color: palette.muted, fontSize: 13, lineHeight: 20, marginTop: 8, marginBottom: 22 },
  label: { color: "#dbe4f0", fontSize: 12, fontWeight: "800", marginBottom: 8 },
  inputShell: { minHeight: 52, borderRadius: 12, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.navy, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14 },
  input: { flex: 1, color: palette.text, fontSize: 14, paddingVertical: 13 },
  textAction: { alignSelf: "flex-end", paddingVertical: 12 },
  textActionLabel: { color: palette.gold, fontSize: 12, fontWeight: "800" },
  helper: { color: palette.muted, fontSize: 11, marginTop: 7 },
  errorBox: { flexDirection: "row", alignItems: "flex-start", gap: 8, backgroundColor: "rgba(251,113,133,0.1)", borderRadius: 10, padding: 11, marginTop: 16 },
  errorText: { flex: 1, color: palette.danger, fontSize: 12, lineHeight: 17 },
  noticeBox: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "rgba(110,231,183,0.09)", borderRadius: 10, padding: 11, marginTop: 16 },
  noticeText: { flex: 1, color: palette.success, fontSize: 12 },
  primaryButton: { minHeight: 52, borderRadius: 12, backgroundColor: palette.gold, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, marginTop: 22 },
  primaryText: { color: palette.navy, fontSize: 14, fontWeight: "900" },
  pressed: { opacity: 0.82 },
  disabled: { opacity: 0.45 },
  backButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 16 },
  backText: { color: palette.muted, fontSize: 12, fontWeight: "700" },
  footer: { color: palette.muted, fontSize: 10, textAlign: "center", marginTop: 22 },
});
