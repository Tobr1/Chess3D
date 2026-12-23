import type { IncomingMessage, ServerResponse } from 'node:http';
import { loadEnv, type Connect, type Plugin } from 'vite';
import { AlmacenMemoria } from './almacen.js';
import { almacenDesdeEntorno, atender } from './http.js';

/**
 * Atiende /api/partida en `npm run dev` y `npm run preview` con el mismo código que Vercel.
 * Sin claves en .env.local guarda las partidas en la memoria de este proceso.
 */
export function partidasOnline(): Plugin {
  let env: Record<string, string> = {};
  const montar = (middlewares: Connect.Server) => {
    const alm = almacenDesdeEntorno(env) ?? new AlmacenMemoria();
    middlewares.use('/api/partida', (req: IncomingMessage, res: ServerResponse) => {
      void (async () => {
        const trozos: Buffer[] = [];
        for await (const t of req) trozos.push(t as Buffer);
        const r = await atender(
          new Request(`http://local${req.url ?? '/'}`, {
            method: req.method,
            headers: { authorization: req.headers.authorization ?? '' },
            body: req.method === 'POST' ? Buffer.concat(trozos).toString('utf8') : undefined,
          }),
          alm,
        );
        res.statusCode = r.status;
        r.headers.forEach((v, k) => res.setHeader(k, v));
        res.end(await r.text());
      })().catch(() => {
        res.statusCode = 500;
        res.end();
      });
    });
  };
  return {
    name: 'partidas-online',
    config(_, { mode }) {
      env = loadEnv(mode, process.cwd(), ['KV_', 'UPSTASH_', 'REDIS_']);
    },
    configureServer: (s) => montar(s.middlewares),
    configurePreviewServer: (s) => montar(s.middlewares),
  };
}
