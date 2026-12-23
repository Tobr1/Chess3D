import { almacenDesdeEntorno, atender } from '../server/http.js';

/** Función de Vercel: servidor de las partidas online. */
const responder = (req: Request) => atender(req, almacenDesdeEntorno(process.env));

export const GET = responder;
export const POST = responder;
