jest.mock("react-native-mmkv", () => {
  const values = new Map<string, string | number | boolean>();

  return {
    createMMKV: () => ({
      getString: (key: string) => {
        const value = values.get(key);
        return typeof value === "string" ? value : undefined;
      },
      getNumber: (key: string) => {
        const value = values.get(key);
        return typeof value === "number" ? value : undefined;
      },
      getBoolean: (key: string) => {
        const value = values.get(key);
        return typeof value === "boolean" ? value : undefined;
      },
      set: (key: string, value: string | number | boolean) => {
        values.set(key, value);
      },
      remove: (key: string) => values.delete(key),
      getAllKeys: () => Array.from(values.keys()),
      clearAll: () => values.clear(),
    }),
  };
});
