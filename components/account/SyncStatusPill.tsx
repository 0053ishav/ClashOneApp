import { Ionicons } from "@expo/vector-icons";
import type { SyncStatus } from "@/types/accountSync";
import { useHomeColors } from "@/theme/useHomeColors";
import type { HomeColors } from "@/theme/home";
import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";

export function SyncStatusPill({ status, pendingChanges = 0, lastSyncedLabel }: { status: SyncStatus; pendingChanges?: number; lastSyncedLabel?: string }) {
  const colors = useHomeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const config = {
    idle: { icon: "cloud-outline" as const, label: "Not synced", tint: colors.textSecondary },
    syncing: { icon: "sync" as const, label: "Syncing…", tint: colors.gold },
    synced: { icon: "checkmark-circle" as const, label: lastSyncedLabel ? `Synced ${lastSyncedLabel}` : "Synced", tint: colors.success },
    offline: { icon: "cloud-offline-outline" as const, label: pendingChanges ? `Offline · ${pendingChanges} changes waiting` : "Offline", tint: colors.textSecondary },
    pending: { icon: "time-outline" as const, label: pendingChanges ? `${pendingChanges} changes waiting` : "Waiting to sync", tint: colors.textSecondary },
    error: { icon: "alert-circle" as const, label: "Couldn't sync", tint: colors.danger },
    session_expired: { icon: "person-circle-outline" as const, label: "Sign in again", tint: colors.gold },
  }[status];
  return <View style={[styles.pill, { backgroundColor: config.tint + "14" }]}><Ionicons name={config.icon} size={15} color={config.tint} /><Text style={[styles.label, { color: config.tint }]}>{config.label}</Text></View>;
}
const createStyles = (colors: HomeColors) => StyleSheet.create({
  pill: { alignSelf: "flex-start", minHeight: 30, borderRadius: 20, paddingHorizontal: 10, flexDirection: "row", alignItems: "center", gap: 6 },
  label: { fontSize: 12, fontWeight: "700" },
});
