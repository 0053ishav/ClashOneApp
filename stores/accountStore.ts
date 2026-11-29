import { Account, deleteAccount, getAccounts, replaceImportedVillageSnapshot } from "@/services/accountService";
import { switchAccountService } from "@/services/accountSwitchService";
import { clearActiveAccount, getActiveAccount } from "@/storage/activeAccount";
import { deleteLastJsonSync, getLastJsonSync, setLastJsonSync } from "@/storage/jsonSyncStorage";
import { deletePlayerProfile, getPlayerProfile } from "@/storage/playerProfile";
import { getWidgetPrefs, saveWidgetPrefs } from "@/storage/widgetPrefs";
import { deleteWidgetCaches } from "@/utils/widget/widgetCache";
import { PlayerProfile } from "@/types/player";
import { BuildingProgressRecord, EntityRecord, Upgrade } from "@/types/upgrade";
import { create } from "zustand";
import { requireAuthenticatedOwnerId } from "@/services/authenticatedOwnerContext";

type AccountState = {
  ownerUserId: string | null;
  resetForOwner: (ownerUserId: string | null) => void;
  activeTag: string | null;
  accounts: Account[];
  profilesByTag: Record<
    string,
    PlayerProfile
  >;
  isLoadingProfile: boolean;
  isLoadingAccounts: boolean;
  widgetPrefs: {
    selectedAccountTag: string | null;
  };
  lastJsonSyncMap: Record<string, number>;
  isSyncing: boolean;

  setWidgetAccount: (tag: string) => void;
  loadLastSync: () => void;
  setLastSync: (tag: string, time: number) => void;
  clearLastSync: (tag: string) => void;
  loadAccounts: () => Promise<void>;
  loadActiveAccount: () => Promise<void>;
  switchAccount: (tag: string) => Promise<void>;
  removeAccount: (tag: string) => Promise<void>;

  setProfile: (
    tag: string,
    profile: PlayerProfile,
  ) => void;

  getProfile: (
    tag: string,
  ) => PlayerProfile | null;

  importJsonData: (
    tag: string,
    upgrades: Upgrade[],
    entities: EntityRecord[],
    buildingProgress?: BuildingProgressRecord[],
  ) => Promise<void>;
};

