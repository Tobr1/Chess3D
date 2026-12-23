// Revisión visual asistida: reproduce posiciones preparadas y guarda fotogramas
// en mitad de cada animación, además de medir los FPS reales.
// Uso: node scripts/revision-visual.mjs [url] [carpeta]   (requiere el servidor levantado)
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const url = process.argv[2] ?? 'http://localhost:5173/';
const out = process.argv[3] ?? 'capturas';
const only = process.argv[4]?.split(',');
mkdirSync(out, { recursive: true });

const local = (fen) => ({ mode: 'local', humanColor: 'w', difficulty: 'facil', timeControl: null, names: { w: 'Blancas', b: 'Negras' }, startFen: fen });

/** [nombre, FEN, origen, destino, instantes (ms) de las capturas de pantalla, promoción] */
const CASES = [
  ['captura-peon', '4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', 'e4', 'd5', [300, 560, 940, 1310, 1460, 1750]],
  ['captura-torre', '4k3/8/8/3p4/8/8/3R4/4K3 w - - 0 1', 'd2', 'd5', [300, 470, 620, 760, 1100, 1600]],
  ['torre-a-dama', '4k3/8/2b1n3/3q4/8/8/3R4/4K3 w - - 0 1', 'd2', 'd5', [450, 650, 800, 1000, 1500]],
  ['alfil-a-torre', '4k3/8/8/3r4/8/1B6/8/4K3 w - - 0 1', 'b3', 'd5', [800, 950, 1300, 2200]],
  ['captura-caballo', '4k3/8/8/3p4/8/4N3/8/4K3 w - - 0 1', 'e3', 'd5', [500, 1000, 1600]],
  ['captura-alfil', '4k3/8/8/3p4/8/1B6/8/4K3 w - - 0 1', 'b3', 'd5', [450, 900]],
  ['captura-dama', '4k3/8/8/3p4/8/8/3Q4/4K3 w - - 0 1', 'd2', 'd5', [600, 1150, 1500, 2300]],
  ['captura-rey', '4k3/8/8/8/3p4/4K3/8/8 w - - 0 1', 'e3', 'd4', [600, 1100]],
  ['captura-negra', '4k3/8/3q4/8/8/8/3P4/4K3 b - - 0 1', 'd6', 'd2', [1150, 1500]],
  ['al-paso', '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'e5', 'd6', [400, 800]],
  ['enroque', '4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1', 'e1', 'g1', [350, 700]],
  ['promocion', '4k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'a7', 'a8', [300, 900, 1500], 'q'],
  ['jaque', '4k3/8/8/8/8/8/8/3QK3 w - - 0 1', 'd1', 'e2', [700, 1200]],
  ['jaque-mate', '6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1', 'a1', 'a8', [900, 2000, 3500, 6500]],
  ['ahogado', '7k/5Q2/8/8/8/8/8/4K3 w - - 0 1', 'f7', 'g6', [1500, 4000]],
  ['mov-caballo', '4k3/8/8/8/8/8/8/1N2K3 w - - 0 1', 'b1', 'c3', [300, 550]],
  ['mov-dama', '4k3/8/8/8/8/8/8/3QK3 w - - 0 1', 'd1', 'h5', [300, 600]],
];

const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
const errors = [];

async function open(context) {
  const page = await context.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url);
  await page.waitForFunction(() => window.__game !== undefined);
  return page;
}

// ---------------------------------------------------------------- Escritorio
const desktop = await browser.newContext({ viewport: { width: 1440, height: 810 } });
const page = await open(desktop);
await page.waitForTimeout(2500);
await page.screenshot({ path: `${out}/menu.png` });

for (const [name, fen, from, to, shots, promo] of CASES) {
  if (only && !only.includes(name)) continue;
  await page.evaluate((cfg) => window.__game.controller.newGame(cfg), local(fen));
  await page.evaluate(() => window.__game.animations.idle());
  await page.waitForTimeout(300);
  const t0 = Date.now();
  await page.evaluate(([a, b, p]) => {
    window.__game.controller.attempt(a, b);
    if (p) window.__game.controller.choosePromotion(p);
  }, [from, to, promo ?? null]);
  // Cada fotograma se toma en un instante exacto de la animación: la línea de tiempo se
  // pausa en ese punto mientras se captura la pantalla y después sigue.
  let i = 0;
  for (const ms of shots) {
    const reached = await page.evaluate(async (t) => {
      const a = window.__game.animations;
      const limit = performance.now() + 15000;
      while (performance.now() < limit) {
        const tl = a.current;
        if (!tl) return a.busy ? 'espera' : 'fin';
        if (tl.time() >= t) {
          tl.pause();
          return 'ok';
        }
        await new Promise(requestAnimationFrame);
      }
      return 'tiempo';
    }, ms / 1000);
    await page.screenshot({ path: `${out}/${name}-${++i}.png`, type: 'png' });
    // Sin devolver la línea de tiempo: serializarla tarda segundos y la animación sigue mientras tanto.
    await page.evaluate(() => {
      window.__game.animations.current?.resume();
    });
    if (reached === 'fin') break;
  }
  await page.evaluate(() => window.__game.animations.idle());
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/${name}-fin.png` });
  const ok = await page.evaluate(() => window.__game.board.isAligned() && window.__game.board.snapshot() === window.__game.controller.engine.fen().split(' ')[0]);
  console.log(`${name}: ${Date.now() - t0} ms, escena sincronizada: ${ok}`);
}

if (!only) {
  // -------------------------------------------------------------- Rendimiento
  const fps = async (p, label, during) => {
    const pending = p.evaluate(
      () =>
        new Promise((resolve) => {
          const r = window.__renderer;
          const info = r.info;
          // Con postproceso el contador se reinicia en cada pasada: se acumula un frame entero.
          info.autoReset = false;
          let calls = 0;
          let triangles = 0;
          const times = [];
          let last = performance.now();
          const start = last;
          const tick = (now) => {
            times.push(now - last);
            last = now;
            calls = Math.max(calls, info.render.calls);
            triangles = Math.max(triangles, info.render.triangles);
            info.reset();
            if (now - start < 4000) requestAnimationFrame(tick);
            else {
              info.autoReset = true;
              times.shift();
              times.sort((a, b) => a - b);
              const avg = times.reduce((a, b) => a + b, 0) / times.length;
              resolve({ fps: 1000 / avg, p95: times[Math.floor(times.length * 0.95)], worst: times.at(-1), calls, triangles, dpr: r.getPixelRatio() });
            }
          };
          requestAnimationFrame(tick);
        }),
    );
    if (during) await during();
    const r = await pending;
    console.log(`FPS ${label}: ${r.fps.toFixed(1)} · p95 ${r.p95.toFixed(1)} ms · peor ${r.worst.toFixed(1)} ms · ${r.calls} llamadas · ${Math.round(r.triangles / 1000)}k triángulos · dpr ${r.dpr}`);
  };
  const cinematic = (p) => async () => {
    await p.evaluate((cfg) => window.__game.controller.newGame(cfg), local('4k3/8/8/3p4/8/4N3/3Q4/4K3 w - - 0 1'));
    await p.evaluate(() => window.__game.animations.idle());
    await p.evaluate(() => window.__game.controller.attempt('d2', 'd5'));
    await p.evaluate(() => window.__game.animations.idle());
  };
  const gpu = await page.evaluate(() => {
    const gl = window.__renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'desconocida';
  });
  console.log('GPU:', gpu);
  for (const quality of ['baja', 'media', 'alta', 'ultra']) {
    await page.evaluate((q) => window.__game.setQuality?.(q), quality);
    await page.evaluate((cfg) => window.__game.controller.newGame(cfg), local(undefined));
    await page.evaluate(() => window.__game.animations.idle());
    await page.waitForTimeout(1500);
    await fps(page, `escritorio 1440x810 · ${quality} · reposo`);
    await fps(page, `escritorio 1440x810 · ${quality} · captura de dama`, cinematic(page));
    if (quality === 'alta') await page.screenshot({ path: `${out}/partida-escritorio.png` });
  }
  await page.evaluate((q) => window.__game.setQuality?.(q), 'alta');

  // ------------------------------------------------------------------- Móvil
  const mobile = await browser.newContext({ ...devices['Pixel 7'] });
  const m = await open(mobile);
  await m.waitForTimeout(2500);
  await m.screenshot({ path: `${out}/movil-menu.png` });
  await m.evaluate((cfg) => window.__game.controller.newGame(cfg), local(undefined));
  await m.evaluate(() => window.__game.animations.idle());
  await m.waitForTimeout(800);
  await m.evaluate(() => window.__game.controller.clickSquare('e2'));
  await m.waitForTimeout(600);
  await m.screenshot({ path: `${out}/movil-partida.png` });
  await fps(m, 'móvil emulado (Pixel 7) · reposo');
  await fps(m, 'móvil emulado (Pixel 7) · captura de dama', cinematic(m));
}

console.log(errors.length ? `Errores de consola:\n${errors.join('\n')}` : 'Sin errores de consola.');
await browser.close();
