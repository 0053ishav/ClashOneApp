import { useClerk, useSession, useSessionList, useUser } from "@clerk/expo";
import { useHomeColors } from "@/theme/useHomeColors";
import type { HomeColors } from "@/theme/home";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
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
  return "Please try again.";
}

export function ClerkAccountSection({
  onSignOut,
  onDeleteAccount,
}: ClerkAccountSectionProps) {
  const colors = useHomeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const router = useRouter();
  const { signOut } = useClerk();
  const { isLoaded: isSessionsLoaded, sessions, setActive } = useSessionList();
  const { session: activeSession } = useSession();
  const { isLoaded: isUserLoaded, isSignedIn, user } = useUser();
  const [busySessionId, setBusySessionId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const activateSession = async (sessionId: string): Promise<void> => {
    const activate = setActive;
    if (!activate) throw new Error("CLERK_SESSION_ACTION_UNAVAILABLE");
    await activate({ session: sessionId });
  };

  const switchToSession = async (sessionId: string) => {
    if (sessionId === activeSession?.id || busySessionId) return;
    if (!setActive) {
      Alert.alert("Account switching unavailable", "Clerk is still initializing. Please try again.");
      return;
    }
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
    const signOutCurrent = signOut;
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
            if (!signOutCurrent) {
              Alert.alert("Account action unavailable", "Clerk is still initializing. Please try again.");
              return;
            }
            setBusySessionId(sessionId);
            try {
              // Keep another login active before ending the current session.
              // This avoids briefly exposing the signed-out owner's data context.
              if (isActive && remainingSession) {
                await activateSession(remainingSession.id);
              }
              await signOutCurrent({ sessionId });
              if (isActive && !remainingSession) {
                router.replace("/sign-in");
              }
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
    <View style={styles.card}>
      <View style={styles.sectionHeader}>
        <View style={styles.headingGroup}>
          <Text style={styles.heading}>Login accounts</Text>
          <Text style={styles.description}>
            Switch between separate Clash One accounts. Each keeps its own villages and progress.
          </Text>
        </View>
        <View style={styles.countBadge}>
          <Text style={styles.countText}>{visibleSessions.length}</Text>
        </View>
      </View>

      <View style={styles.sessionList}>
        {visibleSessions.map((session) => {
          const accountUser = session.user;
          const email =
            accountUser?.primaryEmailAddress?.emailAddress ??
            accountUser?.emailAddresses?.[0]?.emailAddress ??
            accountUser?.username ??
            "Clash One account";
          const name =
            accountUser?.fullName ??
            accountUser?.username ??
            email;
          const isActive = session.id === activeSession?.id;
          const isBusy = busySessionId === session.id;

          return (
            <View key={session.id} style={styles.sessionRow}>
              <View style={[styles.avatar, isActive && styles.activeAvatar]}>
                <Ionicons
                  name="person"
                  size={18}
                  color={isActive ? colors.gold : colors.textSecondary}
                />
              </View>
              <View style={styles.sessionIdentity}>
                <View style={styles.nameLine}>
                  <Text style={styles.accountName} numberOfLines={1}>
                    {name}
                  </Text>
                  {isActive && (
                    <View style={styles.activeBadge}>
                      <Text style={styles.activeBadgeText}>Active</Text>
                    </View>
                  )}
                </View>
                <Text style={styles.email} numberOfLines={1}>
                  {email}
                </Text>
              </View>
              {isBusy ? (
                <ActivityIndicator color={colors.gold} />
              ) : (
                <View style={styles.sessionActions}>
                  {!isActive && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Switch to ${email}`}
                      onPress={() => void switchToSession(session.id)}
                      style={styles.switchButton}
                    >
                      <Text style={styles.switchText}>Switch</Text>
                    </Pressable>
                  )}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Sign out ${email}`}
                    hitSlop={8}
                    onPress={() => signOutSession(session.id, email)}
                    style={styles.signOutButton}
                  >
                    <Ionicons
                      name="log-out-outline"
                      size={17}
                      color={colors.textMuted}
                    />
                  </Pressable>
                </View>
              )}
            </View>
          );
        })}
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push("/add-login-account")}
        style={styles.addAccountButton}
      >
        <Ionicons name="add-circle-outline" size={19} color={colors.gold} />
        <Text style={styles.addAccountText}>Add another login account</Text>
      </Pressable>

      <View style={styles.footerActions}>
        <Pressable
          accessibilityRole="button"
          onPress={onSignOut}
          style={styles.secondaryAction}
        >
          <Ionicons name="log-out-outline" size={15} color={colors.textSecondary} />
          <Text style={styles.secondaryActionText}>Sign out all accounts</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !user.deleteSelfEnabled || isDeleting }}
          disabled={!user.deleteSelfEnabled || isDeleting}
          onPress={deleteAccount}
          style={styles.deleteAction}
        >
          {isDeleting ? (
            <ActivityIndicator size="small" color={colors.danger} />
          ) : (
            <Ionicons name="trash-outline" size={15} color={colors.danger} />
          )}
          <Text style={styles.deleteText}>Delete this account</Text>
        </Pressable>
      </View>
      {!user.deleteSelfEnabled && (
        <Text style={styles.helperText}>
          Account deletion is disabled in the Clerk instance settings.
        </Text>
      )}
    </View>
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
    sectionHeader: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
    headingGroup: { flex: 1, gap: 4 },
    heading: { color: colors.textPrimary, fontSize: 16, fontWeight: "800" },
    description: { color: colors.textSecondary, fontSize: 12, lineHeight: 17 },
    countBadge: {
      minWidth: 26,
      height: 26,
      borderRadius: 13,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 7,
    },
    countText: { color: colors.textSecondary, fontSize: 12, fontWeight: "800" },
    sessionList: { marginTop: 14 },
    sessionRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingVertical: 11,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    avatar: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
    },
    activeAvatar: {
      backgroundColor: colors.gold + "18",
      borderColor: colors.gold + "55",
    },
    sessionIdentity: { flex: 1, gap: 3 },
    nameLine: { flexDirection: "row", alignItems: "center", gap: 7 },
    accountName: { color: colors.textPrimary, fontSize: 13, fontWeight: "700", flexShrink: 1 },
    email: { color: colors.textMuted, fontSize: 11 },
    activeBadge: {
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 8,
      backgroundColor: colors.gold + "22",
    },
    activeBadgeText: { color: colors.gold, fontSize: 9, fontWeight: "800" },
    sessionActions: { flexDirection: "row", alignItems: "center", gap: 8 },
    switchButton: {
      paddingVertical: 7,
      paddingHorizontal: 10,
      borderRadius: 9,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.borderStrong,
    },
    switchText: { color: colors.textPrimary, fontSize: 11, fontWeight: "700" },
    signOutButton: { padding: 6 },
    addAccountButton: {
      minHeight: 44,
      marginTop: 8,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      borderRadius: 11,
      borderWidth: 1,
      borderColor: colors.gold + "55",
      backgroundColor: colors.gold + "0D",
    },
    addAccountText: { color: colors.gold, fontSize: 13, fontWeight: "800" },
    footerActions: {
      marginTop: 13,
      paddingTop: 11,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      flexDirection: "row",
      justifyContent: "space-between",
      flexWrap: "wrap",
      gap: 12,
    },
    secondaryAction: { flexDirection: "row", alignItems: "center", gap: 6 },
    secondaryActionText: { color: colors.textSecondary, fontSize: 11, fontWeight: "700" },
    deleteAction: { flexDirection: "row", alignItems: "center", gap: 6 },
    deleteText: { color: colors.danger, fontSize: 11, fontWeight: "700" },
    helperText: { color: colors.textMuted, fontSize: 11, lineHeight: 16, marginTop: 6 },
    loadingRow: { flexDirection: "row", alignItems: "center", gap: 10 },
    muted: { color: colors.textSecondary, fontSize: 13 },
  });
