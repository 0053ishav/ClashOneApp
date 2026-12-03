import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const sections = [
  {
    title: "1. About Clash One",
    body: "Clash One is an independent companion application published by Strnge Labs. It helps players track village progression, upgrades, timers, and related planning information. Clash One is not an official Supercell product and is not affiliated with, endorsed, sponsored, or specifically approved by Supercell.",
  },
  {
    title: "2. Eligibility and accounts",
    body: "You must be legally able to enter into these Terms in your jurisdiction. You are responsible for the accuracy of the information you provide, protecting your sign-in credentials, and activity performed through your account. Do not share verification codes or passwords. We may suspend access where necessary to protect users, the service, or our legal rights.",
  },
  {
    title: "3. Acceptable use",
    body: "Use Clash One only for lawful purposes and in accordance with Supercell's applicable terms and Fan Content Policy. Do not attempt to disrupt, reverse engineer, abuse, scrape, or compromise the app or its services; bypass access controls; submit malicious content; or use the app to infringe another person's rights.",
  },
  {
    title: "4. Game data and availability",
    body: "Clash One may retrieve public player and game information from the official Clash of Clans API and other service providers. Data can be delayed, incomplete, changed, or unavailable. Timers and progression estimates are informational tools, not guarantees. Clash One does not modify your Supercell account or game data and does not require your Supercell password.",
  },
  {
    title: "5. Accounts, cloud sync, and deletion",
    body: "If you create a Clash One account, Clerk provides account authentication. If you enable or use cloud sync, selected account and progression data is transmitted to and stored in Supabase to synchronize app data. Some information also remains on your device. You can request deletion from in-app account settings or through our public account-deletion request page. Deletion may take time to propagate to service providers; limited backups, security records, and legally required records may be retained for the periods permitted or required by law.",
  },
  {
    title: "6. Third-party services",
    body: "The app uses or may use third-party providers for distinct purposes: Clerk for authentication; Supabase for cloud database and sync; Sentry for crash/error and diagnostic reporting; PostHog for app usage analytics; Google AdMob for advertising when enabled; and RevenueCat plus the app store for purchase and entitlement management. Each provider processes relevant information under its own terms and privacy policy. The support-form diagnostic consent is separate from analytics and crash-reporting integrations that operate as described in our Privacy Policy. Provider availability, security practices, and operations are outside our direct control.",
  },
  {
    title: "7. Ads and purchases",
    body: "The app may display advertisements and offer optional paid features. Purchases are processed by the applicable app store and purchase-management provider. Pricing, taxes, billing, refunds, and subscription management are governed by the store's applicable terms and the offer shown at purchase. We do not receive or store your full payment-card details.",
  },
  {
    title: "8. Intellectual property and fan content",
    body: "Clash One's original app code, branding, and materials belong to Strnge Labs or their respective rights holders. Clash of Clans names, game assets, and related intellectual property belong to Supercell. Our use of game-related references is intended to comply with the Supercell Fan Content Policy. See https://supercell.com/en/fan-content-policy/.",
  },
  {
    title: "9. Disclaimer and limitation",
    body: "Clash One is provided on an 'as available' basis. Game data, API responses, cloud sync, notifications, widgets, ads, analytics, and third-party integrations may be delayed, interrupted, incomplete, or unavailable. To the extent permitted by law, we disclaim warranties regarding uninterrupted availability, accuracy, or fitness for a particular purpose. To the extent permitted by law, Strnge Labs will not be liable for indirect, incidental, special, or consequential loss arising from use of the app. Nothing in these Terms limits rights that cannot lawfully be excluded.",
  },
  {
    title: "10. Changes and contact",
    body: "We may update these Terms as the app or applicable requirements change. We will update the date shown below when we do. Continued use after an updated version takes effect constitutes acceptance where permitted by law. For questions or legal requests, contact strngeapps@gmail.com.",
  },
];

export default function TermsScreen() {
  const router = useRouter();
  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.back()}
          style={styles.back}
        >
          <Ionicons name="chevron-back" size={22} color="#f6c453" />
          <Text style={styles.backText}>Back</Text>
        </Pressable>
        <Text style={styles.title}>Terms of Service</Text>
        <Text style={styles.updated}>Last updated: 2 December 2026</Text>
        <Text style={styles.intro}>
          Please read these Terms before using Clash One. They explain the rules
          that apply to your use of the app.
        </Text>
        {sections.map((section) => (
          <View key={section.title} style={styles.section}>
            <Text style={styles.heading}>{section.title}</Text>
            <Text style={styles.body}>{section.body}</Text>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#071326" },
  content: { padding: 22, paddingBottom: 48 },
  back: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 22,
  },
  backText: { color: "#f6c453", fontWeight: "700" },
  title: { color: "#f8fafc", fontSize: 28, fontWeight: "900" },
  updated: { color: "#91a2b9", fontSize: 12, marginTop: 8 },
  intro: {
    color: "#cbd5e1",
    fontSize: 14,
    lineHeight: 22,
    marginTop: 18,
    marginBottom: 8,
  },
  section: { marginTop: 22, gap: 8 },
  heading: { color: "#f6c453", fontSize: 15, fontWeight: "800" },
  body: { color: "#cbd5e1", fontSize: 13, lineHeight: 21 },
});
