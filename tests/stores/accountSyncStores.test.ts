import { useAuthStore } from "@/stores/authStore";
import { useSyncStore } from "@/stores/syncStore";

describe("account and sync UI stores", () => {
  beforeEach(() => {
    useAuthStore.setState({
      status: "signed_out",
      user: null,
      isLoading: false,
      error: null,
    });
    useSyncStore.setState({
      status: "offline",
      lastSyncedAt: null,
      pendingChanges: 0,
      autoSync: true,
      wifiOnly: false,
      villages: [],
      conflict: null,
      error: null,
    });
  });

  it("starts signed out without blocking local app access", () => {
    expect(useAuthStore.getState().status).toBe("signed_out");
    expect(useAuthStore.getState().user).toBeNull();
  });

  it("reports unavailable auth wiring instead of pretending sign-in succeeded", async () => {
    await expect(useAuthStore.getState().signInWithGoogle()).rejects.toThrow(
      "Account services aren't connected yet.",
    );
    expect(useAuthStore.getState().error).toContain("aren't connected yet");
    expect(useAuthStore.getState().isLoading).toBe(false);
  });

  it("keeps sync preferences local and independently configurable", () => {
    useSyncStore.getState().setAutoSync(false);
    useSyncStore.getState().setWifiOnly(true);
    expect(useSyncStore.getState().autoSync).toBe(false);
    expect(useSyncStore.getState().wifiOnly).toBe(true);
  });

  it("does not claim a sync succeeded when provider wiring is absent", async () => {
    await useSyncStore.getState().syncNow();
    expect(useSyncStore.getState().status).toBe("error");
    expect(useSyncStore.getState().error).toContain("Cloud sync isn't connected yet");
  });

  it("does not silently overwrite data when conflict resolution is not wired", async () => {
    await useSyncStore.getState().resolveConflict("cloud");
    expect(useSyncStore.getState().error).toContain("No local data was changed");
  });
});
