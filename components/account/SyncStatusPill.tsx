import { Ionicons } from "@expo/vector-icons";
import type { SyncStatus } from "@/types/accountSync";
import { useHomeColors } from "@/theme/useHomeColors";
import type { HomeColors } from "@/theme/home";
import { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, View } from "react-native";

export function SyncStatusPill({ status, pendingChanges = 0, lastSyncedLabel }: { status: SyncStatus; pendingChanges?: number; lastSyncedLabel?: string }) {
  const colors = useHomeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const rotation = useRef(new Animated.Value(0)).current;
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (mounted) setReduceMotion(enabled);
    }).catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (status !== "syncing" || reduceMotion) {
      rotation.stopAnimation();
      rotation.setValue(0);
      return;
    }
    const animation = Animated.loop(Animated.timing(rotation, {
      toValue: 1,
      duration: 900,
      easing: Easing.linear,
      useNativeDriver: true,
    }));
    animation.start();
    return () => animation.stop();
  }, [reduceMotion, rotation, status]);

  const config = {
    idle: { icon: "cloud-outline" as const, label: "Not synced", tint: colors.textSecondary },
    syncing: { icon: "sync" as const, label: "Syncing…", tint: colors.gold },
    synced: { icon: "checkmark-circle" as const, label: lastSyncedLabel ? `Synced ${lastSyncedLabel}` : "Synced", tint: colors.success },
    offline: { icon: "cloud-offline-outline" as const, label: pendingChanges ? `Offline · ${pendingChanges} changes waiting` : "Offline", tint: colors.textSecondary },
    pending: { icon: "time-outline" as const, label: pendingChanges ? `${pendingChanges} changes waiting` : "Waiting to sync", tint: colors.textSecondary },
    error: { icon: "alert-circle" as const, label: "Couldn't sync", tint: colors.danger },
    session_expired: { icon: "person-circle-outline" as const, label: "Sign in again", tint: colors.gold },
  }[status];
  const rotate = rotation.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  return <View style={[styles.pill, { backgroundColor: config.tint + "14" }]}>
    <Animated.View style={status === "syncing" && !reduceMotion ? { transform: [{ rotate }] } : undefined}>
      <Ionicons name={config.icon} size={15} color={config.tint} />
    </Animated.View>
    <Text style={[styles.label, { color: config.tint }]}>{config.label}</Text>
  </View>;
}
const createStyles = (colors: HomeColors) => StyleSheet.create({
  pill: { alignSelf: "flex-start", minHeight: 30, borderRadius: 20, paddingHorizontal: 10, flexDirection: "row", alignItems: "center", gap: 6 },
  label: { fontSize: 12, fontWeight: "700" },
});
