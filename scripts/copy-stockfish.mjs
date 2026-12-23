// Copia el build "lite single-threaded" de Stockfish (WASM) a public/stockfish
// para poder cargarlo como Web Worker clásico sin cabeceras COOP/COEP.
import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const candidates = [join(root, 'node_modules', 'stockfish', 'bin'), join(root, 'node_modules', 'stockfish', 'src')];
const dest = join(root, 'public', 'stockfish');

// En el build faltar el motor es un error: si no, se publicaría un juego sin IA.
const codigo = process.argv.includes('--exigir') ? 1 : 0;

const dir = candidates.find((d) => existsSync(d));
if (!dir) {
  console.warn('[stockfish] paquete no encontrado; se omite la copia');
  process.exit(codigo);
}
const files = readdirSync(dir);
const js = files.find((f) => /lite-single.*\.js$/.test(f));
const wasm = files.find((f) => /lite-single.*\.wasm$/.test(f));
if (!js || !wasm) {
  console.warn('[stockfish] no se encontró el build lite-single en', dir, files);
  process.exit(codigo);
}
mkdirSync(dest, { recursive: true });
cpSync(join(dir, js), join(dest, 'stockfish-lite-single.js'));
// El JS busca el .wasm con su mismo nombre base.
cpSync(join(dir, wasm), join(dest, 'stockfish-lite-single.wasm'));
console.log(`[stockfish] ${js} + ${wasm} -> public/stockfish`);
