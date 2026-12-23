import type { RedisClientType } from '@redis/client';

/** Ejecuta un comando de Redis. */
export type Comando = <T>(...args: (string | number)[]) => Promise<T>;

const ESPERA_MS = 5000;

/** Redis por la API REST de Upstash. */
export function porHttp(url: string, token: string): Comando {
  return async <T>(...args: (string | number)[]) => {
    const r = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(ESPERA_MS),
    });
    const d = (await r.json().catch(() => ({}))) as { result?: T; error?: string };
    if (!r.ok || d.error) throw new Error(`Redis respondió ${r.status}: ${d.error ?? 'sin detalle'}`);
    return d.result as T;
  };
}

/**
 * Redis por conexión directa (redis:// o rediss://). Se comparte una sola conexión por instancia:
 * los planes gratuitos admiten pocas. Una función suspendida puede despertar con la conexión
 * muerta, así que ante un fallo se descarta y el pedido siguiente abre otra.
 */
export function porConexion(url: string): Comando {
  let conexion: Promise<RedisClientType> | null = null;

  const abrir = async (): Promise<RedisClientType> => {
    const { createClient } = await import('@redis/client');
    const c = createClient({ url, socket: { connectTimeout: ESPERA_MS, reconnectStrategy: false } }) as RedisClientType;
    // Sin este aviso, un corte de red terminaría el proceso.
    c.on('error', () => undefined);
    await c.connect();
    return c;
  };

  const intentar = async <T>(args: string[]): Promise<T> => {
    if (conexion && !(await conexion.then((c) => c.isReady, () => false))) conexion = null;
    const mia = (conexion ??= abrir());
    let reloj: ReturnType<typeof setTimeout> | undefined;
    try {
      const c = await mia;
      const vencida = new Promise<never>((_, no) => {
        reloj = setTimeout(() => no(new Error('Redis no respondió a tiempo')), ESPERA_MS);
      });
      return (await Promise.race([c.sendCommand(args), vencida])) as T;
    } catch (e) {
      // Si Redis contestó con un error, la conexión está sana y otros pedidos la están usando.
      const { ErrorReply } = await import('@redis/client');
      if (e instanceof ErrorReply) throw e;
      if (conexion === mia) conexion = null;
      void mia.then((c) => c.destroy()).catch(() => undefined);
      throw e;
    } finally {
      clearTimeout(reloj);
    }
  };

  return async <T>(...args: (string | number)[]) => {
    const textos = args.map(String);
    try {
      return await intentar<T>(textos);
    } catch (e) {
      // Sólo se repite lo que no modifica nada; una escritura pudo haberse aplicado.
      if (textos[0] === 'MGET') return intentar<T>(textos);
      throw e;
    }
  };
}
