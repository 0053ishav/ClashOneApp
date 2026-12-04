import { ConfirmModal } from "@/components/ConfirmModal";
import { getAuthProvider, getAuthProviderLabel } from "@/services/auth/authProviderStorage";
import { useHomeColors } from "@/theme/useHomeColors";
import type { HomeColors } from "@/theme/home";
import { useUser } from "@clerk/expo";
import { Ionicons } from "@expo/vector-icons";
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

interface ClerkAccountSectionProps {
  onSignOut: () => void;
  onDeleteAccount: (deleteClerkUser: () => Promise<void>) => Promise<void>;
}

function getErrorMessage(error: unknown): string {
  if (error && typeof error === "object") {
    if ("code" in error && error.code === "PGRST205") {
      return "Cloud backup storage is not available in this environment yet. The development database is missing the owner backup migration, so account deletion is blocked before any local or Clerk data is removed. Apply the pending development migration, then try again.";
    }

    if ("message" in error && typeof error.message === "string" && error.message.trim()) {
      return error.message;
    }

    if ("errors" in error && Array.isArray(error.errors)) {
      const first = error.errors[0];
      if (first && typeof first === "object" && "longMessage" in first && typeof first.longMessage === "string") {
        return first.longMessage;
      }
    }
  }

  return error instanceof Error && error.message
    ? error.message
    : "Please try again.";
}

