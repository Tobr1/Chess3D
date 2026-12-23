import { AnimatePresence } from 'framer-motion';
import gsap from 'gsap';
import { useEffect } from 'react';
import { useIsMobile } from './hooks/useIsMobile';
import { animations, audio, board, camera, controller, initRuntime, online } from './runtime';
import { GameScene } from './scenes/GameScene';
import { useGame } from './stores/gameStore';
import { useSettings } from './stores/settingsStore';
import type { Quality } from './types';
import { CameraBar, DrawOfferDialog, GamePanel, MobileHud, PromotionBar } from './ui/GameHud';
import { HistoryScreen } from './ui/HistoryScreen';
import { MainMenu } from './ui/MainMenu';
import { OnlineScreen } from './ui/OnlineScreen';
import { ResultOverlay } from './ui/ResultOverlay';
import { SettingsModal } from './ui/SettingsModal';
import { SetupScreen } from './ui/SetupScreen';

export function App() {
  const screen = useGame((s) => s.screen);
  const mobile = useIsMobile();
  const inGame = screen === 'game';

  useEffect(() => {
    initRuntime();
    // Acceso para depuración y pruebas de extremo a extremo.
    (window as unknown as { __game?: unknown }).__game = {
      controller,
      camera,
      board,
      animations,
      audio,
      online,
      gsap,
      state: () => useGame.getState(),
      setQuality: (quality: Quality) => useSettings.getState().set({ quality }),
    };
  }, []);

  return (
    <div className="relative h-full w-full overflow-hidden bg-obsidian">
      {/* Escena: 70 % en escritorio durante la partida; pantalla completa en menú y móvil. */}
      <div className={`absolute inset-y-0 left-0 ${inGame && !mobile ? 'right-[clamp(330px,30%,470px)]' : 'right-0'} ${inGame && mobile ? 'top-[4.6rem] bottom-[11.2rem]' : ''}`}>
        <GameScene />
        {inGame && (
          <>
            <PromotionBar />
            {!mobile && (
              <div className="pointer-events-none absolute bottom-4 left-4 z-10">
                <CameraBar />
              </div>
            )}
            <ResultOverlay />
          </>
        )}
      </div>

      {inGame && (mobile ? <MobileHud /> : <GamePanel />)}

      <AnimatePresence mode="wait">
        {screen === 'menu' && <MainMenu key="menu" />}
        {screen === 'setup' && <SetupScreen key="setup" />}
        {screen === 'online' && <OnlineScreen key="online" />}
        {screen === 'history' && <HistoryScreen key="history" />}
      </AnimatePresence>

      <DrawOfferDialog />
      <SettingsModal />
    </div>
  );
}
