import { createElement } from "react";
import { renderBuilderWidget } from "@/utils/widget/renderBuilderWidget";
import { subscribeWidgetUpdate } from "@/utils/widget/widgetEvents";
import {
  assertAuthenticatedOwnerContext,
  captureAuthenticatedOwnerContext,
  type AuthenticatedOwnerContext,
} from "@/services/authenticatedOwnerContext";
import { SignedOutWidget } from "@/widget/SignedOutWidget";
import { requestWidgetUpdate } from "react-native-android-widget";
import { prefillAllWidgetCache } from "./prefillAllWidgetCache";
import { renderLabWidget } from "./renderLabWidget";
import { renderMultiWidget } from "./renderMultiWidget";
import { renderPetWidget } from "./renderPetWidget";
import { renderUpcomingUpgradesWidget } from "./renderUpcomingUpgradesWidget";

let timeout: ReturnType<typeof setTimeout> | null = null;

async function renderForOwner<T>(
  ownerContext: AuthenticatedOwnerContext,
  render: () => Promise<T>,
): Promise<T> {
  assertAuthenticatedOwnerContext(ownerContext);
  const result = await render();
  assertAuthenticatedOwnerContext(ownerContext);
  return result;
}

async function updateWidget() {
  let ownerContext: AuthenticatedOwnerContext;
  try {
    ownerContext = captureAuthenticatedOwnerContext();
  } catch {
    const renderSignedOut = async () => createElement(SignedOutWidget);
    await requestWidgetUpdate({ widgetName: "BuilderStatusWidget", renderWidget: renderSignedOut });
    await requestWidgetUpdate({ widgetName: "MultiAccountWidget", renderWidget: renderSignedOut });
    await requestWidgetUpdate({ widgetName: "LabWidget", renderWidget: renderSignedOut });
    await requestWidgetUpdate({ widgetName: "PetWidget", renderWidget: renderSignedOut });
    await requestWidgetUpdate({ widgetName: "UpcomingUpgradesWidget", renderWidget: renderSignedOut });
    return;
  }

  try {
    await prefillAllWidgetCache(ownerContext);
    assertAuthenticatedOwnerContext(ownerContext);

    await requestWidgetUpdate({
      widgetName: "BuilderStatusWidget",
      renderWidget: () => renderForOwner(ownerContext, renderBuilderWidget),
    });
    assertAuthenticatedOwnerContext(ownerContext);
    await requestWidgetUpdate({
      widgetName: "MultiAccountWidget",
      renderWidget: () => renderForOwner(ownerContext, renderMultiWidget),
    });
    assertAuthenticatedOwnerContext(ownerContext);
    await requestWidgetUpdate({
      widgetName: "LabWidget",
      renderWidget: () => renderForOwner(ownerContext, renderLabWidget),
    });
    assertAuthenticatedOwnerContext(ownerContext);
    await requestWidgetUpdate({
      widgetName: "PetWidget",
      renderWidget: () => renderForOwner(ownerContext, renderPetWidget),
    });
    assertAuthenticatedOwnerContext(ownerContext);
    await requestWidgetUpdate({
      widgetName: "UpcomingUpgradesWidget",
      renderWidget: () => renderForOwner(ownerContext, renderUpcomingUpgradesWidget),
    });
  } catch (error) {
    if (error instanceof Error && error.message === "AUTHENTICATED_OWNER_CHANGED") {
      return;
    }
    console.log("Widget update failed:", error);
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