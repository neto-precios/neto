import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPageWatcher } from "../../src/content/page-watcher.ts";

describe("page-watcher", () => {
  let href: string;
  let visibility: DocumentVisibilityState;
  const location = {
    get href() {
      return href;
    },
  };

  beforeEach(() => {
    vi.useFakeTimers();
    href = "https://www.mercadolibre.com.mx/x/p/MLM51032045";
    visibility = "visible";
    document.body.innerHTML =
      '<div class="ui-pdp-price__main-container"><span id="p">7,099</span></div>';
  });

  afterEach(() => vi.useRealTimers());

  function start() {
    const onChange = vi.fn();
    const watcher = createPageWatcher({
      window,
      document,
      location,
      isVisible: () => visibility === "visible",
      onChange,
    });
    watcher.start();
    return { watcher, onChange };
  }

  it("detecta el cambio de URL por sondeo cada 500 ms", () => {
    const { onChange } = start();
    href = "https://www.mercadolibre.com.mx/x/p/MLM47112282?picker=true";
    vi.advanceTimersByTime(499);
    expect(onChange).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onChange).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2000);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("si ML vuelve a renderizar y saca el panel del documento, avisa para montarlo otra vez", () => {
    let detached = false;
    const onChange = vi.fn(() => {
      detached = false; // el content script vuelve a montar el panel
    });
    createPageWatcher({
      window,
      document,
      location,
      isVisible: () => visibility === "visible",
      isPanelDetached: () => detached,
      onChange,
    }).start();
    vi.advanceTimersByTime(1000);
    expect(onChange).not.toHaveBeenCalled();
    detached = true;
    vi.advanceTimersByTime(500);
    expect(onChange).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2000);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("no sondea con la pestaña oculta", () => {
    const { onChange } = start();
    visibility = "hidden";
    href = "https://www.mercadolibre.com.mx/x/p/MLM2";
    vi.advanceTimersByTime(5000);
    expect(onChange).not.toHaveBeenCalled();
    visibility = "visible";
    vi.advanceTimersByTime(500);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("reacciona a popstate", () => {
    const { onChange } = start();
    href = "https://www.mercadolibre.com.mx/x/p/MLM3";
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("reacciona a mutaciones en el contenedor del precio (agrupadas)", async () => {
    const { onChange } = start();
    const price = document.getElementById("p");
    if (price) price.textContent = "8,749";
    await vi.advanceTimersByTimeAsync(0);
    if (price) price.textContent = "8,750";
    await vi.advanceTimersByTimeAsync(300);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("vuelve a observar el contenedor del precio si la página lo sustituye", async () => {
    const { onChange } = start();
    href = "https://www.mercadolibre.com.mx/x/p/MLM5";
    document.body.innerHTML =
      '<div class="ui-pdp-price__main-container"><span id="p">1</span></div>';
    vi.advanceTimersByTime(500);
    expect(onChange).toHaveBeenCalledTimes(1);
    const price = document.getElementById("p");
    if (price) price.textContent = "2";
    await vi.advanceTimersByTimeAsync(300);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("stop deja de observar", () => {
    const { watcher, onChange } = start();
    watcher.stop();
    href = "https://www.mercadolibre.com.mx/x/p/MLM4";
    vi.advanceTimersByTime(2000);
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(onChange).not.toHaveBeenCalled();
  });
});
