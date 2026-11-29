import { clearAuthenticatedOwnerId, setAuthenticatedOwnerId } from "@/services/authenticatedOwnerContext";
import { getActiveAccount, setActiveAccount } from "@/storage/activeAccount";
import { getLastJsonSync, setLastJsonSync } from "@/storage/jsonSyncStorage";
import { getPlayerProfile, savePlayerProfile } from "@/storage/playerProfile";
import { getWidgetPrefs, saveWidgetPrefs } from "@/storage/widgetPrefs";
import { storage } from "@/storage/mmkv";

describe("owner-scoped local preferences", () => {
  beforeEach(() => {
    clearAuthenticatedOwnerId();
    storage.clearAll();
  });

  afterEach(() => clearAuthenticatedOwnerId());

  it("keeps active village, profile, widget preference, and sync timestamp isolated for the same player tag", () => {
    setAuthenticatedOwnerId("user_alpha");
    setActiveAccount("#SAME");
    saveWidgetPrefs({ selectedAccountTag: "#SAME" });
    setLastJsonSync("#SAME", 111);
    savePlayerProfile("#SAME", {
      playerTag: "#SAME",
      playerName: "Alpha village",
    } as never);

    setAuthenticatedOwnerId("user_beta");

    expect(getActiveAccount()).toBeUndefined();
    expect(getWidgetPrefs()).toEqual({ selectedAccountTag: null });
    expect(getLastJsonSync("#SAME")).toBeUndefined();
    expect(getPlayerProfile("#SAME").playerName).toBe("Chief");

    setActiveAccount("#SAME");
    saveWidgetPrefs({ selectedAccountTag: "#SAME" });
    setLastJsonSync("#SAME", 222);
    savePlayerProfile("#SAME", {
      playerTag: "#SAME",
      playerName: "Beta village",
    } as never);

    setAuthenticatedOwnerId("user_alpha");
    expect(getActiveAccount()).toBe("#SAME");
    expect(getWidgetPrefs()).toEqual({ selectedAccountTag: "#SAME" });
    expect(getLastJsonSync("#SAME")).toBe(111);
    expect(getPlayerProfile("#SAME").playerName).toBe("Alpha village");

    setAuthenticatedOwnerId("user_beta");
    expect(getLastJsonSync("#SAME")).toBe(222);
    expect(getPlayerProfile("#SAME").playerName).toBe("Beta village");
  });
});
