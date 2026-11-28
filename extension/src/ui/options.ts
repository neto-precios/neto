import { getSettings, setContribution } from "./settings-client.ts";

async function init(): Promise<void> {
  const toggle = document.getElementById("contribution") as HTMLInputElement;
  toggle.checked = (await getSettings()).contributionEnabled;
  toggle.addEventListener("change", () => void setContribution(toggle.checked));
}

void init();
