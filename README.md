# CHESS LEGENDS

Ajedrez 3D cinematográfico en el navegador: tablero de mármol sobre un pedestal flotante, piezas de
mármol y oro contra obsidiana y metal oscuro, capturas animadas por tipo de pieza, Stockfish como rival
y reglamento FIDE estricto.

## Cómo ejecutarlo

```powershell
npm install
```

```powershell
npm run dev
```

Abre en `http://localhost:5173`. `npm install` copia el motor Stockfish (WASM) a `public/stockfish/`
mediante `scripts/copy-stockfish.mjs`.

| Comando | Qué hace |
| --- | --- |
| `npm run build` | Verificación de tipos y build de producción en `dist/` |
| `npm run preview` | Sirve el build en `http://localhost:4173` |
| `npm test` | Pruebas unitarias (Vitest) |
| `npm run test:e2e` | Pruebas de extremo a extremo (Playwright, escritorio y móvil) sobre el build |
| `node scripts/revision-visual.mjs` | Fotogramas de cada animación en `capturas/` y medición de FPS (requiere `npm run dev`) |

La primera vez que se usa Playwright hay que instalar Chromium: `npx playwright install chromium`.

## Jugar online y publicar en Vercel

**Jugar online con link** (menú principal): elegís color y ritmo, compartís el link y tu amigo entra
desde su navegador, sin cuentas. Funciona con dos navegadores distintos; quien ya es jugador vuelve a su
partida al abrir el link o con «Volver a la partida online».

En `npm run dev` y `npm run preview` anda sin configurar nada: las partidas quedan en la memoria del
proceso y se pierden al cerrarlo. Publicado necesita una base Redis:

1. En Vercel, importar el repositorio. `vercel.json` ya indica Vite y la región São Paulo.
2. En **Storage**, crear una base **Redis** o **Upstash for Redis** y conectarla al proyecto (conviene la
   región São Paulo). Vercel carga solo las claves: `REDIS_URL` en el primer caso, `KV_REST_API_URL` y
   `KV_REST_API_TOKEN` en el segundo. Sirve cualquiera de las dos.
3. Volver a desplegar para que la función tome las variables.

Sin esas variables el resto del juego funciona igual, y el modo online avisa que no está configurado. Para
usar la base real en tu PC, completá `.env.local` (plantilla en `.env.example`; git lo ignora).

**Cómo funciona**: `api/partida.ts` es la única función. El servidor (`server/`) valida cada jugada con el
mismo `ChessEngine`, lleva los relojes y decide los resultados; cada jugador tiene una credencial secreta
que no aparece en el link. El navegador consulta una vez por segundo mientras espera al rival y cada 3
segundos en el turno propio; si se corta la conexión, reintenta. Cada consulta es una operación de Redis,
a tener en cuenta con el límite del plan gratuito.

**Reloj online**: arranca tras la primera jugada de cada bando, y los primeros 4 segundos de cada turno no
descuentan tiempo: cubren la red y la animación. Una sala sin actividad se borra a los 7 días.

## Qué incluye

**Reglas** (`src/engine/ChessEngine.ts`): chess.js valida los movimientos; encima se agregó lo que no
cubre o no cubre según FIDE:

- triple repetición y regla de 50 movimientos **reclamables** (no terminan solas);
- quíntuple repetición y regla de 75 movimientos **automáticas**;
- claves de repetición propias: la casilla al paso sólo cuenta si la captura es realmente posible;
- material insuficiente y posiciones muertas (incluye alfiles todos del mismo color);
- caída de bandera con la excepción del art. 6.9 (si el rival no puede dar mate, son tablas);
- tablas por acuerdo y abandono; el rey nunca se captura.

**Partida**: contra Stockfish (Principiante, Fácil, Intermedio, Difícil, Experto, Maestro; blancas,
negras o aleatorio), local para dos jugadores con giro opcional del tablero u online por link. Relojes con incremento
(bala, blitz, rápidas, clásica o sin reloj). La partida en curso se guarda y se recupera al volver
(también al ocultar o cerrar la pestaña); las terminadas quedan en el historial con su PGN y se pueden
repasar jugada a jugada.

