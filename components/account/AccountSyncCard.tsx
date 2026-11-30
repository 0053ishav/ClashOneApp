import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useHomeColors } from "@/theme/useHomeColors";
import type { HomeColors } from "@/theme/home";
import type { AuthStatus, AuthUser, SyncStatus } from "@/types/accountSync";
import { SyncStatusPill } from "@/components/account/SyncStatusPill";
import { PrimaryButton, SecondaryButton } from "@/components/auth/AuthPrimitives";
import { formatTimeAgo } from "@/utils/formatTimeAgo";

interface AccountSyncCardProps {
  state: AuthStatus;
  user?: AuthUser | null;
  syncStatus?: SyncStatus;
  pendingChanges?: number;
  lastSyncedAt?: number | null;
  onSyncNow?: () => void;
  onRetry?: () => void;
}
export function AccountSyncCard({ state, user, syncStatus = "offline", pendingChanges = 0, lastSyncedAt, onSyncNow, onRetry }: AccountSyncCardProps) {
  const colors = useHomeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const router = useRouter();
  if (state === "hydrating") {
    return <View style={styles.card} accessibilityLabel="Loading account status"><View style={styles.skeletonRow}><View style={styles.skeletonIcon} /><View style={styles.skeletonCopy}><View style={styles.skeletonLine} /><View style={styles.skeletonShort} /></View></View><View style={styles.skeletonButton} /></View>;
  }
  if (state === "signed_out") {
    return <View style={styles.card}>
      <View style={styles.headingRow}><View style={styles.iconChip}><Ionicons name="cloud-outline" size={21} color={colors.gold} /></View><View style={styles.copy}><Text style={styles.title}>Back up & sync your villages</Text><Text style={styles.description}>Sign in to keep upgrades safe and sync across devices.</Text></View></View>
      <PrimaryButton label="Sign in" onPress={() => router.push("/auth/sign-in")} />
      <Pressable accessibilityRole="button" accessibilityLabel="Create account" onPress={() => router.push("/auth/sign-up")} style={styles.textLink}><Text style={styles.linkText}>Create account</Text></Pressable>
      <Text style={styles.footer}>Optional. Clash One works without an account.</Text>
    </View>;
  }
  const isExpired = state === "session_expired" || syncStatus === "session_expired";
  const isSyncing = syncStatus === "syncing";
  const isOffline = syncStatus === "offline" || syncStatus === "pending";
  const isError = syncStatus === "error";
  const name = user?.displayName?.trim() || "Clash One player";
  const initials = name.split(/\s+/).slice(0,2).map((part) => part[0]?.toUpperCase() ?? "").join("");
  return <View style={styles.card}>
    <Pressable accessibilityRole="button" accessibilityLabel="Open account and sync details" onPress={() => router.push("/sync")} style={styles.identityRow}>
      {user?.avatarUrl ? <Image source={{uri:user.avatarUrl}} style={styles.avatar} contentFit="cover" /> : <View style={styles.avatarFallback}><Text style={styles.initials}>{initials || "C"}</Text></View>}
      <View style={styles.copy}><Text style={styles.title} numberOfLines={1}>{name}</Text><Text style={styles.description} numberOfLines={1}>{user?.email ?? "Account connected"}</Text></View>
      <Ionicons name="chevron-forward" size={17} color={colors.textSecondary}/>
    </Pressable>
    <View style={styles.statusRow}>
      <SyncStatusPill status={isExpired ? "session_expired" : syncStatus} pendingChanges={pendingChanges} lastSyncedLabel={lastSyncedAt ? formatTimeAgo(lastSyncedAt) + " ago" : undefined} />
      {isError ? <Pressable accessibilityRole="button" accessibilityLabel="Retry sync" onPress={onRetry} style={styles.retry}><Text style={styles.retryText}>Retry</Text></Pressable> : null}
    </View>
    {isExpired ? <PrimaryButton label="Sign in" onPress={() => router.push("/auth/sign-in")} /> : <View style={styles.actions}><View style={styles.action}><SecondaryButton label={isSyncing ? "Syncing…" : "Sync now"} disabled={isSyncing || isOffline} onPress={onSyncNow ?? (() => undefined)} /></View><Pressable accessibilityRole="button" accessibilityLabel="Manage account and sync" onPress={() => router.push("/sync")} style={styles.manage}><Text style={styles.manageText}>Manage</Text><Ionicons name="chevron-forward" size={17} color={colors.textSecondary} /></Pressable></View>}
  </View>;
}
const createStyles = (colors: HomeColors) => StyleSheet.create({
  card:{marginHorizontal:16,marginBottom:12,padding:16,borderRadius:16,backgroundColor:colors.surface,borderWidth:1,borderColor:colors.border,gap:14},
  headingRow:{flexDirection:"row",alignItems:"center",gap:12},
  iconChip:{width:40,height:40,borderRadius:12,alignItems:"center",justifyContent:"center",backgroundColor:colors.gold+"1A"},
  copy:{flex:1,minWidth:0,gap:3},
  title:{color:colors.textPrimary,fontSize:15,fontWeight:"800"},
  description:{color:colors.textSecondary,fontSize:12,lineHeight:18},
  textLink:{minHeight:40,alignItems:"center",justifyContent:"center"},
  linkText:{color:colors.textSecondary,fontSize:13,fontWeight:"700"},
  footer:{color:colors.textMuted,fontSize:11,textAlign:"center"},
  identityRow:{flexDirection:"row",alignItems:"center",gap:12},
  avatar:{width:42,height:42,borderRadius:21,backgroundColor:colors.surfaceRaised},
  avatarFallback:{width:42,height:42,borderRadius:21,backgroundColor:colors.surfaceRaised,alignItems:"center",justifyContent:"center"},
  initials:{color:colors.gold,fontWeight:"800",fontSize:15},
  statusRow:{flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
  retry:{minHeight:40,minWidth:48,alignItems:"center",justifyContent:"center"},
  retryText:{color:colors.danger,fontWeight:"800",fontSize:13},
  actions:{flexDirection:"row",alignItems:"center",gap:12},
  action:{flex:1},
  manage:{minHeight:48,paddingHorizontal:6,flexDirection:"row",alignItems:"center",gap:5},
  manageText:{color:colors.textSecondary,fontSize:13,fontWeight:"700"},
  skeletonRow:{flexDirection:"row",alignItems:"center",gap:12},
  skeletonIcon:{width:40,height:40,borderRadius:12,backgroundColor:colors.surfaceRaised},
  skeletonCopy:{flex:1,gap:8},
  skeletonLine:{height:13,width:"70%",borderRadius:6,backgroundColor:colors.surfaceRaised},
  skeletonShort:{height:10,width:"90%",borderRadius:6,backgroundColor:colors.surfaceRaised},
  skeletonButton:{height:48,borderRadius:14,backgroundColor:colors.surfaceRaised},
  pressed:{opacity:0.92},
});
