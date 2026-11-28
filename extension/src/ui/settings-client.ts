import type { PublicSettings } from "@neto/shared";

// Páginas de la extensión (onboarding, opciones): hablan con el background por mensajes, igual que
// el content script, para que solo el background escriba los ajustes.

export async function getSettings(): Promise<PublicSettings> {
  return chrome.runtime.sendMessage({ type: "settings.get", payload: {} });
}

export async function setContribution(enabled: boolean): Promise<void> {
  await chrome.runtime.sendMessage({ type: "settings.setContribution", payload: { enabled } });
}

export async function markNoticeShown(): Promise<void> {
  await chrome.runtime.sendMessage({ type: "notice.markShown", payload: {} });
}