**Escena 3D**: tablero de losas de mármol con incrustaciones doradas, marco con coordenadas, pedestal
de roca flotante, columnas, niebla, polvo en suspensión, luz volumétrica simulada, reflejos y sombras.
Las seis piezas son procedurales (tornos, extrusiones y un caballo modelado por secciones), con
materiales físicos y energía azul (blancas) o carmesí (negras). Ningún recurso externo: texturas
generadas en canvas, entorno de iluminación procedural, música y efectos sintetizados en el navegador.

**Animaciones**: introducción con el tablero ensamblándose y las piezas surgiendo de partículas;
movimientos y capturas propios de cada pieza (el peón pelea cuerpo a cuerpo con dos golpes y un cabezazo final, la torre dispara desde sus
almenas una bola de piedra en parábola, el caballo se encabrita y cae sobre su presa, el alfil la parte en dos, la dama invoca un rayo
desde un círculo mágico y el rey hace caer una espada espectral); enroque con escudo, promoción con selector
3D, captura al paso, jaque, secuencia de jaque mate, rendición y tablas. En cada captura la pieza
derrotada se parte en trozos de su propia forma (fractura calculada sobre su geometría, con caras de
rotura) que salen despedidos, rebotan contra el tablero y contra las demás piezas, quedan un momento como
escombro y se desmoronan; el golpe congela la acción una fracción de segundo para que se sienta el peso. Las capturas acercan la cámara
y vuelven exactamente a la perspectiva previa.

**Juego antes que efectos**: el reloj se detiene mientras se reproduce una animación, un toque la
acelera, y el modo competitivo o "reducir movimiento" las reduce a desplazamientos breves.

**Interfaz** (toda en español): menú principal, preparación de partida, panel lateral de escritorio
(70/30), HUD vertical para móvil, configuración (calidad baja/media/alta/ultra, sombras, partículas,
bloom, cámara, vibración, cinemáticas, velocidad, volúmenes) e historial.

## Arquitectura

```
src/
  engine/      ChessEngine, GameClock, GameController, persistence   (sin Three ni React)
  workers/     StockfishWorker (UCI en un Web Worker)
  scenes/      BoardRenderer, BoardModel, escena R3F, atmósfera
  pieces/      PieceFactory, geometrías y materiales
  animations/  AnimationManager, CameraController, movements/, captures/, special/
  effects/     ParticleManager, ShardPool (fragmentos), FxKit (rayos, círculos, escudo…)
  shaders/     partículas, polvo, haces de luz, escudo
  audio/       AudioManager y síntesis de sonido
  stores/      estado de la partida y ajustes (Zustand)
  ui/          interfaz HTML (React + Framer Motion + Tailwind)
  tests/       pruebas Vitest
e2e/           pruebas Playwright
```

El motor es la única fuente de verdad. Cada jugada sigue siempre el mismo camino en `GameController`:
validar → guardar el estado anterior → actualizar el estado lógico → emitir el evento visual → animar →
sincronizar la escena con el FEN del motor → comprobar el resultado. La escena se puede reconstruir
desde cualquier FEN, la cola de animaciones garantiza una sola secuencia a la vez, y un contador de
generación descarta respuestas de Stockfish o animaciones de una partida anterior.

## Verificación

- **Vitest: 84 pruebas, todas en verde.** Reglas (clavadas, jaque, enroque y sus prohibiciones, al
  paso, promoción, mate, ahogado, repeticiones, 50/75 movimientos, material insuficiente, tiempo),
  perft desde la posición inicial (20 / 400 / 8902 / 197281) y Kiwipete, reloj, sincronización
  escena ↔ motor con el gestor de animaciones real (capturas de cada pieza, enroques, al paso,
  promociones a las cuatro piezas, cancelación a mitad de cola), y el controlador con una capa visual
  y una IA falsas (jugadas duplicadas, respuestas viejas de la IA, jugada ilegal del motor, promoción,
  mate, ahogado, tablas, abandono, bandera, guardado, restauración, historial), y el servidor online (jugadas ilegales o
  ajenas, reintentos, reloj y bandera, tablas, revancha, uniones simultáneas, credenciales).
