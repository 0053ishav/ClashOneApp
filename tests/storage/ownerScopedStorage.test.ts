import { clearAuthenticatedOwnerId, setAuthenticatedOwnerId } from "@/services/authenticatedOwnerContext";
import { getActiveAccount, setActiveAccount } from "@/storage/activeAccount";
import { getLastJsonSync, setLastJsonSync } from "@/storage/jsonSyncStorage";
import { getPlayerProfile, savePlayerProfile } from "@/storage/playerProfile";
import { getWidgetPrefs, saveWidgetPrefs } from "@/storage/widgetPrefs";
import { getNotificationsEnabled, setNotificationsEnabled } from "@/storage/notificationConfig";
import { getGoblinBannerDismissedUntil, setGoblinBannerDismissedUntil } from "@/storage/goblinStorage";
import { shouldShowHammerJamBanner, setHammerJamBannerDismissedUntil } from "@/storage/hammerJamStorage";
import { getFeatureVote, setFeatureVote } from "@/storage/notesStorage";
import { storage } from "@/storage/mmkv";

describe("owner-scoped local preferences", () => {
  beforeEach(() => {
    clearAuthenticatedOwnerId();
    storage.clearAll();
  });

  afterEach(() => clearAuthenticatedOwnerId());

  it("isolates banner dismissals and feature votes between owners", () => {
    const eventEndsAt = new Date(Date.now() + 60_000).toISOString();
    setAuthenticatedOwnerId("user_alpha");
    setGoblinBannerDismissedUntil(123);
    setHammerJamBannerDismissedUntil(eventEndsAt);
    setFeatureVote("upgrade_planner", "like");

    setAuthenticatedOwnerId("user_beta");
    expect(getGoblinBannerDismissedUntil()).toBeNull();
    expect(shouldShowHammerJamBanner(eventEndsAt)).toBe(true);
    expect(getFeatureVote("upgrade_planner")).toBeNull();

    setAuthenticatedOwnerId("user_alpha");
    expect(getGoblinBannerDismissedUntil()).toBe(123);
    expect(shouldShowHammerJamBanner(eventEndsAt)).toBe(false);
    expect(getFeatureVote("upgrade_planner")).toBe("like");
  });

  it("keeps active village, profile, widget preference, and sync timestamp isolated for the same player tag", () => {
    setAuthenticatedOwnerId("user_alpha");
    setActiveAccount("#SAME");
    saveWidgetPrefs({ selectedAccountTag: "#SAME" });
    setLastJsonSync("#SAME", 111);
    setNotificationsEnabled(false);
    savePlayerProfile("#SAME", {
      playerTag: "#SAME",
      playerName: "Alpha village",
    } as never);

    setAuthenticatedOwnerId("user_beta");

    expect(getActiveAccount()).toBeUndefined();
    expect(getWidgetPrefs()).toEqual({ selectedAccountTag: null });
    expect(getLastJsonSync("#SAME")).toBeUndefined();
    expect(getNotificationsEnabled()).toBe(true);
    expect(getPlayerProfile("#SAME").playerName).toBe("Chief");

    setActiveAccount("#SAME");
    saveWidgetPrefs({ selectedAccountTag: "#SAME" });
    setLastJsonSync("#SAME", 222);
    setNotificationsEnabled(false);
    savePlayerProfile("#SAME", {
      playerTag: "#SAME",
      playerName: "Beta village",
    } as never);

    setAuthenticatedOwnerId("user_alpha");
    expect(getActiveAccount()).toBe("#SAME");
    expect(getWidgetPrefs()).toEqual({ selectedAccountTag: "#SAME" });
    expect(getLastJsonSync("#SAME")).toBe(111);
    expect(getNotificationsEnabled()).toBe(false);
    expect(getPlayerProfile("#SAME").playerName).toBe("Alpha village");

    setAuthenticatedOwnerId("user_beta");
    expect(getLastJsonSync("#SAME")).toBe(222);
    expect(getPlayerProfile("#SAME").playerName).toBe("Beta village");
  });
});
