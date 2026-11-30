import { useAccountStore } from "@/stores/accountStore";
import {
  clearAuthenticatedOwnerId,
  setAuthenticatedOwnerId,
} from "@/services/authenticatedOwnerContext";

describe("accountStore owner isolation", () => {
  beforeEach(() => {
    clearAuthenticatedOwnerId();
    useAccountStore.getState().resetForOwner(null);
  });

  afterEach(() => {
    clearAuthenticatedOwnerId();
    useAccountStore.getState().resetForOwner(null);
  });

  it("clears private in-memory village state when the Clerk owner changes", () => {
    setAuthenticatedOwnerId("user_alpha");
    useAccountStore.getState().resetForOwner("user_alpha");
    useAccountStore.setState({
      activeTag: "#SAME",
      accounts: [{
        tag: "#SAME",
        name: "Alpha village",
        color: "#ffffff",
        townhall: 17,
        builderCount: 6,
        builderBaseBuilderCount: 2,
      }],
      profilesByTag: {
        "#SAME": { playerTag: "#SAME", playerName: "Alpha village" } as never,
      },
      lastJsonSyncMap: { "#SAME": 123 },
    });

    setAuthenticatedOwnerId("user_beta");
    useAccountStore.getState().resetForOwner("user_beta");

    expect(useAccountStore.getState()).toMatchObject({
      ownerUserId: "user_beta",
      activeTag: null,
      accounts: [],
      profilesByTag: {},
      lastJsonSyncMap: {},
      isLoadingProfile: false,
      isLoadingAccounts: false,
      isSyncing: false,
    });
  });

  it("clears private in-memory state on sign-out", () => {
    setAuthenticatedOwnerId("user_alpha");
    useAccountStore.getState().resetForOwner("user_alpha");
    useAccountStore.setState({ activeTag: "#SAME" });

    clearAuthenticatedOwnerId();
    useAccountStore.getState().resetForOwner(null);

    expect(useAccountStore.getState()).toMatchObject({
      ownerUserId: null,
      activeTag: null,
      accounts: [],
      profilesByTag: {},
      lastJsonSyncMap: {},
    });
  });
});
