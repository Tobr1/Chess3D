# CHESS LEGENDS — Plan de trabajo

Estado inicial del repositorio: carpeta vacía (sin código, sin git). Se construye todo desde cero.

## Decisiones de arquitectura

- **Stack**: React 19 + TypeScript + Vite, Three.js con React Three Fiber / Drei / Postprocessing,
  GSAP (animaciones de escena), Framer Motion (interfaz), Tailwind CSS 4, Zustand, chess.js,
  Stockfish (WebAssembly, en Web Worker), Howler.js, Vitest y Playwright.
- **Fuente única de verdad**: `ChessEngine` (envoltorio de chess.js + reglas FIDE que chess.js no cubre).
  La escena nunca decide nada: recibe un `MoveRecord` ya validado y lo representa.
- **Separación de capas**: `engine/` (reglas, reloj, controlador) no importa nada de Three ni de React.
  `scenes/` + `pieces/` + `effects/` dibujan. `animations/` coreografía. `ui/` es HTML.
- **Escena imperativa dentro de R3F**: las piezas viven en un `BoardRenderer` (objetos Three puros)
  que GSAP anima directamente; React no se vuelve a renderizar en cada movimiento.
- **Recursos**: sin archivos externos. Piezas procedurales (Lathe/Extrude), texturas generadas en
  canvas, entorno HDR procedural y sonido sintetizado en tiempo de ejecución (reproducido con Howler).
- **Reloj reglamentario separado de lo visual**: el reloj se detiene mientras se reproduce una
  animación y cualquier animación se puede acelerar con un toque.

## Ciclo de un movimiento

1. Validar en el motor. 2. Registrar el estado anterior (`fenBefore`). 3. Actualizar el estado lógico.
4. Emitir el evento visual (`MoveRecord`). 5. Ejecutar la animación. 6. Sincronizar la escena con el
FEN del motor. 7. Verificar el resultado de la partida.

## Fase 1 — Base jugable

- [x] Inicializar proyecto (Vite, TS, Tailwind, dependencias)
- [x] `ChessEngine`: movimientos, jaque, mate, ahogado, enroque, al paso, promoción
- [x] Auditoría de chess.js: triple/quíntuple repetición, 50/75 movimientos, material insuficiente,
      pérdida por tiempo con sus excepciones
- [x] `GameClock` (con incremento, pausa y fuente de tiempo inyectable)
- [x] `GameController` (cola de movimientos, bloqueo contra duplicados)
- [x] Tablero 3D, pedestal, marco, coordenadas
- [x] `PieceFactory`: seis piezas procedurales, materiales PBR
- [x] Interacción: click, arrastrar y soltar, táctil, cancelar
- [x] Partida local completa

## Fase 2 — Espectáculo

- [x] `AnimationManager` + animaciones de movimiento por pieza
- [x] Capturas cinematográficas por pieza
- [x] Especiales: jaque, jaque mate, enroque, promoción, al paso, tablas, intro
- [x] `ParticleManager`, fragmentos con pooling, ondas, rayos, círculo mágico, espada, escudo
- [x] `CameraController`: vistas, cambio de bando, enfoque en capturas y regreso exacto, vibración
- [x] `AudioManager`: efectos y música sintetizados, volúmenes independientes

## Fase 3 — Interfaz

- [x] Menú principal con escena 3D de fondo
- [x] Configuración de partida (modo, dificultad, color, ritmo)
- [x] Panel de partida (escritorio 70/30) y HUD móvil vertical
- [x] Configuración gráfica y de sonido, modo competitivo, reducción de movimiento
- [x] Selector 3D de promoción
- [x] Stockfish en Web Worker, seis dificultades

## Fase 4 — Cierre

- [x] Persistencia de la partida en curso y restauración
- [x] Historial de partidas terminadas (PGN)
- [x] Optimización y medición de rendimiento
- [x] Pruebas Vitest (reglas, perft 1–4, reloj, sincronización escena/motor, restauración)
- [x] Pruebas Playwright con capturas en escritorio y móvil
- [x] Multijugador online por link (servidor autoritativo con salas, Vercel + Redis)

## Resultados

Ver `README.md`: qué quedó hecho, qué no, cómo se verificó y el rendimiento medido.
