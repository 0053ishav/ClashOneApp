import { useUser } from "@clerk/expo";
import { useHomeColors } from "@/theme/useHomeColors";
import type { HomeColors } from "@/theme/home";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";

type ProfileDialog = "profile" | "email" | null;

interface ClerkAccountSectionProps {
  onSignOut: () => void;
  onDeleteAccount: (deleteClerkUser: () => Promise<void>) => Promise<void>;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (
    error &&
    typeof error === "object" &&
    "errors" in error &&
    Array.isArray(error.errors)
  ) {
    const first = error.errors[0];
    if (
      first &&
      typeof first === "object" &&
      "longMessage" in first &&
      typeof first.longMessage === "string"
    ) {
      return first.longMessage;
    }
  }
  return "Please try again. Your account has not been changed.";
}

export function ClerkAccountSection({
  onSignOut,
  onDeleteAccount,
}: ClerkAccountSectionProps) {
  const colors = useHomeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { isLoaded, isSignedIn, user } = useUser();

  const [dialog, setDialog] = useState<ProfileDialog>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [pendingEmailId, setPendingEmailId] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const closeDialog = (force = false) => {
    if (isBusy && !force) return;
    setDialog(null);
    setPendingEmailId(null);
    setVerificationCode("");
    setEmail("");
  };

  const openProfileEditor = () => {
    setFirstName(user?.firstName ?? "");
    setLastName(user?.lastName ?? "");
    setDialog("profile");
  };

  const saveProfile = async () => {
    if (!user || isBusy) return;
    setIsBusy(true);
    try {
      await user.update({
        firstName: firstName.trim() || undefined,
        lastName: lastName.trim() || undefined,
      });
      await user.reload();
      closeDialog(true);
    } catch (error) {
      Alert.alert("Couldn't update profile", getErrorMessage(error));
    } finally {
      setIsBusy(false);
    }
  };

  const startEmailChange = async () => {
    if (!user || isBusy) return;
    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      Alert.alert("Enter a valid email", "Check the email address and try again.");
      return;
    }
    if (user.emailAddresses.some((address) => address.emailAddress.toLowerCase() === normalizedEmail)) {
      Alert.alert("Email already added", "This email address is already linked to your account.");
      return;
    }

    setIsBusy(true);
    try {
      const newAddress = await user.createEmailAddress({ email: normalizedEmail });
      await newAddress.prepareVerification({ strategy: "email_code" });
      setPendingEmailId(newAddress.id);
      setVerificationCode("");
    } catch (error) {
      Alert.alert("Couldn't send verification code", getErrorMessage(error));
    } finally {
      setIsBusy(false);
    }
  };

  const verifyAndSetPrimaryEmail = async () => {
    if (!user || !pendingEmailId || isBusy) return;
    const code = verificationCode.trim();
    if (!code) {
      Alert.alert("Enter verification code", "Use the code sent to your new email address.");
      return;
    }

    setIsBusy(true);
    try {
      await user.reload();
      const pendingAddress = user.emailAddresses.find(
        (address) => address.id === pendingEmailId,
      );
      if (!pendingAddress) {
        throw new Error("The pending email address could not be found. Start again.");
      }

      const result = await pendingAddress.attemptVerification({ code });
      if (result.verification.status !== "verified") {
        throw new Error("Email verification is not complete. Check the code and try again.");
      }

      await user.update({ primaryEmailAddressId: pendingAddress.id });
      await user.reload();
      closeDialog(true);
      Alert.alert("Email updated", "Your new email is now the primary email for Clash One.");
    } catch (error) {
      Alert.alert("Couldn't verify email", getErrorMessage(error));
    } finally {
      setIsBusy(false);
    }
  };

  const removeEmail = (emailId: string, emailAddress: string) => {
    if (!user || emailId === user.primaryEmailAddressId) return;
    Alert.alert(
      "Remove email address?",
      `Remove ${emailAddress} from your Clerk account?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: async () => {
            try {
              const address = user.emailAddresses.find((item) => item.id === emailId);
              await address?.destroy();
              await user.reload();
            } catch (error) {
              Alert.alert("Couldn't remove email", getErrorMessage(error));
            }
          },
        },
      ],
    );
  };

  const deleteAccount = () => {
    if (!user || !user.deleteSelfEnabled || isBusy) return;
    Alert.alert(
      "Delete your Clash One account?",
      "This permanently deletes your Clerk identity, your locally stored village progression, and your cloud-synced progression. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete account",
          style: "destructive",
          onPress: async () => {
            setIsBusy(true);
            try {
              await onDeleteAccount(() => user.delete());
            } catch (error) {
              setIsBusy(false);
              Alert.alert("Couldn't delete account", getErrorMessage(error));
            }
          },
        },
      ],
    );
  };

  if (!isLoaded || !isSignedIn || !user) {
    return (
      <View style={styles.card}>
        <View style={styles.loadingRow}>
          <ActivityIndicator color={colors.gold} />
          <Text style={styles.muted}>Loading your Clash One account…</Text>
        </View>
      </View>
    );
  }

  return (
    <>
      <View style={styles.card}>
        <View style={styles.profileHeader}>
          <View style={styles.avatar}>
            <Ionicons name="person" size={24} color={colors.gold} />
          </View>
          <View style={styles.identity}>
            <Text style={styles.name} numberOfLines={1}>
              {user.fullName || user.username || "Clash One account"}
            </Text>
            <Text style={styles.email} numberOfLines={1}>
              {user.primaryEmailAddress?.emailAddress ?? "No primary email"}
            </Text>
            <Text style={styles.accountStatus}>Signed in with Clerk</Text>
          </View>
        </View>

        <View style={styles.actions}>
          <Pressable accessibilityRole="button" onPress={openProfileEditor} style={styles.actionButton}>
            <Ionicons name="person-outline" size={16} color={colors.textPrimary} />
            <Text style={styles.actionText}>Edit profile</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => setDialog("email")} style={styles.actionButton}>
            <Ionicons name="mail-outline" size={16} color={colors.textPrimary} />
            <Text style={styles.actionText}>Manage email</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onSignOut} style={styles.actionButton}>
            <Ionicons name="log-out-outline" size={16} color={colors.textPrimary} />
            <Text style={styles.actionText}>Sign out</Text>
          </Pressable>
        </View>

        <View style={styles.dangerArea}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !user.deleteSelfEnabled || isBusy }}
            disabled={!user.deleteSelfEnabled || isBusy}
            onPress={deleteAccount}
            style={styles.deleteButton}
          >
            <Ionicons name="trash-outline" size={16} color={colors.danger} />
            <Text style={styles.deleteText}>Delete account</Text>
          </Pressable>
          {!user.deleteSelfEnabled && (
            <Text style={styles.helperText}>
              Account deletion is currently disabled in the Clerk instance settings.
            </Text>
          )}
        </View>
      </View>

      <Modal
        visible={dialog !== null}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => closeDialog()}
      >
        <View style={styles.modalOverlay}>
          <Pressable accessibilityLabel="Close account editor" style={styles.backdrop} onPress={() => closeDialog()} />
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {dialog === "profile" ? "Edit profile" : "Manage email"}
            </Text>

            {dialog === "profile" && (
              <>
                <Text style={styles.fieldLabel}>First name</Text>
                <TextInput
                  value={firstName}
                  onChangeText={setFirstName}
                  placeholder="First name"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="words"
                  style={styles.input}
                  editable={!isBusy}
                />
                <Text style={styles.fieldLabel}>Last name</Text>
                <TextInput
                  value={lastName}
                  onChangeText={setLastName}
                  placeholder="Last name"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="words"
                  style={styles.input}
                  editable={!isBusy}
                />
                <Pressable disabled={isBusy} onPress={saveProfile} style={styles.primaryButton}>
                  {isBusy ? <ActivityIndicator color={colors.textDark} /> : <Text style={styles.primaryButtonText}>Save changes</Text>}
                </Pressable>
              </>
            )}

            {dialog === "email" && (
              <>
                <Text style={styles.fieldLabel}>Email addresses</Text>
                {user.emailAddresses.map((address) => (
                  <View key={address.id} style={styles.emailRow}>
                    <View style={styles.emailDetails}>
                      <Text style={styles.emailAddressText}>{address.emailAddress}</Text>
                      <Text style={styles.helperText}>
                        {address.id === user.primaryEmailAddressId
                          ? "Primary email"
                          : address.verification.status === "verified"
                            ? "Verified"
                            : "Not verified"}
                      </Text>
                    </View>
                    {address.id !== user.primaryEmailAddressId && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${address.emailAddress}`}
                        onPress={() => removeEmail(address.id, address.emailAddress)}
                        hitSlop={8}
                      >
                        <Ionicons name="trash-outline" size={18} color={colors.danger} />
                      </Pressable>
                    )}
                  </View>
                ))}

                {!pendingEmailId ? (
                  <>
                    <Text style={styles.fieldLabel}>New email address</Text>
                    <TextInput
                      value={email}
                      onChangeText={setEmail}
                      placeholder="name@example.com"
                      placeholderTextColor={colors.textMuted}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                      style={styles.input}
                      editable={!isBusy}
                    />
                    <Pressable disabled={isBusy} onPress={startEmailChange} style={styles.primaryButton}>
                      {isBusy ? <ActivityIndicator color={colors.textDark} /> : <Text style={styles.primaryButtonText}>Send verification code</Text>}
                    </Pressable>
                  </>
                ) : (
                  <>
                    <Text style={styles.helperText}>
                      Enter the verification code sent to {email.trim().toLowerCase()}.
                    </Text>
                    <TextInput
                      value={verificationCode}
                      onChangeText={setVerificationCode}
                      placeholder="Verification code"
                      placeholderTextColor={colors.textMuted}
                      keyboardType="number-pad"
                      autoCapitalize="none"
                      style={styles.input}
                      editable={!isBusy}
                    />
                    <Pressable disabled={isBusy} onPress={verifyAndSetPrimaryEmail} style={styles.primaryButton}>
                      {isBusy ? <ActivityIndicator color={colors.textDark} /> : <Text style={styles.primaryButtonText}>Verify and change email</Text>}
                    </Pressable>
                  </>
                )}
              </>
            )}

            <Pressable disabled={isBusy} onPress={() => closeDialog()} style={styles.cancelButton}>
              <Text style={styles.cancelText}>Close</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}

