import './helpers/dom';
import gsap from 'gsap';
import { expect, it } from 'vitest';
import { hitStop, type AnimContext } from '../animations/context';

it('varios golpes solapados no dejan la animación congelada', async () => {
  const tl = gsap.timeline();
  const ctx = { root: tl, fast: false, cinematic: true, speed: 1, time: { scale: 1 } } as unknown as AnimContext;
  for (const at of [0.1, 0.12, 0.14]) hitStop(ctx, tl, at, 0.05);
  tl.to({}, { duration: 0.1 }, 0.2);
  let done = false;
  tl.eventCallback('onComplete', () => {
    done = true;
  });
  // Un salto grande dispara todos los golpes en el mismo fotograma.
  tl.progress(1);
  await expect.poll(() => done, { timeout: 4000 }).toBe(true);
  await expect.poll(() => tl.timeScale(), { timeout: 2000 }).toBe(1);
});
