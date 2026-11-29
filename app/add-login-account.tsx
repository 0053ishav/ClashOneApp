import { useSignIn } from "@clerk/expo";
import { useRouter } from "expo-router";
import { useState } from "react";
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

/**
 * Adds a second Clerk login to this device without signing out the current user.
 * Clerk multi-session handling must be enabled for the instance.
 */
export default function AddLoginAccountScreen() {
  const { signIn } = useSignIn();
  const router = useRouter();
  const [emailAddress, setEmailAddress] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleAddAccount = async () => {
    if (!signIn || isSubmitting) return;
    setErrorMessage(null);
    setIsSubmitting(true);
    try {
      const { error } = await signIn.password({
        emailAddress: emailAddress.trim(),
        password,
      });
      if (error) {
        setErrorMessage(error.message);
        return;
      }
      if (signIn.status !== "complete") {
        setErrorMessage(
          signIn.status === "needs_second_factor"
            ? "This account requires an additional verification step that is not supported in this flow yet."
            : "Clerk requires an authentication step that this flow does not support yet.",
        );
        return;
      }

      await signIn.finalize({
        navigate: async ({ session }) => {
          if (session?.currentTask) return;
          router.replace("/(tabs)/settings");
        },
      });
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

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
          <Pressable
            accessibilityRole="button"
            onPress={() => router.back()}
            style={styles.backButton}
          >
            <Text style={styles.backText}>‹  Back to Settings</Text>
          </Pressable>

          <View style={styles.brandMark}>
            <Text style={styles.brandMarkText}>C</Text>
          </View>
          <Text style={styles.eyebrow}>CLASH ONE</Text>
          <Text style={styles.title}>Add another account</Text>
          <Text style={styles.subtitle}>
            Sign in with a different Clash One login. Your current account will stay saved on this device.
          </Text>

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
            autoComplete="current-password"
            onChangeText={setPassword}
            placeholder="Enter your password"
            placeholderTextColor={colors.muted}
            secureTextEntry
            style={styles.input}
            value={password}
          />

          {errorMessage ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {errorMessage}
            </Text>
          ) : null}

          <Pressable
            accessibilityRole="button"
            disabled={isSubmitting || !emailAddress.trim() || !password}
            onPress={() => void handleAddAccount()}
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.primaryButtonPressed,
              (isSubmitting || !emailAddress.trim() || !password) &&
                styles.primaryButtonDisabled,
            ]}
          >
            {isSubmitting ? (
              <ActivityIndicator color={colors.navy} />
            ) : (
              <Text style={styles.primaryButtonText}>Add and switch account</Text>
            )}
          </Pressable>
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
  content: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 28,
    paddingVertical: 40,
  },
  backButton: { alignSelf: "flex-start", paddingVertical: 12, marginBottom: 24 },
  backText: { color: colors.muted, fontSize: 13, fontWeight: "700" },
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
  brandMarkText: { color: colors.navy, fontSize: 30, fontWeight: "900" },
  eyebrow: {
    color: colors.gold,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 2,
    textAlign: "center",
  },
  title: {
    color: colors.text,
    fontSize: 27,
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
    marginBottom: 24,
  },
  label: { color: colors.text, fontSize: 13, fontWeight: "700", marginBottom: 8, marginTop: 16 },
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
  error: { color: colors.danger, fontSize: 13, lineHeight: 19, marginTop: 14 },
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
  primaryButtonText: { color: colors.navy, fontSize: 15, fontWeight: "900" },
});
