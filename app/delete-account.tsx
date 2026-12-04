import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const SUPPORT_EMAIL = "support@clashwidget.online";
const DELETION_FORM_URL = "https://clashwidget.online/apps/clashone/delete-account/";

export default function DeleteAccountRequestScreen() {
  const router = useRouter();

  const openDeletionForm = async () => {
    try {
      await Linking.openURL(DELETION_FORM_URL);
    } catch {
      Alert.alert(
        "Unable to open form",
        `Please visit ${DELETION_FORM_URL} in your browser to submit your account deletion request.`,
      );
    }
  };

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back}>
          <Ionicons name="chevron-back" size={22} color="#f6c453" />
          <Text style={styles.backText}>Back</Text>
        </Pressable>
        <Text style={styles.title}>Request account deletion</Text>
        <Text style={styles.body}>
          You can request deletion of your Clash One account and associated cloud data even if you no longer have access to the app.
        </Text>
        <View style={styles.card}>
          <Text style={styles.heading}>How to request deletion</Text>
          <Text style={styles.body}>1. Submit the account deletion form on our website.</Text>
          <Text style={styles.body}>2. Provide the email address registered to your Clash One account. Do not include your password or verification codes.</Text>
          <Text style={styles.body}>3. We may ask you to verify account ownership before processing the request.</Text>
          <Text style={styles.body}>4. We aim to process verified requests within 30 days. Some records may be retained where required by law or to resolve security, fraud, or financial obligations.</Text>
          <Pressable accessibilityRole="button" onPress={() => void openDeletionForm()} style={styles.button}>
            <Ionicons name="document-text-outline" size={18} color="#071326" />
            <Text style={styles.buttonText}>Open account deletion form</Text>
          </Pressable>
          <Text style={styles.email}>Need help? {SUPPORT_EMAIL}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#071326" },
  content: { padding: 22, paddingBottom: 48 },
  back: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 22 },
  backText: { color: "#f6c453", fontWeight: "700" },
  title: { color: "#f8fafc", fontSize: 27, fontWeight: "900" },
  body: { color: "#cbd5e1", fontSize: 13, lineHeight: 21, marginTop: 12 },
  card: { backgroundColor: "#101f37", borderRadius: 16, padding: 18, marginTop: 22, borderWidth: 1, borderColor: "rgba(148,163,184,0.18)" },
  heading: { color: "#f6c453", fontSize: 15, fontWeight: "800", marginBottom: 4 },
  button: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9, backgroundColor: "#f6c453", padding: 14, borderRadius: 12, marginTop: 20 },
  buttonText: { color: "#071326", fontWeight: "800" },
  email: { color: "#91a2b9", fontSize: 12, textAlign: "center", marginTop: 12 },
});
