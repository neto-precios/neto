type Child = Node | string | null | undefined | false;

/** Crea un elemento con atributos e hijos. Solo `textContent`: nunca HTML interpolado. */
export function h(
  doc: Document,
  tag: string,
  attributes: Record<string, string> = {},
  ...children: Child[]
): HTMLElement {
  const element = doc.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    element.append(typeof child === "string" ? doc.createTextNode(child) : child);
  }
  return element;
}
