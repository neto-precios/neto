import type { Watch } from "@neto/shared";
import { formatDate, formatMoney } from "../format.ts";
import { getSettings, setContribution } from "./settings-client.ts";

// Opciones: interruptor de contribución y lista de seguimientos con su último precio (FR-018).

const listWatches = (): Promise<Watch[]> =>
  chrome.runtime.sendMessage({ type: "watch.list", payload: {} });
const removeWatch = (variantId: string) =>
  chrome.runtime.sendMessage({ type: "watch.remove", payload: { variantId } });

function cell(text: string): HTMLTableCellElement {
  const td = document.createElement("td");
  td.textContent = text;
  return td;
}

function row(watch: Watch): HTMLTableRowElement {
  const tr = document.createElement("tr");
  const link = document.createElement("a");
  link.href = watch.productUrl;
  link.target = "_blank";
  link.rel = "noopener";
  link.textContent = watch.attributesLabel
    ? `${watch.title} (${watch.attributesLabel})`
    : watch.title;
  const product = document.createElement("td");
  product.append(link);
  const money = (minor: number | null) =>
    minor === null ? "—" : formatMoney({ minor, currency: watch.currency });
  const last =
    watch.lastKnownAt === null
      ? money(null)
      : `${money(watch.lastKnownPriceMinor)} (${formatDate(watch.lastKnownAt)})`;
  const remove = document.createElement("button");
  remove.type = "button";
  remove.textContent = "Dejar de seguir";
  remove.addEventListener("click", async () => {
    await removeWatch(watch.variantId);
    await renderWatches();
  });
  const actions = document.createElement("td");
  actions.append(remove);
  tr.append(product, cell(last), cell(money(watch.targetPriceMinor)), actions);
  return tr;
}

async function renderWatches(): Promise<void> {
  const watches = await listWatches();
  const table = document.getElementById("watches") as HTMLTableElement;
  (document.getElementById("watches-empty") as HTMLElement).hidden = watches.length > 0;
  table.hidden = watches.length === 0;
  table.tBodies[0]?.replaceChildren(...watches.map(row));
}

async function init(): Promise<void> {
  const toggle = document.getElementById("contribution") as HTMLInputElement;
  toggle.checked = (await getSettings()).contributionEnabled;
  toggle.addEventListener("change", () => void setContribution(toggle.checked));
  await renderWatches();
}

void init();
