// Detecta cambios de variante sin recarga (R7): ML cambia la URL con history.pushState, que no
// emite eventos, así que se sondea `location.href` (solo con la pestaña visible), se escucha
// `popstate` y se observan mutaciones en el contenedor del precio.

export const POLL_MS = 500;
export const MUTATION_DEBOUNCE_MS = 300;
const PRICE_CONTAINER = ".ui-pdp-price__main-container";

export interface PageWatcherDeps {
  window: Window;
  document: Document;
  location: { readonly href: string };
  isVisible: () => boolean;
  /** True si el panel se montó y ML lo sacó del documento al volver a renderizar su bloque. */
  isPanelDetached?: () => boolean;
  onChange: () => void;
}

export function createPageWatcher(deps: PageWatcherDeps) {
  let lastHref = deps.location.href;
  let poll: ReturnType<typeof setInterval> | undefined;
  let debounce: ReturnType<typeof setTimeout> | undefined;
  let observer: MutationObserver | undefined;

  function changed(): void {
    observePriceContainer(); // el contenedor pudo haberse sustituido
    deps.onChange();
  }

  function checkHref(): void {
    if (deps.location.href === lastHref) return;
    lastHref = deps.location.href;
    changed();
  }

  const onPopState = () => checkHref();

  function onMutation(): void {
    clearTimeout(debounce);
    debounce = setTimeout(changed, MUTATION_DEBOUNCE_MS);
  }

  function start(): void {
    poll = setInterval(() => {
      if (!deps.isVisible()) return;
      if (deps.isPanelDetached?.()) {
        // ML sustituyó el bloque donde estaba el panel (y con él el contenedor observado).
        changed();
        return;
      }
      checkHref();
    }, POLL_MS);
    deps.window.addEventListener("popstate", onPopState);
    observePriceContainer();
  }

  function observePriceContainer(): void {
    observer?.disconnect();
    const container = deps.document.querySelector(PRICE_CONTAINER);
    if (!container) return;
    observer = new MutationObserver(onMutation);
    observer.observe(container, { childList: true, subtree: true, characterData: true });
  }

  function stop(): void {
    clearInterval(poll);
    clearTimeout(debounce);
    observer?.disconnect();
    deps.window.removeEventListener("popstate", onPopState);
  }

  return { start, stop };
}