export const useAccountStore = create<AccountState>((set) => ({
  ownerUserId: null,
  resetForOwner: (ownerUserId) => {
    const widgetPrefs = ownerUserId ? getWidgetPrefs() : { selectedAccountTag: null };
    set({
      ownerUserId,
      activeTag: null,
      accounts: [],
      profilesByTag: {},
      isLoadingProfile: false,
      isLoadingAccounts: false,
      widgetPrefs,
      lastJsonSyncMap: {},
      isSyncing: false,
    });
  },
  activeTag: null,
  accounts: [],
  profilesByTag: {},

  isLoadingProfile: false,
  isLoadingAccounts: false,

  widgetPrefs: { selectedAccountTag: null },

  lastJsonSyncMap: {},
  isSyncing: false,

  setProfile: (
    tag,
    profile,
  ) => {
    const ownerUserId = requireAuthenticatedOwnerId();
    set((state) => {
      if (state.ownerUserId !== ownerUserId) return state;
      return {
        profilesByTag: {
          ...state.profilesByTag,
          [tag]: profile,
        },
      };
    });
  },

  getProfile: (tag: string): PlayerProfile | null => {
    const ownerUserId = requireAuthenticatedOwnerId();
    const state = useAccountStore.getState();
    if (state.ownerUserId !== ownerUserId) return null;

    return (
      state.profilesByTag[
      tag
      ] ?? null
    );
  },

  setWidgetAccount: (tag) => {
    const ownerUserId = requireAuthenticatedOwnerId();
    set((state) => {
      if (state.ownerUserId !== ownerUserId) return state;
      const exists = state.accounts.some(a => a.tag === tag);

      const updated = {
        selectedAccountTag: exists ? tag : null,
      };

      saveWidgetPrefs(updated);

      return {
        widgetPrefs: updated,
      }
    });
  },

  loadLastSync: () => {
    const ownerUserId = requireAuthenticatedOwnerId();
    if (useAccountStore.getState().ownerUserId !== ownerUserId) return;
    const tag = getActiveAccount();

    if (!tag) return;

    const time = getLastJsonSync(tag);

    if (!tag || !time) return;

    set((state) => ({
      lastJsonSyncMap: {
        ...state.lastJsonSyncMap,
        [tag]: time,
      },
    }));
  },

  setLastSync: (tag, time) => {
    const ownerUserId = requireAuthenticatedOwnerId();
    set((state) => {
      if (state.ownerUserId !== ownerUserId) return state;
      return {
        lastJsonSyncMap: {
          ...state.lastJsonSyncMap,
          [tag]: time,
        },
      };
    });
  },

  clearLastSync: (tag) => {
    const ownerUserId = requireAuthenticatedOwnerId();
    if (useAccountStore.getState().ownerUserId !== ownerUserId) return;
    deleteLastJsonSync(tag);
    set((state) => {
      if (state.ownerUserId !== ownerUserId) return state;
      const lastJsonSyncMap = { ...state.lastJsonSyncMap };
      delete lastJsonSyncMap[tag];
      return { lastJsonSyncMap };
    });
  },

  loadAccounts: async () => {
    const ownerUserId = requireAuthenticatedOwnerId();
    if (useAccountStore.getState().ownerUserId !== ownerUserId) return;
    set({ isLoadingAccounts: true });

    try {
      const list = await getAccounts();
      if (useAccountStore.getState().ownerUserId !== ownerUserId) return;

      const profilesByTag:
        Record<
          string,
          PlayerProfile
        > = {};


      /**
       * OVERLOADS MEMORY
       * For loop
       * is okay for:
       * 2 accounts
       * 5 accounts
       * but bad long term.
       * Not critical now though.
       * Keep it for MVP.
       * 
       */
      for (const acc of list) {
        const profile = getPlayerProfile(acc.tag);
        if (profile?.playerTag) {
          profilesByTag[acc.tag] = profile;
        }
      }

      set((state) => {
        const exists = list.some(
          (a) => a.tag === state.widgetPrefs.selectedAccountTag
        );

        let updatedPrefs = state.widgetPrefs;

        if (!exists) {
          updatedPrefs = { selectedAccountTag: null };
          saveWidgetPrefs(updatedPrefs);
        }

        return {
          accounts: list,
          profilesByTag,
          widgetPrefs: updatedPrefs,
        };
      });
    } catch (e) {
      console.error("loadAccounts error:", e);
      throw e;
    } finally {
      if (useAccountStore.getState().ownerUserId === ownerUserId) {
        set({ isLoadingAccounts: false });
      }
    }
  },

  // 🔹 Load active account + profile
  loadActiveAccount: async () => {
    const ownerUserId = requireAuthenticatedOwnerId();
    if (useAccountStore.getState().ownerUserId !== ownerUserId) return;
    set({ isLoadingProfile: true });

    try {
      const tag = getActiveAccount();
      const profile = tag
        ? getPlayerProfile(tag)
        : null;
      const time = tag ? getLastJsonSync(tag) : null;
      if (useAccountStore.getState().ownerUserId !== ownerUserId) return;

      set((state) => ({
        activeTag: tag ?? null,
        profilesByTag:
          profile && tag
            ? {
              ...state.profilesByTag,
              [tag]: profile,
            }
            : state.profilesByTag,
        lastJsonSyncMap: time && tag
          ? {
            ...state.lastJsonSyncMap,
            [tag]: time,
          }
          : state.lastJsonSyncMap,
      }));

    } catch (e) {
      console.error("loadActiveAccount error:", e);
      throw e;
    } finally {
      if (useAccountStore.getState().ownerUserId === ownerUserId) {
        set({ isLoadingProfile: false });
      }
    }
  },

  // 🔹 Switch account
  switchAccount: async (tag: string) => {
    const ownerUserId = requireAuthenticatedOwnerId();
    if (useAccountStore.getState().ownerUserId !== ownerUserId) return;
    const current = useAccountStore.getState().activeTag;
    if (!tag) return;
    if (current === tag) return;

    set({ isLoadingProfile: true });

    try {
      await switchAccountService(tag);
      if (useAccountStore.getState().ownerUserId !== ownerUserId) return;

      const profile =
        getPlayerProfile(tag);

      const time = getLastJsonSync(tag);

      set((state) => ({
        activeTag: tag,
        profilesByTag:
          profile
            ? {
              ...state.profilesByTag,
              [tag]: profile,
            }
            : state.profilesByTag,

        lastJsonSyncMap:
          time
            ? {
              ...state.lastJsonSyncMap,
              [tag]: time,
            }
            : state.lastJsonSyncMap
      }));
    } catch (e) {
      console.error("switchAccount error:", e);
    } finally {
      if (useAccountStore.getState().ownerUserId === ownerUserId) {
        set({ isLoadingProfile: false });
      }
    }
  },

  removeAccount: async (tag: string) => {
    const ownerUserId = requireAuthenticatedOwnerId();
    if (useAccountStore.getState().ownerUserId !== ownerUserId) return;
    if (!tag.trim()) throw new Error("INVALID_ACCOUNT_TAG");

    set({ isLoadingProfile: true });

    try {
      const activeTagBeforeRemoval =
        useAccountStore.getState().activeTag ?? getActiveAccount() ?? null;
      const removingActiveAccount = activeTagBeforeRemoval === tag;

      await deleteAccount(tag);
      if (useAccountStore.getState().ownerUserId !== ownerUserId) return;

      // Clean account-scoped persistent state after the database delete succeeds.
      deletePlayerProfile(tag);
      deleteLastJsonSync(tag);
      deleteWidgetCaches(tag);

      const list = await getAccounts();
      if (useAccountStore.getState().ownerUserId !== ownerUserId) return;
      const nextActiveTag = removingActiveAccount
        ? (list[0]?.tag ?? null)
        : activeTagBeforeRemoval;

      if (removingActiveAccount && nextActiveTag) {
        await switchAccountService(nextActiveTag);
        if (useAccountStore.getState().ownerUserId !== ownerUserId) return;
      } else if (removingActiveAccount) {
        clearActiveAccount();
      }

      set((state) => {
        const updatedProfiles = { ...state.profilesByTag };
        delete updatedProfiles[tag];

        const updatedLastSyncMap = { ...state.lastJsonSyncMap };
        delete updatedLastSyncMap[tag];

        const selectedWidgetAccountRemoved =
          state.widgetPrefs.selectedAccountTag === tag;
        const updatedPrefs = selectedWidgetAccountRemoved
          ? { selectedAccountTag: null }
          : state.widgetPrefs;

        if (selectedWidgetAccountRemoved) saveWidgetPrefs(updatedPrefs);

        return {
          accounts: list,
          widgetPrefs: updatedPrefs,
          activeTag: nextActiveTag,
          profilesByTag: updatedProfiles,
          lastJsonSyncMap: updatedLastSyncMap,
        };
      });
    } catch (error) {
      console.error("deleteAccount error:", error);
      throw error;
    } finally {
      if (useAccountStore.getState().ownerUserId === ownerUserId) {
        set({ isLoadingProfile: false });
      }
    }
  },

  importJsonData: async (tag, upgrades, entities, buildingProgress) => {
    const ownerUserId = requireAuthenticatedOwnerId();
    if (useAccountStore.getState().ownerUserId !== ownerUserId) return;
    set({ isSyncing: true });

    if (!tag) {
      throw new Error("importJsonData: tag is undefined");
    }

    try {
      await replaceImportedVillageSnapshot(tag, upgrades, entities, buildingProgress);
      if (useAccountStore.getState().ownerUserId !== ownerUserId) return;

      const { switchAccount, loadAccounts, setLastSync } = useAccountStore.getState();
      await loadAccounts();

      await switchAccount(tag);
      if (useAccountStore.getState().ownerUserId !== ownerUserId) return;
      const now = Date.now();
      setLastJsonSync(tag, now);
      setLastSync(tag, now);

      set((state) => ({
        lastJsonSyncMap: {
          ...state.lastJsonSyncMap,
          [tag]: now,
        },
      }));
      console.log(
        "📦 ENTITIES CREATED",
        tag,
        entities.map((e) => ({
          type: e.type,
          dataId: e.dataId,
          level: e.level,
        })),
      );
      console.log(
        "📦 Upgrades CREATED",
        tag,
        upgrades.map((e) => ({
          type: e.type,
          dataId: e.dataId,
          hasHelper: e.hasHelper,
          helperAppliedSeconds: e.helperAppliedSeconds,
        })),
      );
    } catch (e) {
      console.error("importJsonData error:", e);
      throw e;
    } finally {
      if (useAccountStore.getState().ownerUserId === ownerUserId) {
        set({ isSyncing: false });
      }
    }
  },

}));