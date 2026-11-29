import { useAccountStore } from "@/stores/accountStore";
import {
  assertAuthenticatedOwnerContext,
  type AuthenticatedOwnerContext,
} from "@/services/authenticatedOwnerContext";
import {
  setUpcomingWidgetCache,
  setWidgetCache,
} from "@/utils/widget/widgetCache";
import { getBuilderWidgetData } from "@/widget/getBuilderWidgetData";
import { getLabWidgetData } from "@/widget/getLabWidgetData";
import { getPetWidgetData } from "@/widget/getPetWidgetData";
import { getUpcomingUpgradesWidgetData } from "@/widget/getUpcomingUpgradesWidgetData";
import { resolveWidgetEntityIcon } from "../icons/resolveWidgetEntityIcon";

export async function prefillAllWidgetCache(
  ownerContext: AuthenticatedOwnerContext,
): Promise<void> {
  assertAuthenticatedOwnerContext(ownerContext);
  const { accounts, ownerUserId } = useAccountStore.getState();
  if (ownerUserId !== ownerContext.ownerUserId) {
    throw new Error("AUTHENTICATED_OWNER_CHANGED");
  }

  for (const acc of accounts) {
    try {
      const data = await getBuilderWidgetData(acc.tag);
      assertAuthenticatedOwnerContext(ownerContext);

      setWidgetCache(acc.tag, "builder", {
        ...data,
        cachedAt: Date.now(),
      });
    } catch (error) {
      if (error instanceof Error && error.message === "AUTHENTICATED_OWNER_CHANGED") throw error;
      console.log("Builder Prefill cache failed: ", acc.tag);
    }

    try {
      const labData = await getLabWidgetData(acc.tag);
      assertAuthenticatedOwnerContext(ownerContext);

      setWidgetCache(acc.tag, "lab", {
        ...labData,
        cachedAt: Date.now(),
      });
    } catch (error) {
      if (error instanceof Error && error.message === "AUTHENTICATED_OWNER_CHANGED") throw error;
      console.log("Lab Prefill cache failed: ", acc.tag);
    }

    try {
      const petData = await getPetWidgetData(acc.tag);
      assertAuthenticatedOwnerContext(ownerContext);

      setWidgetCache(acc.tag, "pet", {
        ...petData,
        cachedAt: Date.now(),
      });
    } catch (error) {
      if (error instanceof Error && error.message === "AUTHENTICATED_OWNER_CHANGED") throw error;
      console.log("Pet Prefill cache failed: ", acc.tag);
    }
  }

  try {
    const rows = await getUpcomingUpgradesWidgetData();
    assertAuthenticatedOwnerContext(ownerContext);

    const rowsWithIcons = await Promise.all(
      rows.map(async (row) => ({
        ...row,
        icon: row.dataId
          ? ((await resolveWidgetEntityIcon(row.dataId, {
              isCrafted: row.isCrafted,
              moduleId: row.moduleId,
              craftedModuleLevels: row.craftedModuleLevels,
            })) ?? undefined)
          : undefined,
      })),
    );
    assertAuthenticatedOwnerContext(ownerContext);
    setUpcomingWidgetCache({
      rows: rowsWithIcons,
      cachedAt: Date.now(),
    });
  } catch (error) {
    if (error instanceof Error && error.message === "AUTHENTICATED_OWNER_CHANGED") throw error;
    console.log("Upcoming cache prefill failed");
  }
}
