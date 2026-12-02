// Dispara el sondeo de seguimientos en la extensión cargada (quickstart 4.10), sin esperar a la
// alarma horaria. Requiere Chrome/Chromium lanzado con --remote-debugging-port (por defecto 9222).
//
// Uso: npm run -w extension dev:fire-alarm [-- --port 9222]

const portIndex = process.argv.indexOf("--port");
const port = portIndex >= 0 ? process.argv[portIndex + 1] : "9222";

interface Target {
  type: string;
  url: string;
  webSocketDebuggerUrl?: string;
}

const targets = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()) as Target[];
const worker = targets.find(
  (t) =>
    t.type === "service_worker" &&
    t.url.endsWith("/background.js") &&
    t.url.startsWith("chrome-extension://"),
);
if (!worker?.webSocketDebuggerUrl)
  throw new Error("No se encontró el service worker de la extensión (¿está cargada?)");

const socket = new WebSocket(worker.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener("open", resolve, { once: true });
  socket.addEventListener("error", reject, { once: true });
});
socket.send(
  JSON.stringify({
    id: 1,
    method: "Runtime.evaluate",
    params: { expression: "globalThis.__netoPollWatches()", awaitPromise: true },
  }),
);
await new Promise((resolve) => socket.addEventListener("message", resolve, { once: true }));
socket.close();
console.info("Sondeo de seguimientos ejecutado.");
export {};
