import { createElement } from "react";
import { renderBuilderWidget } from "@/utils/widget/renderBuilderWidget";
import { subscribeWidgetUpdate } from "@/utils/widget/widgetEvents";
import { requireAuthenticatedOwnerId } from "@/services/authenticatedOwnerContext";
import { SignedOutWidget } from "@/widget/SignedOutWidget";
import { requestWidgetUpdate } from "react-native-android-widget";
import { prefillAllWidgetCache } from "./prefillAllWidgetCache";
import { renderLabWidget } from "./renderLabWidget";
import { renderMultiWidget } from "./renderMultiWidget";
import { renderPetWidget } from "./renderPetWidget";
import { renderUpcomingUpgradesWidget } from "./renderUpcomingUpgradesWidget";

let timeout: ReturnType<typeof setTimeout> | null = null;

async function updateWidget() {
  try {
    let hasAuthenticatedOwner = true;
    try {
      requireAuthenticatedOwnerId();
    } catch {
      hasAuthenticatedOwner = false;
    }

    if (!hasAuthenticatedOwner) {
      const renderSignedOut = async () => createElement(SignedOutWidget);
      await requestWidgetUpdate({ widgetName: "BuilderStatusWidget", renderWidget: renderSignedOut });
      await requestWidgetUpdate({ widgetName: "MultiAccountWidget", renderWidget: renderSignedOut });
      await requestWidgetUpdate({ widgetName: "LabWidget", renderWidget: renderSignedOut });
      await requestWidgetUpdate({ widgetName: "PetWidget", renderWidget: renderSignedOut });
      await requestWidgetUpdate({ widgetName: "UpcomingUpgradesWidget", renderWidget: renderSignedOut });
      return;
    }

    await prefillAllWidgetCache();

    await requestWidgetUpdate({
      widgetName: "BuilderStatusWidget",
      renderWidget: async () => {
        return await renderBuilderWidget()
      },
    });
    await requestWidgetUpdate({
      widgetName: "MultiAccountWidget",
      renderWidget: async () => {
        return await renderMultiWidget()
      },
    });
    await requestWidgetUpdate({
      widgetName: "LabWidget",
      renderWidget: async () => {
        return await renderLabWidget();
      },
    });
    await requestWidgetUpdate({
      widgetName: "PetWidget",
      renderWidget: async () => {
        return await renderPetWidget();
      },
    });
    await requestWidgetUpdate({
      widgetName: "UpcomingUpgradesWidget",
      renderWidget: async () => {
        return await renderUpcomingUpgradesWidget(); 
      },
    });
  } catch (e) {
    console.log("Widget update failed:", e);
  }
}

function scheduleUpdate() {
  if (timeout) {
    clearTimeout(timeout);
  };

  timeout = setTimeout(() => {
    updateWidget();
    timeout = null;
  }, 400);
}


export function initWidgetManager() {
  subscribeWidgetUpdate(() => {
    scheduleUpdate();
  });
}