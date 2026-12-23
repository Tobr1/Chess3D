import { expect, test, type Page } from '@playwright/test';

/** Centro en pantalla de una casilla, proyectando su posición 3D con la cámara real. */
async function squarePoint(page: Page, square: string, height = 0.05): Promise<{ x: number; y: number }> {
  return page.evaluate(([sq, h]) => {
    const g = (window as any).__game;
    const cam = g.camera.camera;
    const x = sq.charCodeAt(0) - 97 - 3.5;
    const z = 3.5 - (Number(sq[1]) - 1);
    const v = new cam.position.constructor(x, h, z).project(cam);
    const rect = document.querySelector('canvas')!.getBoundingClientRect();
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
  }, [square, height] as [string, number]);
}

const idle = (page: Page) => page.evaluate(() => (window as any).__game.animations.idle());
const ply = (page: Page) => page.evaluate(() => (window as any).__game.controller.engine.ply());
const synced = (page: Page) =>
  page.evaluate(() => {
    const g = (window as any).__game;
    return g.board.isAligned() && g.board.snapshot() === g.controller.engine.fen().split(' ')[0];
  });

/** Toca una casilla; `height` permite apuntar al cuerpo de la pieza en lugar de a su base. */
async function clickSquare(page: Page, square: string, height = 0.05) {
  const p = await squarePoint(page, square, height);
  if (test.info().project.name === 'movil') await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
}

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  (page as any).__errors = errors;
  await page.goto('/');
  await page.waitForFunction(() => (window as any).__game !== undefined);
});

test.afterEach(async ({ page }) => {
  expect((page as any).__errors, 'errores de JavaScript en la página').toEqual([]);
});

test('menú principal en español', async ({ page }, info) => {
  await expect(page.getByRole('heading', { name: /chess\s*legends/i }).first()).toBeVisible();
  for (const name of ['Jugar ahora', 'Contra la IA', 'Con un amigo', 'Historial', 'Configuración']) {
    await expect(page.getByRole('button', { name })).toBeVisible();
  }
  await expect(page.getByText('Stockfish listo')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `capturas/e2e-${info.project.name}-menu.png` });
});

test('partida contra Stockfish: el humano mueve con clics y el motor responde', async ({ page }, info) => {
  await expect(page.getByText('Stockfish listo')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Jugar ahora' }).click();
  await page.waitForFunction(() => (window as any).__game.controller.getConfig() !== null);
  await idle(page);
  const human = await page.evaluate(() => (window as any).__game.controller.getConfig().humanColor);
  if (human === 'b') await page.waitForFunction(() => (window as any).__game.controller.engine.ply() === 1, null, { timeout: 30_000 });
  await idle(page);
  await page.waitForTimeout(400);

  const [from, to] = human === 'w' ? ['e2', 'e4'] : ['e7', 'e5'];
  const before = await ply(page);
  await clickSquare(page, from, 0.7);
  await expect.poll(() => page.evaluate(() => (window as any).__game && document.querySelector('canvas') !== null)).toBe(true);
  await page.waitForTimeout(350);
  await page.screenshot({ path: `capturas/e2e-${info.project.name}-seleccion.png` });
  await clickSquare(page, to);
  await expect.poll(() => ply(page), { timeout: 10_000 }).toBeGreaterThan(before);
  // Respuesta del motor
  await expect.poll(() => ply(page), { timeout: 45_000 }).toBeGreaterThanOrEqual(before + 2);
  await idle(page);
  expect(await synced(page)).toBe(true);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `capturas/e2e-${info.project.name}-partida.png` });
});

test('partida local: captura, historial y sincronización de la escena', async ({ page }, info) => {
  await page.evaluate(() =>
    (window as any).__game.controller.newGame({ mode: 'local', humanColor: 'w', difficulty: 'facil', timeControl: { initialMs: 300000, incrementMs: 0 }, names: { w: 'Blancas', b: 'Negras' } }),
  );
  await idle(page);
  await page.waitForTimeout(400);
  for (const [a, b] of [['e2', 'e4'], ['d7', 'd5'], ['e4', 'd5']]) {
    const n = await ply(page);
    await clickSquare(page, a, 0.7);
    await page.waitForTimeout(250);
    await clickSquare(page, b);
    await expect.poll(() => ply(page)).toBe(n + 1);
    await idle(page);
    await page.waitForTimeout(250);
  }
  expect(await synced(page)).toBe(true);
  expect(await page.evaluate(() => (window as any).__game.controller.engine.fen())).toContain('rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b');
  // Retroceder en el historial reconstruye la escena y volver la restaura.
  await page.evaluate(() => (window as any).__game.controller.view(1));
  await expect.poll(() => page.evaluate(() => (window as any).__game.board.snapshot())).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR');
  await page.evaluate(() => (window as any).__game.controller.view(null));
  await expect.poll(() => synced(page)).toBe(true);
  await page.screenshot({ path: `capturas/e2e-${info.project.name}-local.png` });
});

test('la partida en curso se restaura al recargar', async ({ page }) => {
  await page.evaluate(() =>
    (window as any).__game.controller.newGame({ mode: 'local', humanColor: 'w', difficulty: 'facil', timeControl: null, names: { w: 'Blancas', b: 'Negras' } }),
  );
  await idle(page);
  await page.evaluate(() => (window as any).__game.controller.attempt('g1', 'f3'));
  await idle(page);
  const fen = await page.evaluate(() => (window as any).__game.controller.engine.fen());
  await page.reload();
  await page.waitForFunction(() => (window as any).__game !== undefined);
  await page.getByRole('button', { name: /Continuar partida/ }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__game.controller.engine.fen())).toBe(fen);
  await idle(page);
  expect(await synced(page)).toBe(true);
});

test('configuración e historial se abren', async ({ page }, info) => {
  await page.getByRole('button', { name: 'Configuración' }).click();
  await expect(page.getByRole('radiogroup', { name: 'Calidad gráfica' })).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `capturas/e2e-${info.project.name}-configuracion.png` });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Contra la IA' }).click();
  await expect(page.getByText(/Maestro/).first()).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `capturas/e2e-${info.project.name}-preparacion.png` });
});
