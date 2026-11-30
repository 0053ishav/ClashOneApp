import type { HomeColors } from "@/theme/home";
import { useHomeColors } from "@/theme/useHomeColors";
import { useMemo } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";

interface ConfirmModalProps {
  visible: boolean;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void;
  onCancel: () => void;
  destructive?: boolean;
  variant?: "default" | "dark";
}

export function ConfirmModal({
  visible,
  title,
  message,
  confirmText = "Confirm",
  cancelText = "Cancel",
  onConfirm,
  onCancel,
  destructive = false,
  variant = "default",
}: ConfirmModalProps) {
  const colors = useHomeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onCancel}>
      <View style={[styles.overlay, variant === "dark" && styles.darkOverlay]}>
        <View style={[styles.modal, variant === "dark" && styles.darkModal]}>
          <Text style={[styles.title, variant === "dark" && styles.darkTitle]}>{title}</Text>
          <Text style={[styles.message, variant === "dark" && styles.darkMessage]}>{message}</Text>

          <View style={styles.buttonRow}>
            {cancelText ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={cancelText}
                style={[styles.cancelButton, variant === "dark" && styles.darkCancelButton]}
                onPress={onCancel}
              >
                <Text style={[styles.cancelText, variant === "dark" && styles.darkCancelText]}>
                  {cancelText}
                </Text>
              </Pressable>
            ) : null}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={confirmText}
              style={[
                styles.confirmButton,
                destructive && styles.destructiveButton,
                variant === "dark" && styles.darkConfirmButton,
                variant === "dark" && destructive && styles.darkDestructiveButton,
              ]}
              onPress={onConfirm}
            >
              <Text
                style={[
                  styles.confirmText,
                  destructive && styles.destructiveText,
                  variant === "dark" && styles.darkConfirmText,
                  variant === "dark" && destructive && styles.darkDestructiveText,
                ]}
              >
                {confirmText}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors: HomeColors) => StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },

  modal: {
    width: "100%",
    backgroundColor: colors.surface,
    borderRadius: 20,
    padding: 20,
  },

  darkOverlay: {
    backgroundColor: `${colors.black}C7`,
  },

  darkModal: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
  },

  title: {
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 8,
    color: colors.textPrimary,
  },

  message: {
    fontSize: 14,
    color: colors.textSecondary,
    marginBottom: 20,
  },

  darkTitle: { color: colors.textPrimary },
  darkMessage: { color: colors.textSecondary, lineHeight: 20 },

  buttonRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 12,
  },

  cancelButton: {
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },

  darkCancelButton: {
    borderRadius: 12,
    backgroundColor: colors.surfaceRaised,
  },

  cancelText: {
    color: colors.textMuted,
    fontWeight: "600",
  },

  darkCancelText: { color: colors.textPrimary },

  confirmButton: {
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: colors.gold,
    borderRadius: 12,
  },

  confirmText: {
    fontWeight: "700",
    color: colors.textDark,
  },

  darkConfirmButton: {
    backgroundColor: colors.gold,
  },
  darkConfirmText: { color: colors.textDark },

  destructiveButton: {
    backgroundColor: `${colors.danger}1F`,
  },

  destructiveText: {
    color: colors.danger,
  },

  darkDestructiveButton: {
    backgroundColor: "rgba(248, 113, 113, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(248, 113, 113, 0.35)",
  },
  darkDestructiveText: { color: colors.danger },
});
