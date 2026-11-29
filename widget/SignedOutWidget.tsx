import { FlexWidget, TextWidget } from "react-native-android-widget";

/** Generic privacy-safe placeholder rendered after the local owner signs out. */
export function SignedOutWidget() {
  return (
    <FlexWidget
      style={{
        width: "match_parent",
        height: "match_parent",
        backgroundColor: "#111827",
        alignItems: "center",
        justifyContent: "center",
        padding: 12,
      }}
    >
      <TextWidget
        text="Sign in to Clash One"
        style={{
          color: "#ffffff",
          fontSize: 14,
          fontWeight: "700",
        }}
      />
    </FlexWidget>
  );
}
