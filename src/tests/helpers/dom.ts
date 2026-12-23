/**
 * Entorno mínimo para ejecutar la capa de escena en Node: un `localStorage` en memoria y
 * un `document` capaz de crear lienzos cuyo contexto 2D acepta cualquier llamada.
 * No se dibuja nada: sólo interesa el grafo de escena, no los píxeles.
 */
const store = new Map<string, string>();

export const memoryStorage: Storage = {
  get length() {
    return store.size;
  },
  clear: () => store.clear(),
  getItem: (k) => store.get(k) ?? null,
  key: (i) => [...store.keys()][i] ?? null,
  removeItem: (k) => void store.delete(k),
  setItem: (k, v) => void store.set(k, String(v)),
};

function fakeContext(): unknown {
  const target: Record<string, unknown> = {};
  return new Proxy(target, {
    get(obj, prop) {
      if (prop in obj) return obj[prop as string];
      if (prop === 'createImageData' || prop === 'getImageData') {
        return (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(Math.max(1, w * h * 4)) });
      }
      if (prop === 'measureText') return () => ({ width: 10 });
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => ({ addColorStop() {} });
      return () => undefined;
    },
    set(obj, prop, value) {
      obj[prop as string] = value;
      return true;
    },
  });
}

export function installDom(): void {
  const g = globalThis as Record<string, unknown>;
  g.localStorage = memoryStorage;
  if (!g.document) {
    g.document = {
      createElement: () => ({ width: 1, height: 1, style: {}, getContext: fakeContext, addEventListener() {}, removeEventListener() {} }),
      createElementNS: () => ({ width: 1, height: 1, style: {}, getContext: fakeContext }),
    };
  }
}

installDom();
