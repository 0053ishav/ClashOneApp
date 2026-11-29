jest.mock("@/services/authenticatedOwnerContext", () => ({
  requireAuthenticatedOwnerId: jest.fn(),
}));

jest.mock("@/db/initDatabase", () => ({
  initDatabase: jest.fn(),
}));

jest.mock("@/services/cdnEntities", () => ({
  hydrateEntities: jest.fn(),
}));

jest.mock("@/services/accountService", () => ({
  getAccounts: jest.fn(),
}));

jest.mock("@/storage/activeAccount", () => ({
  getActiveAccount: jest.fn(),
}));

jest.mock("@/storage/widgetPrefs", () => ({
  getWidgetPrefs: jest.fn(),
}));

jest.mock("@/utils/widget/renderBuilderWidget", () => ({
  renderBuilderWidget: jest.fn(),
}));

jest.mock("@/utils/widget/renderMultiWidget", () => ({
  renderMultiWidget: jest.fn(),
}));

jest.mock("@/utils/widget/widgetCache", () => ({
  getWidgetCache: jest.fn(),
}));

jest.mock("@/utils/widget/widgetFreshness", () => ({
  isWidgetCacheStale: jest.fn(),
}));

jest.mock("@/widget/SignedOutWidget", () => ({
  SignedOutWidget: () => null,
}));

jest.mock("@/widget/BuilderStatusWidget", () => ({
  BuilderStatusWidget: () => null,
}));

jest.mock("@/widget/LabStatusWidget", () => ({
  LabStatusWidget: () => null,
}));

jest.mock("@/widget/PetStatusWidget", () => ({
  PetStatusWidget: () => null,
}));

import { initDatabase } from "@/db/initDatabase";
import { hydrateEntities } from "@/services/cdnEntities";
import { requireAuthenticatedOwnerId } from "@/services/authenticatedOwnerContext";
import { widgetTaskHandler } from "@/widget/widgetTaskHandler";

describe("widgetTaskHandler authentication boundary", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (requireAuthenticatedOwnerId as jest.Mock).mockImplementation(() => {
      throw new Error("AUTHENTICATED_OWNER_REQUIRED");
    });
  });

  it("does not initialize SQLite or hydrate private data for a headless update", async () => {
    const renderWidget = jest.fn();

    await widgetTaskHandler({
      widgetAction: "WIDGET_UPDATE",
      widgetInfo: { widgetName: "BuilderStatusWidget" },
      renderWidget,
    } as never);

    expect(initDatabase).not.toHaveBeenCalled();
    expect(hydrateEntities).not.toHaveBeenCalled();
    expect(renderWidget).not.toHaveBeenCalled();
  });

  it("renders a signed-out placeholder when a widget is added without an owner", async () => {
    const renderWidget = jest.fn();

    await widgetTaskHandler({
      widgetAction: "WIDGET_ADDED",
      widgetInfo: { widgetName: "BuilderStatusWidget" },
      renderWidget,
    } as never);

    expect(initDatabase).not.toHaveBeenCalled();
    expect(hydrateEntities).not.toHaveBeenCalled();
    expect(renderWidget).toHaveBeenCalledTimes(1);
  });
});
