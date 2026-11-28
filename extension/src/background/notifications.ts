/** Notificaciones del navegador con el icono de la extensión (Chrome exige `iconUrl`). */
export const browserNotifications = {
  create(id: string, options: { title: string; message: string }): Promise<string> {
    return chrome.notifications.create(id, {
      type: "basic",
      iconUrl: chrome.runtime.getURL("icons/icon-128.png"),
      title: options.title,
      message: options.message,
    });
  },
};
