import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { runNativeProgressionRestoreHarness } from "@/services/sync/devNativeRestoreHarness";

export default function NativeRestoreHarnessScreen() {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!__DEV__) {
    return null;
  }

  async function runHarness() {
    setRunning(true);
    setResult(null);
    setError(null);
    try {
      const assertions = await runNativeProgressionRestoreHarness();
      setResult(assertions.map((assertion) => `PASS  ${assertion}`).join("\n"));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setRunning(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Native Restore Integration</Text>
      <Text style={styles.description}>
        Runs the production migration chain and internal restore transaction
        against a disposable native SQLite database. It does not access your
        normal Clash One database or cloud account.
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: running }}
        disabled={running}
        onPress={() => void runHarness()}
        style={[styles.button, running && styles.buttonDisabled]}
      >
        {running ? (
          <ActivityIndicator color="#101010" />
        ) : (
          <Text style={styles.buttonText}>Run native integration checks</Text>
        )}
      </Pressable>
      {result ? <Text selectable style={styles.result}>{result}</Text> : null}
      {error ? <Text selectable style={styles.error}>FAILED  {error}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    padding: 24,
    gap: 16,
    backgroundColor: "#101010",
  },
  title: {
    color: "#ffffff",
    fontSize: 24,
    fontWeight: "700",
  },
  description: {
    color: "#c8c8c8",
    fontSize: 15,
    lineHeight: 22,
  },
  button: {
    minHeight: 52,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
    backgroundColor: "#e6b94a",
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: "#101010",
    fontSize: 15,
    fontWeight: "700",
  },
  result: {
    color: "#9be39b",
    fontSize: 14,
    lineHeight: 22,
  },
  error: {
    color: "#ff8b8b",
    fontSize: 14,
    lineHeight: 22,
  },
});
