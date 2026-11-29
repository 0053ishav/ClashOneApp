import { STORAGE_KEYS } from "@/storage//keys";
import { storage } from "@/storage//mmkv";
import { requireAuthenticatedOwnerId } from "@/services/authenticatedOwnerContext";

export type WidgetPrefs = {
    selectedAccountTag: string | null;
}

const getWidgetPrefsKey = () => `${STORAGE_KEYS.WIDGET_PREFS}_${requireAuthenticatedOwnerId()}`;

export function saveWidgetPrefs(prefs: WidgetPrefs) {
    storage.set(getWidgetPrefsKey(), JSON.stringify(prefs));
}

export function getWidgetPrefs(): WidgetPrefs {
    const raw = storage.getString(getWidgetPrefsKey());

    if (!raw) {
        return {
            selectedAccountTag: null,
        };
    }

    try {
        return JSON.parse(raw);
    } catch {
        return {
            selectedAccountTag: null,
        };
    }
}