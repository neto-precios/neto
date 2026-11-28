import { describe, expect, it, vi } from "vitest";
import { createMessageRouter } from "../../src/background/message-router.ts";
import { MemoryLogger } from "../support/fake-browser.ts";

describe("message-router", () => {
  it("entrega un mensaje válido a su manejador y devuelve su respuesta", async () => {
    const logger = new MemoryLogger();
    const handler = vi.fn(async () => ({ contributionEnabled: true, noticeShownAt: null }));
    const route = createMessageRouter({ "settings.get": handler }, logger);
    const response = await route({ type: "settings.get", payload: {} });
    expect(handler).toHaveBeenCalledWith({ type: "settings.get", payload: {} });
    expect(response).toEqual({
      handled: true,
      response: { contributionEnabled: true, noticeShownAt: null },
    });
  });

  it("descarta y registra un mensaje inválido sin lanzar", async () => {
    const logger = new MemoryLogger();
    const handler = vi.fn();
    const route = createMessageRouter({ "settings.get": handler }, logger);
    const response = await route({ type: "settings.get", payload: { installationId: "x" } });
    expect(response).toEqual({ handled: false });
    expect(handler).not.toHaveBeenCalled();
    expect(logger.events()).toEqual(["message_invalid"]);
  });

  it("ignora mensajes válidos sin manejador registrado", async () => {
    const logger = new MemoryLogger();
    const route = createMessageRouter({}, logger);
    expect(await route({ type: "notice.markShown", payload: {} })).toEqual({ handled: false });
    expect(logger.events()).toEqual(["message_unhandled"]);
  });

  it("registra el fallo de un manejador sin propagarlo", async () => {
    const logger = new MemoryLogger();
    const route = createMessageRouter(
      {
        "settings.get": async () => {
          throw new Error("storage roto");
        },
      },
      logger,
    );
    expect(await route({ type: "settings.get", payload: {} })).toEqual({ handled: false });
    expect(logger.entries[0]).toMatchObject({ level: "error", event: "message_handler_failed" });
    expect(logger.entries[0]?.data).toMatchObject({
      type: "settings.get",
      message: "storage roto",
    });
  });
});
