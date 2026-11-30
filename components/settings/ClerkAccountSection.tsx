import { useClerk, useSession, useSessionList, useUser } from "@clerk/expo";
import { useHomeColors } from "@/theme/useHomeColors";
import type { HomeColors } from "@/theme/home";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";

interface ClerkAccountSectionProps {
  onSignOut: () => void;
  onDeleteAccount: (deleteClerkUser: () => Promise<void>) => Promise<void>;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (error && typeof error === "object" && "errors" in error && Array.isArray(error.errors)) {
    const first = error.errors[0];
    if (first && typeof first === "object" && "longMessage" in first && typeof first.longMessage === "string") {
      return first.longMessage;
    }
  }
  return "Please try again.";
}

export function ClerkAccountSection({ onSignOut, onDeleteAccount }: ClerkAccountSectionProps) {
  const colors = useHomeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const router = useRouter();
  const { signOut } = useClerk();
  const { isLoaded: isSessionsLoaded, sessions, setActive } = useSessionList();
  const { session: activeSession } = useSession();
  const { isLoaded: isUserLoaded, isSignedIn, user } = useUser();
  const [busySessionId, setBusySessionId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [firstName, setFirstName] = useState(user?.firstName ?? "");
  const [lastName, setLastName] = useState(user?.lastName ?? "");
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  const activateSession = async (sessionId: string): Promise<void> => {
    if (!setActive) throw new Error("CLERK_SESSION_ACTION_UNAVAILABLE");
    await setActive({ session: sessionId });
  };

  const switchToSession = async (sessionId: string) => {
    if (sessionId === activeSession?.id || busySessionId) return;
    setBusySessionId(sessionId);
    try {
      await activateSession(sessionId);
    } catch (error) {
      Alert.alert("Couldn't switch account", getErrorMessage(error));
    } finally {
      setBusySessionId(null);
    }
  };

  const signOutSession = (sessionId: string, accountLabel: string) => {
    const isActive = sessionId === activeSession?.id;
    const remainingSession = sessions?.find((item) => item.id !== sessionId);
    Alert.alert(
      "Sign out this account?",
      `Sign out ${accountLabel} on this device? Other login accounts will remain available.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Sign out",
          style: "destructive",
          onPress: async () => {
            if (!signOut) return;
            setBusySessionId(sessionId);
            try {
              if (isActive && remainingSession) await activateSession(remainingSession.id);
              await signOut({ sessionId });
              if (isActive && !remainingSession) router.replace("/sign-in");
            } catch (error) {
              Alert.alert("Couldn't sign out", getErrorMessage(error));
            } finally {
              setBusySessionId(null);
            }
          },
        },
      ],
    );
  };

  const saveProfile = async () => {
    if (!user || isSavingProfile) return;
    setIsSavingProfile(true);
    try {
      await user.update({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
      });
      setIsEditingProfile(false);
    } catch (error) {
      Alert.alert("Couldn't update profile", getErrorMessage(error));
    } finally {
      setIsSavingProfile(false);
    }
  };

  const openProfileEditor = () => {
    setFirstName(user?.firstName ?? "");
    setLastName(user?.lastName ?? "");
    setIsEditingProfile(true);
  };

  const deleteAccount = () => {
    if (!user || !user.deleteSelfEnabled || isDeleting) return;
    Alert.alert(
      "Delete your Clash One account?",
      "This permanently deletes this login's Clerk identity, locally stored village progression, and cloud-synced progression. Other login accounts are not intentionally targeted. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete account",
          style: "destructive",
          onPress: async () => {
            setIsDeleting(true);
            try {
              await onDeleteAccount(() => user.delete());
            } catch (error) {
              setIsDeleting(false);
              Alert.alert("Couldn't delete account", getErrorMessage(error));
            }
          },
        },
      ],
    );
  };

  if (!isSessionsLoaded || !isUserLoaded || !isSignedIn || !user) {
    return (
      <View style={styles.card}>
        <View style={styles.loadingRow}>
          <ActivityIndicator color={colors.gold} />
          <Text style={styles.muted}>Loading login accounts…</Text>
        </View>
      </View>
    );
  }

  const visibleSessions = sessions ?? [];

  return (
    <>
      <View style={styles.card}>
        <View style={styles.sectionHeader}>
          <View style={styles.headingGroup}>
            <Text style={styles.heading}>Login accounts</Text>
            <Text style={styles.description}>Each login has its own villages and progress.</Text>
          </View>
          <View style={styles.countBadge}>
            <Text style={styles.countText}>{visibleSessions.length}</Text>
          </View>
        </View>

        <View style={styles.providerSummary}>
          <View style={styles.providerSummaryHeading}>
            <Ionicons name="shield-checkmark-outline" size={16} color={colors.gold} />
            <Text style={styles.providerSummaryTitle}>Sign-in methods</Text>
          </View>
          <View style={styles.providerChips}>
            {user.passwordEnabled && (
              <View style={styles.providerChip}>
                <Ionicons name="mail-outline" size={14} color={colors.textSecondary} />
                <Text style={styles.providerChipText}>Email & password</Text>
              </View>
            )}
            {user.externalAccounts
              .filter((account) => account.verification?.status === "verified")
              .map((account) => {
                const provider = account.provider.replace(/^oauth_/, "");
                const providerName = provider
                  .split("_")
                  .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
                  .join(" ");
                return (
                  <View key={account.id} style={styles.providerChip}>
                    <Ionicons name="link-outline" size={14} color={colors.textSecondary} />
                    <Text style={styles.providerChipText}>{providerName}</Text>
                  </View>
                );
              })}
            {!user.passwordEnabled && user.externalAccounts.length === 0 && (
              <Text style={styles.providerEmpty}>No sign-in provider details available.</Text>
            )}
          </View>
        </View>

        <View style={styles.sessionList}>
          {visibleSessions.map((session) => {
            const accountUser = session.user;
            const email = accountUser?.primaryEmailAddress?.emailAddress
              ?? accountUser?.emailAddresses?.[0]?.emailAddress
              ?? accountUser?.username
              ?? "Email unavailable";
            const name = accountUser?.firstName
              ?? accountUser?.fullName
              ?? accountUser?.username
              ?? "Clash One player";
            const isActive = session.id === activeSession?.id;
            const isBusy = busySessionId === session.id;

            return (
              <View key={session.id} style={styles.sessionRow}>
                {accountUser?.imageUrl ? (
                  <Image source={{ uri: accountUser.imageUrl }} style={styles.avatar} />
                ) : (
                  <View style={styles.avatarFallback}>
                    <Ionicons name="person" size={19} color={isActive ? colors.gold : colors.textSecondary} />
                  </View>
                )}
                <View style={styles.sessionIdentity}>
                  <View style={styles.nameLine}>
                    <Text style={styles.accountName} numberOfLines={1}>{name}</Text>
                    {isActive && <View style={styles.activeBadge}><Text style={styles.activeBadgeText}>Active</Text></View>}
                  </View>
                  <Text style={styles.email} numberOfLines={1}>{email}</Text>
                </View>
                {isBusy ? <ActivityIndicator color={colors.gold} /> : (
                  <View style={styles.sessionActions}>
                    {!isActive && (
                      <Pressable accessibilityRole="button" accessibilityLabel={`Switch to ${email}`} onPress={() => void switchToSession(session.id)} style={styles.switchButton}>
                        <Text style={styles.switchText}>Switch</Text>
                      </Pressable>
                    )}
                    <Pressable accessibilityRole="button" accessibilityLabel={`Sign out ${email}`} hitSlop={8} onPress={() => signOutSession(session.id, email)} style={styles.signOutButton}>
                      <Ionicons name="log-out-outline" size={17} color={colors.textMuted} />
                    </Pressable>
                  </View>
                )}
              </View>
            );
          })}
        </View>

        <Pressable accessibilityRole="button" onPress={() => router.push("/sign-in?mode=sign-in")} style={styles.addAccountButton}>
          <Ionicons name="add-circle-outline" size={19} color={colors.gold} />
          <Text style={styles.addAccountText}>Add another login</Text>
        </Pressable>

        <Pressable accessibilityRole="button" onPress={openProfileEditor} style={styles.editProfileButton}>
          <Ionicons name="create-outline" size={17} color={colors.textSecondary} />
          <Text style={styles.editProfileText}>Edit profile</Text>
        </Pressable>

        <View style={styles.footerActions}>
          <Pressable accessibilityRole="button" onPress={onSignOut} style={styles.secondaryAction}>
            <Ionicons name="log-out-outline" size={15} color={colors.textSecondary} />
            <Text style={styles.secondaryActionText}>Sign out all accounts</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: !user.deleteSelfEnabled || isDeleting }} disabled={!user.deleteSelfEnabled || isDeleting} onPress={deleteAccount} style={styles.deleteAction}>
            {isDeleting ? <ActivityIndicator size="small" color={colors.danger} /> : <Ionicons name="trash-outline" size={15} color={colors.danger} />}
            <Text style={styles.deleteText}>Delete this account</Text>
          </Pressable>
        </View>
        {!user.deleteSelfEnabled && <Text style={styles.helperText}>Account deletion is disabled in the Clerk instance settings.</Text>}
      </View>

      <Modal visible={isEditingProfile} transparent animationType="fade" onRequestClose={() => setIsEditingProfile(false)}>
        <View style={styles.modalOverlay}>
          <Pressable style={styles.modalBackdrop} onPress={() => setIsEditingProfile(false)} />
          <View style={styles.profileModal}>
            <Text style={styles.modalTitle}>Edit profile</Text>
            <Text style={styles.modalDescription}>Update the name shown on your login account.</Text>
            <Text style={styles.inputLabel}>First name</Text>
            <TextInput value={firstName} onChangeText={setFirstName} placeholder="First name" placeholderTextColor={colors.textMuted} autoCapitalize="words" style={styles.input} />
            <Text style={styles.inputLabel}>Last name</Text>
            <TextInput value={lastName} onChangeText={setLastName} placeholder="Last name" placeholderTextColor={colors.textMuted} autoCapitalize="words" style={styles.input} />
            <View style={styles.modalActions}>
              <Pressable onPress={() => setIsEditingProfile(false)} style={styles.cancelButton}><Text style={styles.cancelText}>Cancel</Text></Pressable>
              <Pressable disabled={isSavingProfile || !firstName.trim()} onPress={() => void saveProfile()} style={[styles.saveButton, (isSavingProfile || !firstName.trim()) && styles.disabledButton]}>
                {isSavingProfile ? <ActivityIndicator color={colors.background} /> : <Text style={styles.saveText}>Save changes</Text>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const createStyles = (colors: HomeColors) => StyleSheet.create({
  card: { marginHorizontal: 16, marginTop: 12, padding: 16, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  sectionHeader: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  headingGroup: { flex: 1, gap: 4 },
  heading: { color: colors.textPrimary, fontSize: 16, fontWeight: "800" },
  description: { color: colors.textSecondary, fontSize: 12, lineHeight: 17 },
  countBadge: { minWidth: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 7 },
  countText: { color: colors.textSecondary, fontSize: 12, fontWeight: "800" },
  providerSummary: { marginTop: 15, padding: 12, borderRadius: 12, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
  providerSummaryHeading: { flexDirection: "row", alignItems: "center", gap: 7 },
  providerSummaryTitle: { color: colors.textPrimary, fontSize: 12, fontWeight: "800" },
  providerChips: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 10 },
  providerChip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 9, paddingVertical: 7, borderRadius: 9, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  providerChipText: { color: colors.textSecondary, fontSize: 11, fontWeight: "700" },
  providerEmpty: { color: colors.textMuted, fontSize: 11 },
  sessionList: { marginTop: 14 },
  sessionRow: { flexDirection: "row", alignItems: "center", gap: 11, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.border },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.background },
  avatarFallback: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
  sessionIdentity: { flex: 1, gap: 4 },
  nameLine: { flexDirection: "row", alignItems: "center", gap: 7 },
  accountName: { color: colors.textPrimary, fontSize: 14, fontWeight: "700", flexShrink: 1 },
  email: { color: colors.textMuted, fontSize: 12 },
  activeBadge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, backgroundColor: colors.gold + "22" },
  activeBadgeText: { color: colors.gold, fontSize: 9, fontWeight: "800" },
  sessionActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  switchButton: { paddingVertical: 7, paddingHorizontal: 10, borderRadius: 9, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.borderStrong },
  switchText: { color: colors.textPrimary, fontSize: 11, fontWeight: "700" },
  signOutButton: { padding: 6 },
  addAccountButton: { minHeight: 46, marginTop: 10, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 11, borderWidth: 1, borderColor: colors.gold + "55", backgroundColor: colors.gold + "0D" },
  addAccountText: { color: colors.gold, fontSize: 13, fontWeight: "800" },
  editProfileButton: { minHeight: 42, marginTop: 7, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderRadius: 10, backgroundColor: colors.background },
  editProfileText: { color: colors.textSecondary, fontSize: 12, fontWeight: "700" },
  footerActions: { marginTop: 13, paddingTop: 11, borderTopWidth: 1, borderTopColor: colors.border, flexDirection: "row", justifyContent: "space-between", flexWrap: "wrap", gap: 12 },
  secondaryAction: { flexDirection: "row", alignItems: "center", gap: 6 },
  secondaryActionText: { color: colors.textSecondary, fontSize: 11, fontWeight: "700" },
  deleteAction: { flexDirection: "row", alignItems: "center", gap: 6 },
  deleteText: { color: colors.danger, fontSize: 11, fontWeight: "700" },
  helperText: { color: colors.textMuted, fontSize: 11, lineHeight: 16, marginTop: 6 },
  loadingRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  muted: { color: colors.textSecondary, fontSize: 13 },
  modalOverlay: { flex: 1, justifyContent: "center", padding: 24 },
  modalBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.65)" },
  profileModal: { padding: 20, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  modalTitle: { color: colors.textPrimary, fontSize: 18, fontWeight: "800" },
  modalDescription: { color: colors.textSecondary, fontSize: 12, lineHeight: 17, marginTop: 5, marginBottom: 12 },
  inputLabel: { color: colors.textSecondary, fontSize: 12, fontWeight: "700", marginTop: 12, marginBottom: 6 },
  input: { minHeight: 46, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, color: colors.textPrimary, paddingHorizontal: 12, fontSize: 14 },
  modalActions: { flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 10, marginTop: 20 },
  cancelButton: { paddingVertical: 11, paddingHorizontal: 14 },
  cancelText: { color: colors.textSecondary, fontSize: 13, fontWeight: "700" },
  saveButton: { minWidth: 116, alignItems: "center", paddingVertical: 11, paddingHorizontal: 14, borderRadius: 10, backgroundColor: colors.gold },
  saveText: { color: colors.background, fontSize: 13, fontWeight: "800" },
  disabledButton: { opacity: 0.45 },
});
