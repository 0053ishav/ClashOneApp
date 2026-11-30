import { useSession } from "@clerk/expo";
import { useHomeColors } from "@/theme/useHomeColors";
import { getPasswordValidationMessage, validatePassword } from "@/services/auth/passwordPolicy";
import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

export default function ResetPasswordSessionTaskScreen() {
  const colors = useHomeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { isLoaded, session } = useSession();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const user = session?.user;
  const isResetPasswordTask = session?.currentTask?.key === "reset-password";
  const validationMessage = getPasswordValidationMessage(validatePassword(password));
  const canSubmit =
    isLoaded &&
    Boolean(user) &&
    isResetPasswordTask &&
    !isSubmitting &&
    validatePassword(password).valid &&
    password === confirmPassword;

  const handleSubmit = async () => {
    if (!session || !user || !isResetPasswordTask || !canSubmit) return;
    setErrorMessage(null);
    setIsSubmitting(true);
    try {
      await user.updatePassword({
        newPassword: password,
        signOutOfOtherSessions: true,
      });
      setIsCompleted(true);
      // Root auth routing resumes the normal owner-scoped bootstrap when the task clears.
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "We could not update your password. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isLoaded) {
    return (
      <View style={styles.root}>
        <Text style={styles.subtitle}>Checking your secure session…</Text>
      </View>
    );
  }

  if (isCompleted) {
    return (
      <View style={styles.root}>
        <Ionicons name="checkmark-circle-outline" size={42} color={colors.gold} />
        <Text style={styles.title}>Password updated</Text>
        <Text style={styles.subtitle}>Finishing your secure sign-in…</Text>
      </View>
    );
  }

  if (!session || !user || !isResetPasswordTask) {
    return (
      <View style={styles.root}>
        <Ionicons name="shield-checkmark-outline" size={42} color={colors.gold} />
        <Text style={styles.title}>No password reset is pending</Text>
        <Text style={styles.subtitle}>Return to sign-in and try again if you still need help.</Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={styles.card}>
        <Ionicons name="shield-checkmark-outline" size={42} color={colors.gold} />
        <Text style={styles.title}>Replace your compromised password</Text>
        <Text style={styles.subtitle}>
          Your previous password was identified as compromised. Choose a new, unique password to finish signing in.
        </Text>
        <Text style={styles.label}>New password</Text>
        <TextInput
          autoCapitalize="none"
          autoComplete="new-password"
          editable={!isSubmitting}
          onChangeText={setPassword}
          maxLength={72}
          placeholder="15–72 characters"
          placeholderTextColor={colors.textMuted}
          secureTextEntry
          style={styles.input}
          value={password}
        />
        {password.length > 0 && validationMessage ? (
          <Text style={styles.error}>{validationMessage}</Text>
        ) : null}
        <Text style={styles.label}>Confirm new password</Text>
        <TextInput
          autoCapitalize="none"
          autoComplete="new-password"
          editable={!isSubmitting}
          onChangeText={setConfirmPassword}
          maxLength={72}
          placeholder="Enter the new password again"
          placeholderTextColor={colors.textMuted}
          secureTextEntry
          style={styles.input}
          value={confirmPassword}
        />
        {confirmPassword.length > 0 && password !== confirmPassword ? (
          <Text style={styles.error}>The passwords do not match.</Text>
        ) : null}
        {errorMessage ? <Text style={styles.error}>{errorMessage}</Text> : null}
        <Pressable
          accessibilityRole="button"
          disabled={!canSubmit}
          onPress={() => void handleSubmit()}
          style={[styles.button, !canSubmit && styles.buttonDisabled]}
        >
          <Text style={styles.buttonText}>{isSubmitting ? "Updating password…" : "Set new password"}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const createStyles = (colors: ReturnType<typeof useHomeColors>) =>
  StyleSheet.create({
    root: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.background,
      padding: 24,
    },
    card: {
      width: "100%",
      maxWidth: 420,
      gap: 14,
      padding: 22,
      borderRadius: 18,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    title: {
      color: colors.textPrimary,
      fontSize: 22,
      fontWeight: "800",
      textAlign: "center",
    },
    subtitle: {
      color: colors.textSecondary,
      fontSize: 13,
      lineHeight: 20,
      textAlign: "center",
    },
    label: {
      color: colors.textPrimary,
      fontSize: 13,
      fontWeight: "700",
      marginTop: 4,
    },
    input: {
      color: colors.textPrimary,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.borderStrong,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 13,
      fontSize: 15,
    },
    error: {
      color: colors.danger,
      fontSize: 12,
      lineHeight: 17,
    },
    button: {
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.gold,
      borderRadius: 12,
      paddingVertical: 14,
      marginTop: 8,
    },
    buttonDisabled: {
      opacity: 0.45,
    },
    buttonText: {
      color: colors.textDark,
      fontWeight: "800",
      fontSize: 14,
    },
  });
