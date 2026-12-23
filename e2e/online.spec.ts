import { expect, test, type Page } from '@playwright/test';

const g = (page: Page, f: string) => page.evaluate(`(() => { const g = window.__game; return ${f}; })()`);
const jugadas = (page: Page) => g(page, `g.controller.engine.history().map((r) => r.lan).join(' ')`);
const idle = (page: Page) => page.evaluate(() => (window as any).__game.animations.idle());
const enSync = (page: Page) => g(page, `g.board.isAligned() && g.board.snapshot() === g.controller.engine.fen().split(' ')[0]`);

async function mover(page: Page, desde: string, hasta: string) {
  await idle(page);
  await expect.poll(() => g(page, `!g.animations.busy && g.controller.canPick('${desde}')`), { timeout: 15_000 }).toBe(true);
  expect(await g(page, `g.controller.attempt('${desde}', '${hasta}')`)).toBe(true);
}

test('partida online completa entre dos navegadores por link', async ({ browser }, info) => {
  test.setTimeout(150_000);
  const errores: string[] = [];
  const abrir = async (url: string) => {
    const ctx = await browser.newContext(info.project.name === 'movil' ? { viewport: { width: 412, height: 839 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 720 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errores.push(String(e)));
    await p.goto(url);
    await p.waitForFunction(() => (window as any).__game !== undefined);
    return p;
  };
  const base = info.project.use.baseURL ?? 'http://localhost:4173';

  // Ana crea la partida y obtiene el link.
  const ana = await abrir(base);
  await ana.getByRole('button', { name: 'Jugar online con link' }).click();
  await ana.getByLabel('Tu nombre').fill('Ana');
  await ana.getByRole('radio', { name: /Blancas/ }).click();
  await ana.getByRole('radio', { name: /^5 min/ }).click();
  await ana.getByRole('button', { name: 'Crear partida y obtener link' }).click();
  const link = await ana.getByLabel('Link de la partida').inputValue();
  expect(link).toMatch(/\?sala=[A-Za-z0-9]{10}$/);
  await ana.waitForTimeout(700);
  await ana.screenshot({ path: `capturas/online-${info.project.name}-espera.png` });

  // Beto abre el link en otro navegador y entra.
  const beto = await abrir(link);
  await expect(beto.getByText('te desafía')).toBeVisible();
  await beto.getByLabel('Tu nombre').fill('Beto');
  await beto.waitForTimeout(500);
  await beto.screenshot({ path: `capturas/online-${info.project.name}-invitacion.png` });
  await beto.getByRole('button', { name: 'Entrar a jugar' }).click();
  await expect(ana.getByText('Beto').first()).toBeVisible({ timeout: 10_000 });
  await expect(beto.getByText('Ana').first()).toBeVisible();

  // Nadie puede mover por el otro; las jugadas llegan solas.
  await idle(beto);
  expect(await g(beto, `g.controller.attempt('e2', 'e4')`)).toBe(false);
  await mover(ana, 'e2', 'e4');
  await expect.poll(() => jugadas(beto), { timeout: 10_000 }).toBe('e2e4');
  await mover(beto, 'd7', 'd5');
  await expect.poll(() => jugadas(ana), { timeout: 10_000 }).toBe('e2e4 d7d5');
  await mover(ana, 'e4', 'd5');
  await expect.poll(() => jugadas(beto), { timeout: 10_000 }).toBe('e2e4 d7d5 e4d5');
  await idle(ana);
  await idle(beto);
  expect(await enSync(ana)).toBe(true);
  expect(await enSync(beto)).toBe(true);
  await beto.waitForTimeout(600);
  await beto.screenshot({ path: `capturas/online-${info.project.name}-partida.png` });

  // Beto recarga la página y sigue en la misma partida.
  await beto.reload();
  await expect.poll(() => g(beto, `g && g.controller.engine.ply()`).catch(() => 0), { timeout: 15_000 }).toBe(3);
  // Se corta la conexión de Beto: juega igual y la jugada llega cuando vuelve.
  await beto.context().setOffline(true);
  await mover(beto, 'd8', 'd5');
  await expect(beto.getByText('Sin conexión, reintentando…')).toBeVisible({ timeout: 15_000 });
  await beto.context().setOffline(false);
  await expect.poll(() => jugadas(ana), { timeout: 20_000 }).toBe('e2e4 d7d5 e4d5 d8d5');

  // Tablas ofrecidas y rechazadas; después Ana abandona.
  await ana.getByRole('button', { name: 'Tablas' }).click();
  await expect(beto.getByText('Ana te ofrece tablas')).toBeVisible({ timeout: 10_000 });
  await beto.getByRole('button', { name: 'Rechazar' }).click();
  await expect(ana.getByText('Tu amigo rechazó las tablas')).toBeVisible({ timeout: 10_000 });
  await ana.getByRole('button', { name: 'Abandonar' }).click();
  await ana.getByRole('dialog').getByRole('button', { name: 'Abandonar' }).click();
  await expect(ana.getByTestId('resultado')).toContainText('Derrota', { timeout: 20_000 });
  await expect(beto.getByTestId('resultado')).toContainText('Victoria', { timeout: 20_000 });

  // Revancha: empieza cuando aceptan los dos, con los colores cambiados.
  await ana.getByTestId('resultado').getByRole('button', { name: 'Revancha' }).click();
  await beto.getByTestId('resultado').getByRole('button', { name: 'Aceptar revancha' }).click({ timeout: 10_000 });
  await mover(beto, 'g1', 'f3');
  await expect.poll(() => jugadas(ana), { timeout: 10_000 }).toBe('g1f3');
  expect(await g(ana, `g.controller.getConfig().humanColor`)).toBe('b');

  // Un tercero que abre el link ve que está ocupada.
  const tercero = await abrir(link);
  await expect(tercero.getByText('ya tiene dos jugadores')).toBeVisible();
  expect(errores).toEqual([]);
  for (const p of [ana, beto, tercero]) await p.context().close();
});