- **Playwright: 12 pruebas en verde** (6 en escritorio 1440×810 y 6 en móvil Pixel 7) sobre el build de
  producción: menú, partida contra Stockfish con clics/toques reales sobre el tablero, partida local
  con captura e historial, restauración tras recargar, configuración y preparación, y una partida online entre dos navegadores (link, jugadas, recarga, corte
  de conexión, tablas, abandono, revancha y tercero que no puede entrar). Guardan capturas
  en `capturas/e2e-*.png`.
- **Revisión visual**: `scripts/revision-visual.mjs` reproduce 15 posiciones preparadas (cada captura,
  enroque, al paso, promoción, jaque, mate, ahogado…), guarda fotogramas en mitad de la animación y
  comprueba que la escena termina sincronizada con el motor. Los fotogramas están en `capturas/`.
- `npm run build` compila sin errores de tipos.

## Rendimiento medido

Medido con `scripts/revision-visual.mjs`: Chromium sin interfaz con la GPU real (ANGLE/Direct3D 11) en
una **GPU integrada Intel**, 4 s por muestra, servidor de desarrollo. El navegador limita a 60 FPS.

| Escenario | FPS medio | p95 del frame | Peor frame | Llamadas de dibujo | Triángulos |
| --- | --- | --- | --- | --- | --- |
| Escritorio 1440×810, baja, reposo | 60,0 | 16,8 ms | 16,8 ms | 274 | 288 k |
| Escritorio, media, reposo | 60,0 | 16,7 ms | 16,8 ms | 274 | 288 k |
| Escritorio, alta, reposo | 60,0 | 16,8 ms | 16,8 ms | 285 | 288 k |
| Escritorio, ultra, reposo | 60,0 | 16,8 ms | 16,8 ms | 285 | 288 k |
| Escritorio, alta, captura de dama | 60,0 | 16,8 ms | 16,8 ms | 150 | 53 k |
| Escritorio, ultra, captura de dama | 59,8 | 16,8 ms | 33,3 ms | 150 | 53 k |
| Móvil emulado (Pixel 7, dpr 1,5), reposo | 60,0 | 16,7 ms | 16,8 ms | 280 | 291 k |
| Móvil emulado, captura de dama | 50,3 | 16,8 ms | 467 ms | 143 | 53 k |

En reposo se mantienen los 60 FPS en todas las calidades. Durante las cinemáticas aparecen frames
aislados largos (hasta ~470 ms en la emulación móvil) que coinciden con el primer uso de algunos efectos
(compilación de shaders en la GPU); el p95 se mantiene en 16,8 ms. Las cifras de llamadas y triángulos
en las capturas son menores porque la cámara se acerca y quedan piezas fuera de cuadro.

**Límites de la medición**: la "emulación móvil" es Chromium de escritorio con el viewport y la
densidad de un Pixel 7, no un teléfono real; no se midió en hardware móvil. Tampoco se midió en GPU
dedicada. El ajuste dinámico de resolución (`PerformanceMonitor`) baja la densidad de píxeles si los
FPS caen.

## Qué no está hecho

- **Online**: no se probó todavía con la base real de Vercel (sí con servidores Redis de prueba, por red y por
  REST, y con el compilador de funciones de Vercel). No hay chat, espectadores ni emparejamiento con
  desconocidos.
- **Sin pruebas en dispositivos móviles reales**; sólo emulación.
- El paquete JavaScript pesa ~1,8 MB (530 kB comprimido) en un solo archivo; no se dividió en partes.
- Los primeros usos de cada efecto pueden causar un tirón breve por compilación de shaders; no se
  precompilan.
- Música y efectos son sintetizados en el navegador: originales, pero sencillos.

## Licencias

Código propio. Stockfish (GPL-3.0) se distribuye como paquete npm `stockfish` y se ejecuta en un Web
Worker. Fuentes Cinzel y Outfit (SIL Open Font License) vía `@fontsource`. No se usan modelos, texturas,
imágenes ni sonidos de terceros.
