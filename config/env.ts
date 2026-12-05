import Constants from "expo-constants";

export type AppVariant = "development" | "preview" | "production";

function isAppVariant(value: unknown): value is AppVariant {
  return value === "development" || value === "preview" || value === "production";
}

// Expo config is runtime data; treat it as unknown until the variant is validated.
const appVariant: unknown = Constants.expoConfig?.extra?.appVariant;
const resolvedAppVariant: AppVariant = isAppVariant(appVariant)
  ? appVariant
  : "production";

export const ENV = {
  APP_VARIANT: resolvedAppVariant,
  APP_LINK: process.env.EXPO_PUBLIC_APP_LINK || "",
  LEGAL: {
    TERMS_URL: process.env.EXPO_PUBLIC_TERMS_URL || "",
    PRIVACY_URL: process.env.EXPO_PUBLIC_PRIVACY_URL || "",
    ACCOUNT_DELETION_URL: process.env.EXPO_PUBLIC_ACCOUNT_DELETION_URL || "",
  },
  BACKEND: process.env.EXPO_PUBLIC_BACKEND_URL || "",
  CDN_BASE: process.env.EXPO_PUBLIC_CDN_BASE || "",
  BACKEND_EMAIL: process.env.EXPO_PUBLIC_BACKEND_EMAIL || "",
  SUPPORT_EMAIL: process.env.EXPO_PUBLIC_SUPPORT_EMAIL || "",
  UI: {
    PRIMARY_COLOR: process.env.EXPO_PUBLIC_PRIMARY_COLOR || "25D366",
  },
  ADS: {
    ENABLED: process.env.EXPO_PUBLIC_SHOW_ADS === "true",
    BANNER_ID: process.env.EXPO_PUBLIC_BANNER_ID || "",
  },
  FEATURES: {
    REVENUECAT_ENABLED: resolvedAppVariant === "production",
  },
  KEYS: {
    REVENUECAT: process.env.EXPO_PUBLIC_REVENUECAT_API_KEY || "",
    POSTHOG: process.env.EXPO_PUBLIC_POSTHOG_KEY || "",
    CLERK_PUBLISHABLE_KEY: process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY || "",
  },
  SUPABASE: {
    URL: process.env.EXPO_PUBLIC_SUPABASE_URL || "",
    PUBLISHABLE_KEY: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "",
  },
};
