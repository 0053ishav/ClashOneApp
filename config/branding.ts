import { ENV } from "@/config/env";

// Keep the Home screen brand mark aligned with the build-time APP_VARIANT
// resolved by app.config.ts and exposed through Expo config.
const HOME_BRANDING_ICONS = {
  development: require("../assets/images/dev-icon.png"),
  preview: require("../assets/images/icon.png"),
  production: require("../assets/images/icon.png"),
} satisfies Record<typeof ENV.APP_VARIANT, number>;

export const HOME_BRANDING_ICON = HOME_BRANDING_ICONS[ENV.APP_VARIANT];
