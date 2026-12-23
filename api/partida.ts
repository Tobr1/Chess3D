import { almacenDesdeEntorno, atender } from '../server/http.js';

/** Función de Vercel: servidor de las partidas online. La conexión se reutiliza entre pedidos. */
const almacen = almacenDesdeEntorno(process.env);
const responder = (req: Request) => atender(req, almacen);

export const GET = responder;
export const POST = responder;
