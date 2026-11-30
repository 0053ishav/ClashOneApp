import { SupportModal } from "@/components/SupportModal";
import { useBootContext, BootStage } from "@/components/boot/BootContext";
import { useHomeColors } from "@/theme/useHomeColors";
import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";

const stageLabel: Record<BootStage, string> = {
  [BootStage.Initializing]: "Initializing...",
  [BootStage.Database]: "Preparing Village Storage",
  [BootStage.LoadingAccounts]: "Loading Accounts",
  [BootStage.LoadingActiveAccount]: "Opening Village",
  [BootStage.Ready]: "Ready",
  [BootStage.Fatal]: "Failed",
};

const stageProgress: Record<BootStage, number> = {
  [BootStage.Initializing]: 0,
  [BootStage.Database]: 1,
  [BootStage.LoadingAccounts]: 2,
  [BootStage.LoadingActiveAccount]: 3,
  [BootStage.Ready]: 3,
  [BootStage.Fatal]: 0,
};

export function BootScreen() {
  const colors = useHomeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { stage, error, retryCount, onRetry, onOpenSupport } = useBootContext();
  const [showSupport, setShowSupport] = useState(false);
  const [debugInfo, setDebugInfo] = useState("");

  const openSupport = async () => {
    const info = await onOpenSupport();
    setDebugInfo(info);
    setShowSupport(true);
  };

  if (stage !== BootStage.Fatal) {
    const current = stageProgress[stage];
    return (
      <View style={styles.screen}>
        <View style={styles.content}>
          <View style={styles.imageWrapper}>
            <Image
              source={require("@/assets/images/builder/builder-idle.png")}
              style={styles.builderImage}
              resizeMode="contain"
            />
          </View>
          <Text style={styles.title}>Preparing Village</Text>
          <Text style={styles.message}>{stageLabel[stage]}</Text>
          <View style={styles.stageContainer}>
            {[
              BootStage.Database,
              BootStage.LoadingAccounts,
              BootStage.LoadingActiveAccount,
            ].map((item, index) => {
              const completed = current > index + 1;
              const active = current === index + 1;
              return (
                <View key={item} style={styles.stageRow}>
                  <View
                    style={[
                      styles.stageIndicator,
                      completed && styles.stageCompleted,
                      active && styles.stageActive,
                    ]}
                  />
                  <Text
                    style={[
                      styles.stageText,
                      completed && styles.stageCompletedText,
                      active && styles.stageActiveText,
                    ]}
                  >
                    {stageLabel[item]}
                  </Text>
                </View>
              );
            })}
          </View>
          <View style={styles.dotsContainer}>
            {[0, 1, 2].map((item) => <View key={item} style={styles.dot} />)}
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      {retryCount >= 2 && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Contact support"
          style={styles.supportButton}
          onPress={() => void openSupport()}
          hitSlop={12}
        >
          <Ionicons name="chatbubble-ellipses-outline" size={22} color={colors.textMuted} />
        </Pressable>
      )}
      <SupportModal
        visible={showSupport}
        onClose={() => setShowSupport(false)}
        debugInfo={debugInfo}
      />
      <View style={styles.content}>
        <View style={styles.villagerImageWrapper}>
          <View style={styles.villagerCrop}>
            <Image
              source={require("@/assets/images/clash/villager.png")}
              style={styles.villagerImage}
              resizeMode="contain"
            />
            <View pointerEvents="none" style={styles.fadeOverlay} />
          </View>
        </View>
        <Text style={styles.title}>Village Couldn&apos;t Open</Text>
        <Text style={styles.message}>We couldn&apos;t finish preparing your village.</Text>
        <View style={styles.errorCard}>
          <Text style={styles.errorCardTitle}>Technical Details</Text>
          <View style={styles.errorRow}>
            <Text style={styles.errorLabel}>Stage</Text>
            <Text style={styles.errorValue}>{stageLabel[error?.stage ?? BootStage.Initializing]}</Text>
          </View>
          <View style={styles.errorRow}>
            <Text style={styles.errorLabel}>Code</Text>
            <Text style={styles.errorValue}>{error?.code ?? "BOOT_UNKNOWN"}</Text>
          </View>
          <View style={styles.errorRow}>
            <Text style={styles.errorLabel}>Message</Text>
            <Text style={styles.errorValue}>{error?.message ?? "Unknown error"}</Text>
          </View>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Retry village startup" onPress={onRetry} style={styles.retryButton}>
          <Text style={styles.retryText}>Try Again</Text>
        </Pressable>
        {retryCount >= 2 && (
          <Pressable accessibilityRole="button" accessibilityLabel="Contact support" onPress={() => void openSupport()} style={styles.supportAction}>
            <Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.textMuted} />
            <Text style={styles.supportActionText}>Contact Support</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const createStyles = (colors: ReturnType<typeof useHomeColors>) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { flex: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: 32 },
  imageWrapper: { width: 90, height: 90, justifyContent: "center", alignItems: "center", marginBottom: 16 },
  builderImage: { width: 100, height: 100 },
  villagerImageWrapper: { alignItems: "center", justifyContent: "center", marginBottom: 24 },
  villagerCrop: { width: 180, height: 120, overflow: "hidden", position: "relative" },
  fadeOverlay: { position: "absolute", bottom: 0, left: 0, right: 0, height: 50, backgroundColor: colors.background, opacity: 0.8 },
  villagerImage: { width: 180, height: 240 },
  title: { fontSize: 22, fontWeight: "800", color: colors.gold, letterSpacing: 0.5 },
  message: { fontSize: 13, color: colors.textSecondary, fontWeight: "500", textAlign: "center" },
  stageContainer: { marginTop: 28, width: "100%", maxWidth: 260 },
  stageRow: { flexDirection: "row", alignItems: "center", marginBottom: 12 },
  stageIndicator: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.slateMuted, marginRight: 12 },
  stageCompleted: { backgroundColor: colors.success },
  stageActive: { backgroundColor: colors.gold },
  stageText: { color: colors.textMuted, fontSize: 14 },
  stageCompletedText: { color: colors.textPrimary },
  stageActiveText: { color: colors.gold, fontWeight: "700" },
  dotsContainer: { flexDirection: "row", gap: 6, marginVertical: 16 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: `${colors.textMuted}66` },
  errorCard: { marginTop: 24, width: "100%", backgroundColor: colors.surface, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: colors.border },
  errorCardTitle: { color: colors.textPrimary, fontWeight: "700", marginBottom: 14, fontSize: 14 },
  errorRow: { marginBottom: 10 },
  errorLabel: { color: colors.textSecondary, fontSize: 12 },
  errorValue: { color: colors.textPrimary, marginTop: 2, fontSize: 13 },
  retryButton: { marginTop: 22, backgroundColor: colors.gold, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 30 },
  retryText: { color: colors.textDark, fontWeight: "800", fontSize: 15 },
  supportButton: { position: "absolute", top: 60, right: 24, zIndex: 20, width: 40, height: 40, borderRadius: 20, justifyContent: "center", alignItems: "center", backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.borderStrong },
  supportAction: { marginTop: 18, flexDirection: "row", alignItems: "center", gap: 8 },
  supportActionText: { color: colors.textSecondary, fontWeight: "600" },
});
