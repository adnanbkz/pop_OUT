// Only for a browser (npm run preview): there is no system to ask, so this shows the pet's page in
// a frame and lets you choose which app is supposedly in front. The real app never loads it.
// It plays at being Windows; ?system=linux, ?system=macos or ?system=wayland (GNOME, which tells
// nothing) in the address shows the window as it is there.
import { connectPreview, previewReceive } from '../shared/bridge.ts';
import { can, setPlatform, WINDOWS as EVERYTHING, type PlatformInfo } from '../shared/platform.ts';
import type { ActiveWindow } from '../shared/types.ts';
import { app } from './app-state.ts';
import { sendPetAgain } from './bubbles.ts';
import { h } from './dom.ts';
import { check, simulateWindow } from './session.ts';

const WINDOWS: Record<string, Partial<ActiveWindow>> = {
  Work: { processName: 'Code.exe', windowTitle: 'app.ts - pop_OUT - Visual Studio Code' },
  YouTube: { processName: 'msedge.exe', windowTitle: 'lofi hip hop - YouTube - Microsoft\u200b Edge' },
  Discord: { processName: 'Discord.exe', windowTitle: '#general - Discord' },
  Unknown: { processName: 'paint.exe', windowTitle: 'Untitled - Paint' },
  Away: { processName: 'Code.exe', windowTitle: 'app.ts - pop_OUT - Visual Studio Code', idleSeconds: 3600 },
};

const SYSTEMS: Record<string, PlatformInfo> = {
  linux: { ...EVERYTHING, system: 'linux', networkBlock: false },
  macos: { ...EVERYTHING, system: 'macos', networkBlock: false, sees: 'apps' },
  wayland: {
    ...EVERYTHING, system: 'linux', networkBlock: false, sees: 'nothing', floatingPet: false, tray: false,
    putAway: false, closeApps: false, goBack: false, hotkeys: false,
  },
};

interface PetPage extends Window {
  popOut: { receive: typeof previewReceive; connect: typeof connectPreview };
}

export async function startPreview(): Promise<void> {
  setPlatform(SYSTEMS[new URLSearchParams(window.location.search).get('system') ?? ''] ?? null);
  let inFront = WINDOWS.Work;
  simulateWindow(() => ({ processName: '', windowTitle: '', exePath: '', isSelf: false, idleSeconds: 0, timestamp: Date.now(), sees: can().sees, ...inFront }));

  const buttons = Object.entries(WINDOWS).map(([name, win]) =>
    h('button', {
      onclick: () => {
        inFront = win;
        void check(true, name === 'Away');
      },
    }, name),
  );
  const frame = h('iframe', { title: 'Pet', src: 'overlay.html' });
  const small = () => app.state.settings.petSize;
  const size = (extra: number) => {
    const pet = { sm: 96, md: 144, lg: 192 }[small()];
    frame.style.width = `${extra ? 376 : pet + 8}px`;
    frame.style.height = `${pet + 30 + extra}px`;
  };
  document.body.append(
    h('style', {}, `
      .preview-pet { position: fixed; right: 18px; bottom: 12px; z-index: 9; border: 0; color-scheme: light dark; }
      .preview-apps { position: fixed; right: 18px; top: 12px; z-index: 9; display: grid; gap: 6px; font: 14px system-ui; }
      .preview-apps button { border: 1px solid; background: none; color: inherit; font: inherit; }
      @media (min-width: 1300px) { .app { width: 940px; height: 680px; } }
      @media (max-width: 1299px) { .preview-pet, .preview-apps { visibility: hidden; } }`),
    h('div.preview-apps', {}, 'In front:', buttons),
  );
  frame.className = 'preview-pet';
  size(0);

  const ready = new Promise<PetPage>((done) => {
    window.addEventListener('message', (e) => {
      if (e.origin === window.location.origin && e.data === 'pop-out-pet') done(frame.contentWindow as PetPage);
    });
  });
  document.body.append(frame);
  const { popOut } = await ready;
  connectPreview((event, detail) => {
    if (event === 'bubble-closed') size(0);
    popOut.receive(event, detail);
  });
  popOut.connect((event, detail) => {
    if (event === 'overlay-size') size(detail as number);
    else if (event === 'bubble-closed') size(0);
    else previewReceive(event, detail);
  });
  sendPetAgain();
}
