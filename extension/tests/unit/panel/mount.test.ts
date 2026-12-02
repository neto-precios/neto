import { describe, expect, it } from "vitest";
import { mountPanel, safeRender } from "../../../src/content/panel/mount.ts";
import { loadFixture, parseHtml } from "../../support/fixtures.ts";

function loadIntoDocument(html: string): void {
  const parsed = parseHtml(html);
  document.head.innerHTML = parsed.head.innerHTML;
  document.body.innerHTML = parsed.body.innerHTML;
}

describe("mountPanel", () => {
  it("inserta el host con Shadow DOM justo después del contenedor de precio", () => {
    loadIntoDocument(loadFixture("catalog-variant-a").html);
    const container = document.querySelector(".ui-pdp-price__main-container");
    const containerBefore = container?.outerHTML;
    const { host, root } = mountPanel(document);
    expect(host.matches("div[data-neto-panel]")).toBe(true);
    expect(container?.nextElementSibling).toBe(host);
    expect(root).toBeInstanceOf(ShadowRoot);
    expect(container?.outerHTML).toBe(containerBefore);
  });

  it("no modifica ningún nodo de ML: quitar el host deja el documento igual", () => {
    loadIntoDocument(loadFixture("item-variant-a").html);
    const before = document.documentElement.outerHTML;
    const { host } = mountPanel(document);
    host.remove();
    expect(document.documentElement.outerHTML).toBe(before);
  });

  it("sin contenedor de precio se monta como panel flotante", () => {
    document.body.innerHTML = "<main><h1>Otra maquetación</h1></main>";
    const { host } = mountPanel(document);
    expect(host.parentElement).toBe(document.body);
    expect(host.dataset.netoPanel).toBe("floating");
  });

  it("reutiliza el host si ya estaba montado", () => {
    loadIntoDocument(loadFixture("catalog-variant-a").html);
    const first = mountPanel(document);
    const second = mountPanel(document);
    expect(second.host).toBe(first.host);
    expect(document.querySelectorAll("[data-neto-panel]")).toHaveLength(1);
  });
});

describe("safeRender", () => {
  it("una excepción al renderizar deja el host vacío y no se propaga (FR-005)", () => {
    loadIntoDocument(loadFixture("catalog-variant-a").html);
    const { root } = mountPanel(document);
    root.innerHTML = "<p>contenido previo</p>";
    expect(() =>
      safeRender(root, () => {
        throw new Error("boom");
      }),
    ).not.toThrow();
    expect(root.childNodes).toHaveLength(0);
  });
});