const createStyles = (colors: HomeColors) =>
  StyleSheet.create({
    card: {
      marginHorizontal: 16,
      marginTop: 12,
      padding: 16,
      borderRadius: 18,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    profileHeader: { flexDirection: "row", alignItems: "center", gap: 12 },
    avatar: {
      width: 48,
      height: 48,
      borderRadius: 24,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.gold + "20",
      borderWidth: 1,
      borderColor: colors.gold + "55",
    },
    identity: { flex: 1, gap: 3 },
    name: { color: colors.textPrimary, fontSize: 16, fontWeight: "800" },
    email: { color: colors.textSecondary, fontSize: 13 },
    accountStatus: { color: colors.success, fontSize: 11, fontWeight: "700" },
    actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 16 },
    actionButton: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingVertical: 9,
      paddingHorizontal: 10,
      borderRadius: 10,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
    },
    actionText: { color: colors.textPrimary, fontSize: 12, fontWeight: "700" },
    dangerArea: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border },
    deleteButton: { flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start", paddingVertical: 4 },
    deleteText: { color: colors.danger, fontSize: 13, fontWeight: "700" },
    helperText: { color: colors.textMuted, fontSize: 11, lineHeight: 16, marginTop: 4 },
    loadingRow: { flexDirection: "row", alignItems: "center", gap: 10 },
    muted: { color: colors.textSecondary, fontSize: 13 },
    modalOverlay: { flex: 1, justifyContent: "center", padding: 20, backgroundColor: "rgba(0,0,0,0.65)" },
    backdrop: { ...StyleSheet.absoluteFillObject },
    modalCard: { backgroundColor: colors.surface, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 20, gap: 10, maxHeight: "85%" },
    modalTitle: { color: colors.textPrimary, fontSize: 18, fontWeight: "800", marginBottom: 4 },
    fieldLabel: { color: colors.textSecondary, fontSize: 12, fontWeight: "700", marginTop: 4 },
    input: { minHeight: 46, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: 10, paddingHorizontal: 12, color: colors.textPrimary, backgroundColor: colors.background, fontSize: 14 },
    primaryButton: { minHeight: 46, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: colors.gold, marginTop: 8, paddingHorizontal: 12 },
    primaryButtonText: { color: colors.textDark, fontWeight: "800", fontSize: 13 },
    cancelButton: { alignItems: "center", paddingVertical: 10 },
    cancelText: { color: colors.textSecondary, fontWeight: "700" },
    emailRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
    emailDetails: { flex: 1 },
    emailAddressText: { color: colors.textPrimary, fontSize: 13, fontWeight: "600" },
  });
