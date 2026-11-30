import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const SUPPORT_EMAIL = "strngeapps@gmail.com";

export default function DeleteAccountRequestScreen() {
  const router = useRouter();

  const openRequestEmail = async () => {
    const subject = encodeURIComponent("Clash One account deletion request");
    const body = encodeURIComponent(
      "Please delete my Clash One account and associated cloud data.\n\nRegistered email address: \nI understand that this request will be verified before processing.",
    );

    try {
      await Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`);
    } catch {
      Alert.alert(
        "Unable to open email",
        `Please send your account deletion request to ${SUPPORT_EMAIL} from your registered email address.`,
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
          <Text style={styles.body}>1. Send a request from the email address registered to your Clash One account.</Text>
          <Text style={styles.body}>2. Include the subject “Clash One account deletion request”. Do not include your password or verification codes.</Text>
          <Text style={styles.body}>3. We may ask you to verify account ownership before processing the request.</Text>
          <Text style={styles.body}>4. We aim to process verified requests within 30 days. Some records may be retained where required by law or to resolve security, fraud, or financial obligations.</Text>
          <Pressable accessibilityRole="button" onPress={() => void openRequestEmail()} style={styles.button}>
            <Ionicons name="mail-outline" size={18} color="#071326" />
            <Text style={styles.buttonText}>Email deletion request</Text>
          </Pressable>
          <Text style={styles.email}>{SUPPORT_EMAIL}</Text>
        </View>
        <Text style={styles.note}>
          If you can still sign in, open Settings → About → Request account deletion to use the same email request process. This does not delete the account automatically. Uninstalling the app does not itself delete a cloud account.
        </Text>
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
  note: { color: "#91a2b9", fontSize: 12, lineHeight: 19, marginTop: 20 },
});