export function ClerkAccountSection({ onSignOut, onDeleteAccount }: ClerkAccountSectionProps) {
  const colors = useHomeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { isLoaded, isSignedIn, user } = useUser();
  const [isDeleting, setIsDeleting] = useState(false);
  const [isDeleteConfirmVisible, setIsDeleteConfirmVisible] = useState(false);
  const [deleteErrorMessage, setDeleteErrorMessage] = useState<string | null>(null);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [firstName, setFirstName] = useState(user?.firstName ?? "");
  const [lastName, setLastName] = useState(user?.lastName ?? "");
  const [isSavingProfile, setIsSavingProfile] = useState(false);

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
    setIsDeleteConfirmVisible(true);
  };

  const confirmDeleteAccount = async () => {
    if (!user || !user.deleteSelfEnabled || isDeleting) return;
    setIsDeleting(true);
    try {
      await onDeleteAccount(() => user.delete());
    } catch (error) {
      setIsDeleting(false);
      setDeleteErrorMessage(getErrorMessage(error));
    }
  };

  if (!isLoaded || !isSignedIn || !user) {
    return (
      <View style={styles.card}>
        <View style={styles.loadingRow}>
          <ActivityIndicator color={colors.gold} />
          <Text style={styles.muted}>Loading account…</Text>
        </View>
      </View>
    );
  }

  const email = user.primaryEmailAddress?.emailAddress
    ?? user.emailAddresses?.[0]?.emailAddress
    ?? user.username
    ?? "Email unavailable";
  const name = user.firstName
    ?? user.fullName
    ?? user.username
    ?? "Clash One player";
  const providerLabel = getAuthProviderLabel(getAuthProvider(user.id));

  return (
    <>
      <View style={styles.card}>
        <View style={styles.sectionHeader}>
          <View style={styles.headingGroup}>
            <Text style={styles.heading}>Account</Text>
            <Text style={styles.description}>Your Clash One login and account details.</Text>
          </View>
        </View>

        <View style={styles.accountRow}>
          {user.imageUrl ? (
            <Image source={{ uri: user.imageUrl }} style={styles.avatar} />
          ) : (
            <View style={styles.avatarFallback}>
              <Ionicons name="person" size={19} color={colors.gold} />
            </View>
          )}
          <View style={styles.accountIdentity}>
            <Text style={styles.accountName} numberOfLines={1}>{name}</Text>
            <Text style={styles.email} numberOfLines={1}>{email}</Text>
            <Text style={styles.providerLabel} numberOfLines={1}>Signed in with {providerLabel}</Text>
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Edit account profile"
          onPress={openProfileEditor}
          style={styles.editProfileButton}
        >
          <Ionicons name="create-outline" size={17} color={colors.textSecondary} />
          <Text style={styles.editProfileText}>Edit profile</Text>
        </Pressable>

        <View style={styles.footerActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sign out of Clash One"
            onPress={onSignOut}
            style={styles.secondaryAction}
          >
            <Ionicons name="log-out-outline" size={15} color={colors.textSecondary} />
            <Text style={styles.secondaryActionText}>Sign out</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Delete Clash One account"
            accessibilityState={{ disabled: !user.deleteSelfEnabled || isDeleting }}
            disabled={!user.deleteSelfEnabled || isDeleting}
            onPress={deleteAccount}
            style={styles.deleteAction}
          >
            {isDeleting
              ? <ActivityIndicator size="small" color={colors.danger} />
              : <Ionicons name="trash-outline" size={15} color={colors.danger} />}
            <Text style={styles.deleteText}>Delete account</Text>
          </Pressable>
        </View>
        {!user.deleteSelfEnabled && (
          <Text style={styles.helperText}>Account deletion is disabled in the Clerk instance settings.</Text>
        )}
      </View>

      <Modal
        visible={isEditingProfile}
        transparent
        animationType="fade"
        onRequestClose={() => setIsEditingProfile(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close profile editor"
            style={styles.modalBackdrop}
            onPress={() => setIsEditingProfile(false)}
          />
          <View style={styles.profileModal}>
            <Text style={styles.modalTitle}>Edit profile</Text>
            <Text style={styles.modalDescription}>Update the name shown on your login account.</Text>
            <Text style={styles.inputLabel}>First name</Text>
            <TextInput
              value={firstName}
              onChangeText={setFirstName}
              placeholder="First name"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="words"
              style={styles.input}
            />
            <Text style={styles.inputLabel}>Last name</Text>
            <TextInput
              value={lastName}
              onChangeText={setLastName}
              placeholder="Last name"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="words"
              style={styles.input}
            />
            <View style={styles.modalActions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setIsEditingProfile(false)}
                style={styles.cancelButton}
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: isSavingProfile || !firstName.trim() }}
                disabled={isSavingProfile || !firstName.trim()}
                onPress={() => void saveProfile()}
                style={[styles.saveButton, (isSavingProfile || !firstName.trim()) && styles.disabledButton]}
              >
                {isSavingProfile
                  ? <ActivityIndicator color={colors.background} />
                  : <Text style={styles.saveText}>Save changes</Text>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <ConfirmModal
        visible={isDeleteConfirmVisible}
        title="Delete your Clash One account?"
        message="This permanently deletes this login's Clerk identity, locally stored village progression, and cloud-synced progression. This cannot be undone."
        confirmText="Delete account"
        cancelText="Cancel"
        destructive
        onCancel={() => setIsDeleteConfirmVisible(false)}
        onConfirm={() => {
          setIsDeleteConfirmVisible(false);
          void confirmDeleteAccount();
        }}
      />

      <ConfirmModal
        visible={deleteErrorMessage !== null}
        title="Couldn't delete account"
        message={deleteErrorMessage ?? ""}
        confirmText="Got it"
        cancelText=""
        onCancel={() => setDeleteErrorMessage(null)}
        onConfirm={() => setDeleteErrorMessage(null)}
      />
    </>
  );
}

const createStyles = (colors: HomeColors) => StyleSheet.create({
  card: { marginHorizontal: 16, marginTop: 12, padding: 16, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  sectionHeader: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  headingGroup: { flex: 1, gap: 4 },
  heading: { color: colors.textPrimary, fontSize: 16, fontWeight: "800" },
  description: { color: colors.textSecondary, fontSize: 12, lineHeight: 17 },
  accountRow: { flexDirection: "row", alignItems: "center", gap: 11, paddingVertical: 14, marginTop: 8, borderTopWidth: 1, borderTopColor: colors.border },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.background },
  avatarFallback: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
  accountIdentity: { flex: 1, gap: 4 },
  accountName: { color: colors.textPrimary, fontSize: 14, fontWeight: "700" },
  email: { color: colors.textMuted, fontSize: 12 },
  providerLabel: { color: colors.textSecondary, fontSize: 10, marginTop: 2 },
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
