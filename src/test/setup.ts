/**
 * Entorno de pruebas: Node 26 expone un `localStorage` experimental vacío que
 * puede tapar el de jsdom cuando no se pasa `--localstorage-file`. Si jsdom no
 * entrega un almacenamiento utilizable, instalamos uno en memoria para que las
 * pruebas de persistencia (carrito, claves de idempotencia, modo local) corran
 * igual en Node 20 (CI) y Node 26 (desarrollo local).
 */
function createMemoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear() {
      values.clear();
    },
    getItem(key: string) {
      return values.has(key) ? values.get(key)! : null;
    },
    key(index: number) {
      return Array.from(values.keys())[index] ?? null;
    },
    removeItem(key: string) {
      values.delete(key);
    },
    setItem(key: string, value: string) {
      values.set(String(key), String(value));
    },
  };
}

if (typeof window !== "undefined") {
  let hasStorage = false;
  try {
    hasStorage =
      typeof window.localStorage?.getItem === "function" &&
      typeof window.localStorage?.clear === "function";
  } catch {
    hasStorage = false;
  }
  if (!hasStorage) {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: createMemoryStorage(),
    });
  }
}
