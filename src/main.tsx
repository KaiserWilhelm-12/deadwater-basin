import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Controller, Hud, startGame } from './game';
import { HudView } from './hud';
import { destroyApp } from './pixiutil';

// iOS Safari ignores user-scalable=no; block its page-level pinch so our zoom gets the gesture
for (const g of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(g, (e) => e.preventDefault());

// Offline play: the service worker (written at build time) needs HTTPS or localhost, so it is skipped in dev and on plain-http LAN
if (import.meta.env.PROD && 'serviceWorker' in navigator) window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => { /* blocked in a sandboxed frame: the game just is not cached for offline */ }); });

function App() {
  const host = useRef<HTMLDivElement>(null);
  const [hud, setHud] = useState<Hud | null>(null);
  const ctl = useRef<Controller | null>(null);
  useEffect(() => {
    let off = false;
    const run = startGame(host.current!, (h) => !off && setHud(h));
    run.then((r) => { ctl.current = r.ctl; });
    return () => { off = true; run.then((r) => destroyApp(r.app)); };
  }, []);
  return (
    <>
      <div ref={host} style={{ position: 'fixed', inset: 0, background: '#0b1210', visibility: hud && !hud.creating ? 'visible' : 'hidden' }} />
      {hud ? <HudView hud={hud} ctl={() => ctl.current!} /> : <div style={{ position: 'fixed', top: 8, left: 8, color: '#cfd8d3' }}>loading...</div>}
    </>
  );
}
const gal = new URLSearchParams(location.search).get('gallery');
if (gal !== null) {
  // dev tool: every animation x 8 directions (?gallery) or the character models (?gallery=looks)
  document.body.style.overflow = 'auto'; document.documentElement.style.overflow = 'auto';
  document.getElementById('root')!.style.height = 'auto';
  void import('./gallery').then((g) => g.startGallery(document.getElementById('root')!, gal));
} else createRoot(document.getElementById('root')!).render(<App />);
