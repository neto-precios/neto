import { getSettings, markNoticeShown, setContribution } from "./settings-client.ts";

// Aviso de primer uso (FR-010, R19) y comprobación de permisos de host: Firefox puede instalar la
// extensión sin conceder los hosts declarados (R18).

const ML_ORIGINS = ["https://www.mercadolibre.com.mx/*", "https://articulo.mercadolibre.com.mx/*"];

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

async function init(): Promise<void> {
  const toggle = byId<HTMLInputElement>("contribution");
  toggle.checked = (await getSettings()).contributionEnabled;
  toggle.addEventListener("change", () => void setContribution(toggle.checked));

  const permissions = byId<HTMLElement>("permissions");
  const granted = await chrome.permissions.contains({ origins: ML_ORIGINS });
  permissions.hidden = granted;
  byId<HTMLButtonElement>("grant").addEventListener("click", async () => {
    if (await chrome.permissions.request({ origins: ML_ORIGINS })) permissions.hidden = true;
  });

  byId<HTMLButtonElement>("accept").addEventListener("click", async () => {
    await markNoticeShown();
    byId<HTMLElement>("done").hidden = false;
  });
}

void init();
