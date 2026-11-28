/**
 * Cola de exclusión mutua: cada tarea empieza cuando terminó la anterior (con éxito o no).
 * Evita lecturas-modificación-escritura intercaladas sobre `storage.local`, que no tiene
 * transacciones. Basta una cola por módulo porque el service worker es de instancia única.
 */
export function createSerialQueue() {
  let tail: Promise<unknown> = Promise.resolve();
  return function run<T>(task: () => Promise<T>): Promise<T> {
    const result = tail.then(task, task);
    tail = result.catch(() => undefined);
    return result;
  };
}
