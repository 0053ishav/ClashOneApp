import { ENV } from "@/config/env";
import type { HomeColors } from "@/theme/home";
import { useHomeColors } from "@/theme/useHomeColors";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  Animated,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function PrivacyScreen() {
  const colors = useHomeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const router = useRouter();
  const [fadeAnim] = useState(new Animated.Value(0));
  const [slideAnim] = useState(new Animated.Value(50));

  // Initial animation
  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 600,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 600,
        useNativeDriver: true,
      }),
    ]).start();
  }, [fadeAnim, slideAnim]);

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.root}>
        <ScrollView
          contentContainerStyle={styles.container}
          showsVerticalScrollIndicator={false}
        >
          {/* Header */}
          <View style={styles.header}>
            <Pressable onPress={() => router.back()} style={styles.backButton}>
              <Ionicons name="chevron-back" size={24} color={colors.gold} />
            </Pressable>
            <View style={styles.headerContent}>
              <Text style={styles.headerTitle}>Privacy Policy</Text>
              <Text style={styles.headerSubtitle}>Your data matters to us</Text>
            </View>
          </View>

          {/* Last Updated */}
          <Animated.View
            style={[
              styles.card,
              styles.infoCard,
              {
                opacity: fadeAnim,
              },
            ]}
          >
            <View style={styles.infoContent}>
              <Ionicons name="calendar" size={20} color={colors.gold} />
              <View style={styles.infoText}>
                <Text style={styles.infoLabel}>Last Updated</Text>
                <Text style={styles.infoValue}>2 December 2026</Text>
              </View>
            </View>
          </Animated.View>

          {/* Overview Section */}
          <View style={styles.card}>
            <View style={styles.sectionHeader}>
              <Ionicons
                name="shield-checkmark"
                size={20}
                color={colors.success}
              />
              <Text style={styles.sectionTitle}>Your Privacy</Text>
            </View>
            <Text style={styles.sectionText}>
              Clash One is an independent companion app published by Strnge
              Labs. It helps players track Clash of Clans village progression,
              upgrades, timers, and related planning information. Information is
              processed to provide app features, authenticate accounts,
              synchronize data when cloud sync is used, understand app
              reliability and usage, serve ads where enabled, and respond to
              support requests. Some information stays on your device; other
              information is sent to the service providers described below.
            </Text>
          </View>

          {/* Data Collection */}
          <View style={styles.card}>
            <View style={styles.sectionHeader}>
              <Ionicons name="document-outline" size={20} color={colors.blue} />
              <Text style={styles.sectionTitle}>Data We Collect</Text>
            </View>

            <View style={styles.bulletList}>
              <View style={styles.bulletItem}>
                <View style={styles.bullet} />
                <Text style={styles.bulletText}>
                  Clash of Clans player tags and public player profile
                  information you choose to add
                </Text>
              </View>
              <View style={styles.bulletItem}>
                <View style={styles.bullet} />
                <Text style={styles.bulletText}>
                  Village progression, tracked upgrades, builder/research/pet
                  information, and planner data
                </Text>
              </View>
              <View style={styles.bulletItem}>
                <View style={styles.bullet} />
                <Text style={styles.bulletText}>
                  Account details such as email address and Clerk user
                  identifier, plus notification preferences and reminder
                  settings
                </Text>
              </View>
              <View style={styles.bulletItem}>
                <View style={styles.bullet} />
                <Text style={styles.bulletText}>
                  App interaction events, event timestamps, event source and
                  selected event properties processed by PostHog; crash, error
                  and performance diagnostics processed by Sentry; and optional
                  support diagnostics that you can review and choose whether to
                  attach
                </Text>
              </View>
            </View>
          </View>

          {/* Support requests and optional diagnostics */}
          <View style={styles.card}>
            <View style={styles.sectionHeader}>
              <Ionicons
                name="chatbox-ellipses-outline"
                size={20}
                color={colors.blue}
              />
              <Text style={styles.sectionTitle}>
                Support Requests and Diagnostics
              </Text>
            </View>
            <Text style={styles.sectionText}>
              When you submit a support request, we process the category you
              select, your message, and any reply email address and screenshots
              you choose to provide. The support form also offers an option to
              attach diagnostic information. You can review the diagnostic
              information before sending and turn off its inclusion.
            </Text>
            <Text style={[styles.sectionText, { marginTop: 10 }]}>
              If you leave diagnostic information enabled and submit the form
              with the required consent, the report may include your app version
              and build, app package, device manufacturer, brand, model and
              type, operating system version, platform, timezone, language, app
              installation time, number of player profiles stored in the app,
              notification settings and permission status, most recent JSON sync
              time, premium entitlement status, RevenueCat configuration and
              entitlement status, and the report timestamp. The diagnostic
              report is designed not to include your player tags, account
              identifiers, passwords, or authentication tokens.
            </Text>
            <Text style={[styles.sectionText, { marginTop: 10 }]}>
              The support form requires you to actively consent before a request
              can be sent. You can choose not to attach diagnostics; your
              message and any screenshots or contact details you submit will
              still be processed to handle the request. We use submitted
              information to investigate, respond to, and maintain a record of
              support requests.
            </Text>
          </View>

          {/* Data We Don't Collect */}
          <View style={styles.card}>
            <View style={styles.sectionHeader}>
              <Ionicons name="ban" size={20} color={colors.danger} />
              <Text style={styles.sectionTitle}>What We Don&apos;t Do</Text>
            </View>

            <View style={styles.bulletList}>
              <View style={styles.bulletItem}>
                <View style={styles.bullet} />
                <Text style={styles.bulletText}>
                  We do not sell your personal information
                </Text>
              </View>
              <View style={styles.bulletItem}>
                <View style={styles.bullet} />
                <Text style={styles.bulletText}>
                  We do not request your Clash of Clans login credentials
                </Text>
              </View>
              <View style={styles.bulletItem}>
                <View style={styles.bullet} />
                <Text style={styles.bulletText}>
                  We do not modify your Clash of Clans account or game data
                </Text>
              </View>
            </View>
          </View>

          {/* Data Storage */}
          <View style={styles.card}>
            <View style={styles.sectionHeader}>
              <Ionicons name="folder-outline" size={20} color={colors.purple} />
              <Text style={styles.sectionTitle}>Data Storage</Text>
            </View>
            <Text style={styles.sectionText}>
              Some app data is stored locally on your device using on-device
              storage and SQLite. If you create an account, Clerk processes
              authentication and account identity information. If you use cloud
              sync, selected account and progression data is transmitted to and
              stored in Supabase to synchronize your app data across supported
              sessions/devices. The app also uses local storage for app
              preferences and operational data. Deleting the app does not
              automatically delete your Clerk account or cloud data. Use in-app
              account deletion or the public account deletion request page to
              request deletion. We process deletion requests across systems
              under our control; provider backups, security logs, and records we
              must retain may persist for limited periods where permitted or
              required by law.
            </Text>
            <Pressable
              style={styles.linkButton}
              onPress={() =>
                void Linking.openURL(ENV.LEGAL.ACCOUNT_DELETION_URL).catch(() =>
                  router.push("/delete-account"),
                )
              }
            >
              <Ionicons name="trash-outline" size={18} color={colors.gold} />
              <Text style={styles.linkButtonText}>
                Request account deletion
              </Text>
            </Pressable>
          </View>

          {/* Third-party services */}
          <View style={styles.card}>
            <View style={styles.sectionHeader}>
              <Ionicons name="cloud-outline" size={20} color={colors.blue} />
              <Text style={styles.sectionTitle}>
                Services That Process Data
              </Text>
            </View>
            <Text style={styles.sectionText}>
              We use service providers to operate specific app features:\n\n•
              Clerk provides account authentication and processes account
              identifiers, sign-in information, and related security
              metadata.\n• Supabase provides cloud database and synchronization
              infrastructure for selected account and progression data when you
              use cloud sync.\n• PostHog processes app interaction events,
              timestamps, event source, and event properties to help us
              understand feature usage and improve the app. App events are
              currently sent when the analytics integration is active; the
              support-form consent described below does not control this
              separate analytics processing.\n• Sentry processes crash reports,
              errors, and diagnostic/performance information to help us detect
              and investigate technical problems. Sentry is initialized in the
              app; the support-form consent described below does not control
              this separate crash-reporting integration. We configure Sentry
              with default PII collection disabled, but information included in
              an error, stack trace, or app context may still be processed.\n•
              Google AdMob may serve and measure advertisements when ads are
              enabled. Depending on the ad configuration and applicable
              device/platform consent settings, AdMob may process advertising
              identifiers, device and app information, approximate location
              signals, and ad interaction data.\n• RevenueCat and the relevant
              app store process purchase, subscription, and entitlement
              information.\n\nThese providers process information under their
              own terms and privacy policies. Their processing may involve
              infrastructure outside your country, subject to the providers’
              safeguards and applicable law.
            </Text>
            <Text style={styles.sectionText}>
              Clash One may retrieve public game and player information from the
              official Clash of Clans API. We do not ask for or receive your
              Supercell account password, and we do not modify your Clash of
              Clans account.
            </Text>
          </View>

          {/* Permissions */}
          <View style={styles.card}>
            <View style={styles.sectionHeader}>
              <Ionicons
                name="key-outline"
                size={20}
                color={colors.purpleLight}
              />
              <Text style={styles.sectionTitle}>App Permissions</Text>
            </View>

            <View style={styles.permissionItem}>
              <View style={styles.permissionIcon}>
                <Ionicons name="notifications" size={18} color={colors.gold} />
              </View>
              <View style={styles.permissionInfo}>
                <Text style={styles.permissionTitle}>Notifications</Text>
                <Text style={styles.permissionDesc}>
                  Used to alert you when upgrades complete
                </Text>
              </View>
            </View>

            <View style={styles.permissionItem}>
              <View style={styles.permissionIcon}>
                <Ionicons name="document" size={18} color={colors.gold} />
              </View>
              <View style={styles.permissionInfo}>
                <Text style={styles.permissionTitle}>File Access</Text>
                <Text style={styles.permissionDesc}>
                  Only for importing player JSON files
                </Text>
              </View>
            </View>
          </View>

          {/* Children's Privacy */}
          <View style={styles.card}>
            <View style={styles.sectionHeader}>
              <Ionicons
                name="information-circle"
                size={20}
                color={colors.cyan}
              />
              <Text style={styles.sectionTitle}>Children&apos;s Privacy</Text>
            </View>
            <Text style={styles.sectionText}>
              We don&apos;t knowingly collect information from children under
              13. If we become aware of such collection, we will delete the
              information immediately.
            </Text>
          </View>

          {/* Advertising */}
          <View style={styles.card}>
            <View style={styles.sectionHeader}>
              <Ionicons name="megaphone" size={20} color={colors.success} />
              <Text style={styles.sectionTitle}>Advertising</Text>
            </View>

            <Text style={styles.sectionText}>
              Clash One may display advertisements through Google AdMob. Ads are
              enabled only in app configurations where we turn them on.
              Depending on the ad format, device/platform settings, applicable
              consent choices, and Google’s ad configuration, AdMob may process
              advertising identifiers, device and app information, approximate
              location signals, and ad interaction information. You can manage
              available advertising/privacy choices through the app or device
              controls where provided. Purchases and entitlements may be managed
              by RevenueCat and the relevant app store.
            </Text>
          </View>

          {/* Changes */}
          <View style={styles.card}>
            <View style={styles.sectionHeader}>
              <Ionicons name="refresh" size={20} color={colors.cyan} />
              <Text style={styles.sectionTitle}>Policy Changes</Text>
            </View>
            <Text style={styles.sectionText}>
              We may update this privacy policy occasionally. Changes will be
              reflected here with an updated &quot;Last Updated&quot; date. Your
              continued use of the app constitutes acceptance of the new policy.
            </Text>
          </View>

          {/* Disclaimer */}
          <View style={styles.card}>
            <View style={styles.sectionHeader}>
              <Ionicons name="alert-circle" size={20} color={colors.orange} />
              <Text style={styles.sectionTitle}>Disclaimer</Text>
            </View>
            <Text style={styles.sectionText}>
              This content is not affiliated with, endorsed, sponsored, or
              specifically approved by Supercell and Supercell is not
              responsible for it. For more information see Supercell&apos;s Fan
              Content Policy.
            </Text>
            <Pressable
              onPress={() =>
                Linking.openURL("https://supercell.com/en/fan-content-policy/")
              }
            >
              <Text
                style={{
                  color: colors.gold,
                  marginTop: 10,
                  fontWeight: "600",
                }}
              >
                Open Fan Content Policy
              </Text>
            </Pressable>
          </View>

          {/* Contact */}
          <View style={styles.card}>
            <View style={styles.sectionHeader}>
              <Ionicons name="mail" size={20} color={colors.gold} />
              <Text style={styles.sectionTitle}>Contact Us</Text>
            </View>

            <Text style={styles.sectionText}>
              Questions, feedback, bug reports, or privacy concerns? Contact us
              anytime.
            </Text>

            <Pressable
              style={styles.linkButton}
              onPress={() =>
                Linking.openURL(
                  "mailto:strngeapps@gmail.com?subject=Clash One Support",
                )
              }
            >
              <Ionicons name="mail-outline" size={18} color={colors.gold} />
              <Text style={styles.linkButtonText}>strngeapps@gmail.com</Text>
            </Pressable>
          </View>

          {/* CTA */}
          <Pressable
            style={({ pressed }) => [
              styles.backButtonFull,
              pressed && styles.backButtonFullPressed,
            ]}
            onPress={() => router.back()}
          >
            <Text style={styles.backButtonText}>Close</Text>
          </Pressable>
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const createStyles = (colors: HomeColors) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: colors.background,
    },

    container: {
      paddingTop: 0,
      paddingBottom: 80,
    },

    header: {
      paddingTop: 20,
      paddingBottom: 24,
      paddingHorizontal: 20,
      backgroundColor: colors.surface,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderStrong,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      marginBottom: 24,
    },

    backButton: {
      width: 40,
      height: 40,
      borderRadius: 12,
      backgroundColor: "rgba(251,191,36,0.12)",
      justifyContent: "center",
      alignItems: "center",
    },

    headerContent: {
      flex: 1,
      gap: 4,
    },

    headerTitle: {
      fontSize: 25,
      fontWeight: "900",
      color: colors.gold,
      letterSpacing: -0.4,
    },

    headerSubtitle: {
      fontSize: 12,
      color: colors.textMuted,
      fontWeight: "500",
    },

    card: {
      marginHorizontal: 20,
      backgroundColor: colors.surface,
      borderRadius: 18,
      padding: 18,
      marginBottom: 16,
      borderWidth: 1,
      borderColor: colors.borderStrong,
      shadowColor: "#000000",
      shadowOpacity: 0.16,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 5 },
      elevation: 3,
    },

    infoCard: {
      borderLeftWidth: 3,
      borderLeftColor: colors.gold,
      backgroundColor: "rgba(251,191,36,0.06)",
    },

    infoContent: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
    },

    infoText: {
      flex: 1,
    },

    infoLabel: {
      fontSize: 12,
      color: colors.textMuted,
      fontWeight: "600",
    },

    infoValue: {
      fontSize: 14,
      color: colors.gold,
      fontWeight: "700",
      marginTop: 2,
    },

    sectionHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      marginBottom: 12,
    },

    sectionTitle: {
      fontSize: 15,
      fontWeight: "700",
      color: colors.textPrimary,
    },

    sectionText: {
      fontSize: 13,
      color: colors.textSecondary,
      lineHeight: 20,
    },

    bulletList: {
      gap: 10,
      marginTop: 4,
    },

    bulletItem: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 10,
    },

    bullet: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: colors.gold,
      marginTop: 7,
    },

    bulletText: {
      fontSize: 13,
      color: colors.textSecondary,
      flex: 1,
      lineHeight: 19,
    },

    permissionItem: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 12,
      paddingHorizontal: 12,
      backgroundColor: "rgba(251,191,36,0.06)",
      borderRadius: 10,
      marginBottom: 10,
    },

    permissionIcon: {
      width: 40,
      height: 40,
      borderRadius: 10,
      backgroundColor: "rgba(251,191,36,0.12)",
      justifyContent: "center",
      alignItems: "center",
    },

    permissionInfo: {
      flex: 1,
      gap: 2,
    },

    permissionTitle: {
      fontSize: 13,
      fontWeight: "700",
      color: colors.textPrimary,
    },

    permissionDesc: {
      fontSize: 12,
      color: colors.textMuted,
    },

    backButtonFull: {
      marginHorizontal: 20,
      marginTop: 8,
      paddingVertical: 15,
      borderRadius: 14,
      backgroundColor: colors.gold,
      alignItems: "center",
      shadowColor: colors.gold,
      shadowOpacity: 0.18,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 },
      elevation: 3,
    },

    backButtonFullPressed: {
      opacity: 0.85,
    },

    backButtonText: {
      fontSize: 15,
      fontWeight: "700",
      color: colors.textDark,
    },

    linkButton: {
      marginTop: 12,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },

    linkButtonText: {
      color: colors.gold,
      fontSize: 13,
      fontWeight: "600",
    },
  });
