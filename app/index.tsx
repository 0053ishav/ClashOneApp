import { useAuth, useSignUp } from "@clerk/expo";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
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

type SignUpStep = "credentials" | "verification";

function getErrorMessage(error: unknown): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }

  return "Something went wrong. Please try again.";
}

export default function IndexScreen() {
  const router = useRouter();
  const { isLoaded, isSignedIn } = useAuth();
  const { signUp } = useSignUp();

  const [step, setStep] = useState<SignUpStep>("credentials");
  const [emailAddress, setEmailAddress] = useState("");
  const [password, setPassword] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isLoaded && isSignedIn) {
      router.replace("/(tabs)");
    }
  }, [isLoaded, isSignedIn, router]);

  const handleCreateAccount = async () => {
    if (!signUp || isSubmitting) return;

    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      const { error } = await signUp.password({
        emailAddress: emailAddress.trim(),
        password,
      });

      if (error) {
        setErrorMessage(error.message);
        return;
      }

      const { error: verificationError } =
        await signUp.verifications.sendEmailCode();

      if (verificationError) {
        setErrorMessage(verificationError.message);
        return;
      }

      setStep("verification");
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyEmail = async () => {
    if (!signUp || isSubmitting) return;

    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      const { error } = await signUp.verifications.verifyEmailCode({
        code: verificationCode.trim(),
      });

      if (error) {
        setErrorMessage(error.message);
        return;
      }

      await signUp.finalize();
      router.replace("/(tabs)");
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isLoaded || isSignedIn) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <ActivityIndicator color={colors.gold} size="large" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.brandMark}>
            <Text style={styles.brandMarkText}>C</Text>
          </View>

          <Text style={styles.eyebrow}>STRNGE LABS</Text>
          <Text style={styles.title}>
            {step === "credentials" ? "Create your account" : "Verify your email"}
          </Text>
          <Text style={styles.subtitle}>
            {step === "credentials"
              ? "Save your Clash One progress and access your village from your account."
              : `We sent a verification code to ${emailAddress.trim()}.`}
          </Text>

          {step === "credentials" ? (
            <>
              <Text style={styles.label}>Email address</Text>
              <TextInput
                autoCapitalize="none"
                autoComplete="email"
                autoCorrect={false}
                keyboardType="email-address"
                onChangeText={setEmailAddress}
                placeholder="you@example.com"
                placeholderTextColor={colors.muted}
                style={styles.input}
                value={emailAddress}
              />

              <Text style={styles.label}>Password</Text>
              <TextInput
                autoCapitalize="none"
                autoComplete="new-password"
                onChangeText={setPassword}
                placeholder="Create a password"
                placeholderTextColor={colors.muted}
                secureTextEntry
                style={styles.input}
                value={password}
              />
            </>
          ) : (
            <>
              <Text style={styles.label}>Verification code</Text>
              <TextInput
                autoComplete="one-time-code"
                keyboardType="number-pad"
                onChangeText={setVerificationCode}
                placeholder="Enter the code from your email"
                placeholderTextColor={colors.muted}
                style={styles.input}
                value={verificationCode}
              />
            </>
          )}

          {errorMessage ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {errorMessage}
            </Text>
          ) : null}

          <Pressable
            accessibilityRole="button"
            disabled={
              isSubmitting ||
              (step === "credentials"
                ? !emailAddress.trim() || !password
                : !verificationCode.trim())
            }
            onPress={
              step === "credentials" ? handleCreateAccount : handleVerifyEmail
            }
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.primaryButtonPressed,
              (isSubmitting ||
                (step === "credentials"
                  ? !emailAddress.trim() || !password
                  : !verificationCode.trim())) &&
                styles.primaryButtonDisabled,
            ]}
          >
            {isSubmitting ? (
              <ActivityIndicator color={colors.navy} />
            ) : (
              <Text style={styles.primaryButtonText}>
                {step === "credentials" ? "Create account" : "Verify email"}
              </Text>
            )}
          </Pressable>

          {step === "verification" ? (
            <Pressable
              accessibilityRole="button"
              disabled={isSubmitting}
              onPress={() => {
                setErrorMessage(null);
                setStep("credentials");
              }}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>Back to account details</Text>
            </Pressable>
          ) : null}

          <Text style={styles.footer}>
            By continuing, you agree to use Clash One responsibly and keep your
            account credentials secure.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const colors = {
  navy: "#0e1c3e",
  surface: "#17294d",
  border: "#2b4168",
  gold: "#fbbf24",
  text: "#f8fafc",
  muted: "#94a3b8",
  danger: "#f87171",
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: colors.navy },
  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.navy,
  },
  content: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 28,
    paddingVertical: 40,
  },
  brandMark: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    backgroundColor: colors.gold,
    marginBottom: 22,
  },
  brandMarkText: {
    color: colors.navy,
    fontSize: 30,
    fontWeight: "900",
  },
  eyebrow: {
    color: colors.gold,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 2,
    textAlign: "center",
  },
  title: {
    color: colors.text,
    fontSize: 28,
    fontWeight: "900",
    textAlign: "center",
    marginTop: 12,
  },
  subtitle: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
    marginTop: 10,
    marginBottom: 30,
  },
  label: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 8,
    marginTop: 16,
  },
  input: {
    minHeight: 52,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
    paddingHorizontal: 15,
    fontSize: 15,
  },
  error: {
    color: colors.danger,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 14,
  },
  primaryButton: {
    minHeight: 54,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
    backgroundColor: colors.gold,
    marginTop: 26,
  },
  primaryButtonPressed: { opacity: 0.85 },
  primaryButtonDisabled: { opacity: 0.45 },
  primaryButtonText: {
    color: colors.navy,
    fontSize: 15,
    fontWeight: "900",
  },
  secondaryButton: {
    alignItems: "center",
    paddingVertical: 18,
  },
  secondaryButtonText: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: "600",
  },
  footer: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 17,
    textAlign: "center",
    marginTop: 28,
  },
});
