import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import type { ComponentProps, ReactNode } from "react";
import { useMemo, useState } from "react";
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
import { useHomeColors } from "@/theme/useHomeColors";
import type { HomeColors } from "@/theme/home";

type IconName = ComponentProps<typeof Ionicons>["name"];

export function AuthScreenShell({
  title,
  eyebrow = "ACCOUNT",
  icon = "person-circle-outline",
  introTitle,
  description,
  children,
  onBack,
}: {
  title: string;
  eyebrow?: string;
  icon?: IconName;
  introTitle: string;
  description: string;
  children: ReactNode;
  onBack: () => void;
}) {
  const colors = useHomeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.topBar}>
            <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={onBack} style={styles.backButton}>
              <Ionicons name="chevron-back" size={21} color={colors.textPrimary} />
            </Pressable>
            <View style={styles.topBarCopy}>
              <Text style={styles.eyebrow}>{eyebrow}</Text>
              <Text style={styles.topBarTitle}>{title}</Text>
            </View>
            <View style={styles.headerIcon}><Ionicons name={icon} size={23} color={colors.gold} /></View>
          </View>
          <View style={styles.intro}>
            <Text style={styles.introTitle}>{introTitle}</Text>
            <Text style={styles.description}>{description}</Text>
          </View>
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function AuthTextField({
  label,
  value,
  onChangeText,
  placeholder,
  error,
  secureTextEntry,
  keyboardType,
  autoComplete,
  textContentType,
  returnKeyType,
  onSubmitEditing,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  error?: string;
  secureTextEntry?: boolean;
  keyboardType?: "default" | "email-address";
  autoComplete?: "email" | "current-password" | "new-password";
  textContentType?: "emailAddress" | "password" | "newPassword";
  returnKeyType?: "next" | "done";
  onSubmitEditing?: () => void;
}) {
  const colors = useHomeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [visible, setVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  const secure = Boolean(secureTextEntry) && !visible;
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={[styles.inputShell, focused && styles.inputFocused, error ? styles.inputError : null]}>
        <TextInput
          accessibilityLabel={label}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete={autoComplete}
          textContentType={textContentType}
          keyboardType={keyboardType}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          secureTextEntry={secure}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          editable
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          style={styles.input}
        />
        {secureTextEntry ? (
          <Pressable accessibilityRole="button" accessibilityLabel={visible ? "Hide password" : "Show password"} onPress={() => setVisible((v) => !v)} style={styles.eyeButton}>
            <Ionicons name={visible ? "eye-off-outline" : "eye-outline"} size={20} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>
      {error ? <View style={styles.fieldError}><Ionicons name="alert-circle" size={15} color={colors.danger} /><Text accessibilityRole="alert" style={styles.errorText}>{error}</Text></View> : null}
    </View>
  );
}

export function PrimaryButton({ label, onPress, loading = false, disabled = false }: { label: string; onPress: () => void; loading?: boolean; disabled?: boolean }) {
  const colors = useHomeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: disabled || loading, busy: loading }} disabled={disabled || loading} onPress={onPress} style={({ pressed }) => [styles.primaryButton, (disabled || loading) && styles.disabled, pressed && styles.pressed]}>
      {loading ? <ActivityIndicator color={colors.textDark} /> : <Text style={styles.primaryText}>{label}</Text>}
    </Pressable>
  );
}

export function SecondaryButton({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  const colors = useHomeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.secondaryButton, disabled && styles.disabled, pressed && styles.pressed]}><Text style={styles.secondaryText}>{label}</Text></Pressable>;
}

export function SocialButton({ onPress, disabled = false }: { onPress: () => void; disabled?: boolean }) {
  const colors = useHomeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return <Pressable accessibilityRole="button" accessibilityLabel="Continue with Google" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.socialButton, pressed && styles.pressed]}><MaterialCommunityIcons name="google" size={21} color={colors.textPrimary}/><Text style={styles.socialText}>Continue with Google</Text></Pressable>;
}

export function StatusBanner({ message, tone = "danger" }: { message: string; tone?: "danger" | "success" | "info" }) {
  const colors = useHomeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const tint = tone === "danger" ? colors.danger : tone === "success" ? colors.success : colors.gold;
  return <View style={[styles.banner, { backgroundColor: tint + "14" }]}><Ionicons name={tone === "danger" ? "alert-circle" : tone === "success" ? "checkmark-circle" : "information-circle"} size={18} color={tint} /><Text style={[styles.bannerText, { color: tint }]}>{message}</Text></View>;
}

const createStyles = (colors: HomeColors) => StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 36, gap: 20 },
  topBar: { flexDirection: "row", alignItems: "center", gap: 12 },
  backButton: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border },
  topBarCopy: { flex: 1, gap: 2 },
  eyebrow: { color: colors.gold, fontSize: 10, fontWeight: "800", letterSpacing: 1.5 },
  topBarTitle: { color: colors.textPrimary, fontSize: 18, fontWeight: "800" },
  headerIcon: { width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.gold + "1A" },
  intro: { gap: 8 },
  introTitle: { color: colors.textBright, fontSize: 30, lineHeight: 36, fontWeight: "900", letterSpacing: -0.8 },
  description: { color: colors.textSecondary, fontSize: 15, lineHeight: 22 },
  field: { gap: 7 },
  fieldLabel: { color: colors.textPrimary, fontSize: 13, fontWeight: "700" },
  inputShell: { minHeight: 52, flexDirection: "row", alignItems: "center", paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.borderMuted, backgroundColor: colors.surface },
  inputFocused: { borderColor: colors.gold },
  inputError: { borderColor: colors.danger },
  input: { flex: 1, minWidth: 0, minHeight: 50, color: colors.textPrimary, fontSize: 15 },
  eyeButton: { minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
  fieldError: { flexDirection: "row", alignItems: "center", gap: 6 },
  errorText: { flex: 1, color: colors.danger, fontSize: 12 },
  primaryButton: { minHeight: 56, borderRadius: 16, backgroundColor: colors.gold, alignItems: "center", justifyContent: "center", paddingHorizontal: 18, shadowColor: colors.gold, shadowOpacity: 0.25, shadowRadius: 14, shadowOffset: { width: 0, height: 5 }, elevation: 4 },
  primaryText: { color: colors.textDark, fontSize: 15, fontWeight: "800" },
  secondaryButton: { minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: colors.gold + "66", backgroundColor: colors.gold + "14", alignItems: "center", justifyContent: "center" },
  secondaryText: { color: colors.gold, fontSize: 14, fontWeight: "800" },
  socialButton: { minHeight: 56, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12 },
  socialText: { color: colors.textPrimary, fontSize: 15, fontWeight: "700" },
  banner: { flexDirection: "row", alignItems: "center", gap: 9, padding: 12, borderRadius: 12 },
  bannerText: { flex: 1, fontSize: 13, lineHeight: 18, fontWeight: "600" },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.88, transform: [{ scale: 0.985 }] },
});
