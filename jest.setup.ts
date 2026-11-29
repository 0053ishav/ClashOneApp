jest.mock("react-native-mmkv", () => {
  const values = new Map<string, string | number | boolean>();
  const storage = {
    getString: jest.fn((key: string) => {
      const value = values.get(key);
      return typeof value === "string" ? value : undefined;
    }),
    getNumber: jest.fn((key: string) => {
      const value = values.get(key);
      return typeof value === "number" ? value : undefined;
    }),
    getBoolean: jest.fn((key: string) => {
      const value = values.get(key);
      return typeof value === "boolean" ? value : undefined;
    }),
    set: jest.fn((key: string, value: string | number | boolean) => {
      values.set(key, value);
    }),
    remove: jest.fn((key: string) => values.delete(key)),
    getAllKeys: jest.fn(() => Array.from(values.keys())),
    clearAll: jest.fn(() => values.clear()),
    __values: values,
  };

  return {
    createMMKV: () => storage,
  };
});

import { setAuthenticatedOwnerId } from "@/services/authenticatedOwnerContext";

// Existing service tests exercise authenticated local persistence by default.
// The dedicated owner-context suite explicitly clears this fixture when testing
// the fail-closed state.
beforeEach(() => {
  setAuthenticatedOwnerId("jest-test-owner");
});
