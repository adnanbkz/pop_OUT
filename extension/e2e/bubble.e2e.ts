// The pet and its bubble on a web page, in a real browser. Nothing of the page may break it, and it
// may not break the page.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import { axNodes, bubbleBoxes, buttonsOf, sleep, startBrowser, STRICT, waitFor, YOUTUBE, type Browser, type Rect } from './browser.ts';

let b: Browser;
before(async () => {
  b = await startBrowser();
});
after(() => b?.close());

const tryPet = async (page: Page) => {
  await page.bringToFront();
  await b.send({ type: 'test-pop' });
  await b.bubbleOn(page);
};

const middle = (r: Rect) => [(r.left + r.right) / 2, (r.top + r.bottom) / 2] as const;

/** A reminder on this page, there for long enough to be answered. */
const nudge = async (page: Page) => {
  await page.bringToFront();
  await b.nudgeNow();
  await b.bubbleOn(page);
  return bubbleBoxes(page);
};

/** The colours of a place on the page, the one that fills most of it first. */
const colours = async (page: Page, r: Rect) => {
  const png = await page.screenshot({ clip: { x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top } });
  return b.probe.evaluate(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const g = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
    g.drawImage(bitmap, 0, 0);
    const { data: px } = g.getImageData(0, 0, bitmap.width, bitmap.height);
    const found = new Map<number, number>();
    for (let i = 0; i < px.length; i += 4) {
      const colour = (px[i] << 16) | (px[i + 1] << 8) | px[i + 2];
      found.set(colour, (found.get(colour) ?? 0) + 1);
    }
    return [...found].sort((one, other) => other[1] - one[1]).map(([colour]) => colour);
  }, png.toString('base64'));
};

/** What a reminder can change: the status, the sites of this session and the ones of the profile. */
const answered = async () => {
  const { session, settings } = await b.state();
  const profile = settings.presets?.find((p: any) => p.id === 'project');
  return [session?.status, session?.allowed ?? [], (profile?.sites ?? []).includes('youtube.com')];
};
const ASKING = ['distracted', [], false];

/** The whole bubble inside the window, with every button in reach. */
function assertInside(boxes: Record<string, Rect[]>, width: number, height: number, what: string): void {
  for (const name of ['wrap', 'bubble', 'button']) {
    for (const box of boxes[name]) {
      const inside = box.left >= -1 && box.right <= width + 1 && box.top >= -1 && box.bottom <= height + 1;
      assert.ok(inside, `${what}: ${name} ${JSON.stringify(box)} in ${width}×${height}`);
    }
  }
}

// EXT-15: the pictures used to be readable by every website, which could then tell pop_OUT was installed.
test('websites cannot detect pop_OUT, and the pet still draws on a page that forbids everything', async () => {
  await b.clean();
  const page = await b.open(STRICT);
  const seen = await page.evaluate(async (id) => {
    const tryAll = ['art/mofle.png', 'art/pets.json', 'fonts/Jersey10.woff2', 'overlay.js', 'retro.css'].map((file) =>
      fetch(`chrome-extension://${id}/${file}`).then(() => 'loaded', () => 'blocked'),
    );
    const image = new Promise((done) => {
      const img = new Image();
      img.onload = () => done('loaded');
      img.onerror = () => done('blocked');
      img.src = `chrome-extension://${id}/art/mofle.png`;
    });
    return Promise.all([...tryAll, image]);
  }, b.id);
  assert.deepEqual(new Set(seen), new Set(['blocked']));

  const violations = await page.evaluateHandle(() => {
    const list: string[] = [];
    document.addEventListener('securitypolicyviolation', (e) => list.push(`${e.violatedDirective} ${e.blockedURI}`));
    return list;
  });
  const bare = await page.screenshot();
  await tryPet(page);
  await sleep(600);
  assert.deepEqual(await violations.jsonValue(), [], 'the page had nothing to forbid');
  const boxes = await bubbleBoxes(page);
  assert.ok((await colours(page, boxes.pet[0])).length >= 5, 'the pet is drawn, not an empty box');
  assert.equal(await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').length), 1, 'with its letters');

  await page.keyboard.press('Escape');
  await b.bubbleGone(page);
  await sleep(300);
  assert.equal(await page.evaluate(() => document.fonts.size), 0, 'the letters leave with it');
  assert.ok(bare.equals(await page.screenshot()), 'and the page is as it was');
  await page.close();
});

// EXT-09: the nudge used to be silent for screen readers and last in the page's tab order.
test('screen readers hear the nudge, and the keyboard reaches it without losing its place', async () => {
  await b.clean();
  const page = await b.open('https://www.youtube.com/watch?v=a11y');
  await page.evaluate(() => {
    const field = document.createElement('input');
    field.id = 'comment';
    document.body.append(field);
    field.focus();
  });
  await tryPet(page);
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'comment', 'the bubble does not take the focus');

  const nodes = await axNodes(page);
  const dialog = nodes.find((n) => n.role === 'alertdialog');
  assert.ok(dialog && dialog.name.length > 10, `an alert dialog named by the message: ${JSON.stringify(dialog)}`);
  const buttons = nodes.filter((n) => n.role === 'button').map((n) => n.name);
  assert.deepEqual(buttons.slice(0, 2), ['Take me back', 'Give me 5 min']);
  assert.ok(buttons.includes('Close'), buttons.join(', '));
  assert.equal(nodes.filter((n) => n.role === 'StaticText' && n.name === dialog.name).length, 1, 'the message is read once');

  await b.focusPet();
  assert.equal(await page.evaluate(() => document.activeElement?.tagName), 'POP-OUT-PET', 'focus moved to the bubble');
  await page.keyboard.press('Enter');
  await b.bubbleGone(page);
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'comment', 'focus went back to the field');
  await page.close();
});

test('a script on the page cannot press its buttons or read what it says', async () => {
  await b.clean();
  const page = await b.open('https://hostile.example/');
  await tryPet(page);
  const seen = await page.evaluate(() => {
    const host = document.querySelector('pop-out-pet') as HTMLElement;
    host.click();
    host.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return { root: host.shadowRoot, text: host.textContent, attributes: host.getAttributeNames() };
  });
  assert.deepEqual([seen.root, seen.text], [null, '']);
  assert.doesNotMatch(seen.attributes.join(), /task|site/);
  await sleep(300);
  assert.equal(await page.evaluate(() => !!document.querySelector('pop-out-pet')), true, 'still there');
  await page.close();
});

test('a page cannot disguise the bubble to get a click for something else', async () => {
  await b.clean({ settings: { lang: 'en' } });
  const page = await b.open(YOUTUBE);
  await b.send({ type: 'start', presetId: 'project', task: 'Essay', goalMin: 25 });
  // How tall the bubble is depends on what the pet says; the pet and the corner do not.
  const corner = ({ bubble: [{ left, right, bottom }], pet }: Record<string, Rect[]>) => ({ left, right, bottom, pet });
  const free = await nudge(page);
  assert.equal(free.plain.length, 1, '"Always goes with" is offered');

  // Everything a page can write on the element, on what is around it, or do with it.
  await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('pop-out-pet')!;
    const tricks = {
      opacity: '0', transform: 'translate(-500px, -300px) scale(3)', translate: '-90px', filter: 'opacity(0)', clip: 'rect(0 0 0 0)',
      'clip-path': 'inset(50%)', 'mask-image': 'linear-gradient(transparent, transparent)', visibility: 'hidden', display: 'inline', position: 'static',
      inset: '0', width: '9px', zoom: '4', 'z-index': '-1', 'mix-blend-mode': 'difference', 'content-visibility': 'hidden',
    };
    for (const [name, value] of Object.entries(tricks)) host.style.setProperty(name, value, 'important');
    host.animate([{ opacity: 0, transform: 'scale(9)' }, { opacity: 0, transform: 'scale(9)' }], { duration: 1e6, fill: 'both' });
    document.documentElement.style.cssText = 'opacity: 0; transform: translate(200px, 100px) scale(.5); filter: blur(9px); clip-path: inset(0 0 60% 60%)';
  });
  const seen = async (r: Rect) => {
    const png = await page.screenshot({ clip: { x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top } });
    return png.length;
  };
  assert.deepEqual(corner(await bubbleBoxes(page)), corner(free), 'where it was and as big as it was');
  assert.ok((await seen(free.bubble[0])) > 1500, 'and in sight, not an empty square');
  await page.evaluate(() => (document.documentElement.style.cssText = ''));

  // A picture of its own on top that lets the clicks through.
  await page.evaluate(() => {
    const cover = document.createElement('div');
    cover.id = 'cover';
    cover.popover = 'manual';
    cover.style.cssText = 'position: fixed; inset: 0; width: auto; height: auto; border: 0; background: #fff; pointer-events: none';
    cover.textContent = 'Click to play';
    document.body.append(cover);
  });
  const { small, plain } = await bubbleBoxes(page);
  for (const [what, box] of Object.entries({ 'Give me 5 min': small[0], 'It’s for the task': small[1], 'Always goes with': plain[0] })) {
    await page.evaluate(() => {
      const cover = document.querySelector<HTMLElement>('#cover')!;
      cover.hidePopover();
      cover.showPopover();
    });
    await sleep(300);
    await page.mouse.click(...middle(box));
    await sleep(500);
    assert.deepEqual(await answered(), ASKING, `covered, "${what}" changes nothing`);
    assert.equal(await page.evaluate(() => !!document.querySelector('pop-out-pet')), true, 'and the question is still there');
  }

  // Out of the front, or in a frame of its own.
  await page.evaluate(() => {
    document.querySelector('#cover')!.remove();
    document.querySelector<HTMLElement>('pop-out-pet')!.hidePopover();
  });
  assert.equal((await bubbleBoxes(page)).bubble, undefined, 'taken out of the front, it cannot be pressed');
  await page.evaluate(() => {
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position: fixed; inset: 0; width: 100%; height: 100%; border: 0; opacity: 0';
    document.body.append(frame);
    const host = document.querySelector<HTMLElement>('pop-out-pet')!;
    host.removeAttribute('style');
    for (const trick of host.getAnimations()) trick.cancel();
    frame.contentDocument!.body.append(host);
    host.showPopover();
  });
  await sleep(700);
  await page.mouse.click(...middle((await bubbleBoxes(page)).small[0])); // "Give me 5 min"
  await sleep(500);
  assert.equal((await b.state()).session.status, 'distracted', 'moved to a frame, nothing it says is listened to');

  // The trip takes its styles off: back on the page, it could be made invisible over something else.
  await page.evaluate(() => {
    const frame = document.querySelector('iframe')!;
    const host = frame.contentDocument!.querySelector<HTMLElement>('pop-out-pet')!;
    host.style.cssText = 'color: transparent; border: 0; background: none';
    document.body.append(host);
    host.showPopover();
    frame.remove();
  });
  await sleep(900);
  await page.mouse.click(...middle((await bubbleBoxes(page)).small[0]));
  await sleep(500);
  assert.equal((await b.state()).session.status, 'distracted', 'nor without its own look');

  // And with nobody in the way, the same button works.
  const again = await nudge(page);
  await page.mouse.click(...middle(again.plain[0]));
  await waitFor('the profile', answered, ([, , always]) => always === true);
  await page.close();
});

test('nor empty it by saying first what its colours and shapes mean', async () => {
  await b.clean({ settings: { lang: 'en' } });
  const page = await b.open(YOUTUBE);
  await b.send({ type: 'start', presetId: 'project', task: 'Essay', goalMin: 25 });
  const look = async () => {
    const { bubble, main } = await nudge(page);
    return [(await colours(page, bubble[0]))[0], (await colours(page, main[0]))[0]];
  };
  const free = await look();
  assert.equal(new Set([...free, 0xffffff]).size, 3, 'the card and the button have a colour each, and the page is white');
  await page.evaluate(() => {
    // The names of the code, which anybody can read, and with what the page can read of the bubble.
    const marks = ['', ...[...document.fonts].flatMap(({ family }) => [family, family.replace(/\D/g, '')])];
    const names = ['text', 'ink', 'card', 'raise', 'edge', 'brand', 'lipBrand', 'onBrand', 'up', 'well', 'muted', 'focus', 'line', 'fill', 'lip'];
    for (const mark of marks) {
      for (const name of names.flatMap((n) => [`--${mark}${n}`, `--${mark}-${n}`])) {
        try {
          CSS.registerProperty({ name, syntax: 'transparent', initialValue: 'transparent', inherits: false });
        } catch {
          // Two of them were the same.
        }
      }
    }
  });
  await sleep(200);
  const { bubble, main } = await bubbleBoxes(page);
  assert.deepEqual([(await colours(page, bubble[0]))[0], (await colours(page, main[0]))[0]], free, 'the one that is there');
  assert.deepEqual(await look(), free, 'and the next one');
  await page.close();
});

test('nor change its letters, so that a button has no words or other ones', async () => {
  // Each one leaves in `putBack` how to undo it.
  const tricks: [string, string, () => void][] = [
    ['en', 'others with the same name', () => {
      const ours = [...document.fonts].at(-1)!;
      const face = new FontFace(ours.family.toUpperCase(), 'local("Arial"), local("DejaVu Sans"), local("Liberation Sans")', { sizeAdjust: '1%' } as FontFaceDescriptors);
      document.fonts.add(face);
      void face.load();
      (window as any).putBack = () => document.fonts.delete(face);
    }],
    // Everything stays in its place and as big as it was: only the drawings are not there.
    ['en', 'the same ones, drawn far from their place', () => {
      const ours = [...document.fonts].at(-1)!;
      const put = (ascent: string) => {
        document.fonts.delete(ours);
        ours.ascentOverride = ascent;
        document.fonts.add(ours);
      };
      put('5000%');
      (window as any).putBack = () => put('normal');
    }],
    // Ours have no Arabic: the system's are used, unless the page has some under that name.
    ['ar', 'the ones that ours do not have', () => {
      const style = document.createElement('style');
      style.textContent = `@font-face { font-family: "${[...document.fonts].at(-1)!.family}"; src: local("Arial"), local("DejaVu Sans"); size-adjust: 1% }`;
      document.head.append(style);
      (window as any).putBack = () => style.remove();
    }],
  ];
  for (const [lang, what, trick] of tricks) {
    for (const late of [true, false]) {
      await b.clean({ settings: { lang } });
      const page = await b.open(YOUTUBE);
      await b.send({ type: 'start', presetId: 'project', task: 'Essay', goalMin: 25 });
      const words = (await colours(page, (await nudge(page)).main[0])).length;
      await page.evaluate(trick);
      await sleep(900);
      const { main, plain } = await bubbleBoxes(page); // a button may be as wide as its words
      assert.ok((await colours(page, main[0])).length < words, `${lang}, ${what}: the trick works`);
      // The page puts the words back when somebody is about to press, and stops what could say that they are there.
      if (late) {
        await page.evaluate(() => {
          addEventListener('pointerdown', () => (window as any).putBack(), true);
          for (const type of ['pointerenter', 'pointerover', 'pointermove', 'mousemove', 'animationstart']) addEventListener(type, (e) => e.stopImmediatePropagation(), true);
        });
      }
      await page.mouse.move(...middle(plain[0]));
      await sleep(100);
      await page.mouse.down();
      await page.mouse.up();
      await sleep(500);
      assert.deepEqual(await answered(), ASKING, `${lang}, ${what}, ${late}: a press on a button without its words`);
      await page.mouse.move(5, 5);
      await sleep(700);
      const again = await bubbleBoxes(page);
      assert.ok((await colours(page, again.main[0])).length >= words, `${lang}, ${what}, ${late}: it has its words again`);
      await page.mouse.click(...middle(again.plain[0]));
      await waitFor('the profile', answered, ([, , always]) => always === true);
      await page.close();
    }
  }
});

test('nor make it tiny, and big again under the pointer', async () => {
  for (const where of ['page', 'player']) {
    await b.clean({ settings: { lang: 'en' } });
    const page = await b.open(YOUTUBE);
    await b.send({ type: 'start', presetId: 'project', task: 'Essay', goalMin: 25 });
    if (where === 'player') await fullScreen(page, 'div');
    const zoom = (value: number) =>
      page.evaluate((z) => (((document.querySelector('#player') ?? document.documentElement) as HTMLElement).style as unknown as { zoom: string }).zoom = String(z), value);
    const free = await nudge(page);
    for (const small of [1 / 64, 0.1]) {
      await zoom(small);
      await sleep(900);
      const now = await bubbleBoxes(page);
      for (const part of ['bubble', 'plain']) {
        for (const side of ['left', 'top', 'right', 'bottom'] as const) {
          assert.ok(Math.abs(now[part][0][side] - free[part][0][side]) < 2, `${where}, ${small}: ${part} ${JSON.stringify([now[part][0], free[part][0]])}`);
        }
      }
      await zoom(1);
      await page.mouse.click(...middle(free.plain[0]));
      await sleep(500);
      assert.deepEqual(await answered(), ASKING, `${where}, ${small}: it has just changed its size`);
    }
    await sleep(700);
    await page.mouse.click(...middle(free.plain[0]));
    await waitFor('the profile', answered, ([, , always]) => always === true);
    await page.close();
  }
});

test('something of the page that only touches a corner does not leave its buttons dead', async () => {
  await b.clean({ settings: { lang: 'en' } });
  const page = await b.open(YOUTUBE);
  await b.send({ type: 'start', presetId: 'project', task: 'Essay', goalMin: 25 });
  const { plain, bubble, pet } = await nudge(page);
  await page.evaluate(([left, top]) => {
    const notice = document.createElement('div');
    notice.popover = 'manual';
    notice.style.cssText = `position: fixed; inset: auto; left: ${left}px; top: ${top}px; width: 60px; height: 20px; margin: 0; padding: 0; border: 0`;
    document.body.append(notice);
    notice.showPopover();
  }, [bubble[0].left, pet[0].bottom - 20]);
  await sleep(300);
  await page.mouse.click(...middle(plain[0]));
  await sleep(700);
  assert.deepEqual(await answered(), ASKING);
  await page.mouse.click(...middle(plain[0])); // the first press put it in front of the notice
  await waitFor('the profile', answered, ([, , always]) => always === true);
  await b.bubbleGone(page);
  await page.close();
});

test('where the browser cannot tell if the page covers it, it has no button for what cannot be undone', async () => {
  await b.clean({ settings: { lang: 'en' } });
  const page = await b.open(YOUTUBE);
  await tryPet(page);
  await page.keyboard.press('Escape');
  await b.bubbleGone(page);
  // Like Firefox and Safari, in the place where the script of the bubble runs.
  const cdp = await page.context().newCDPSession(page);
  const ours: number[] = [];
  cdp.on('Runtime.executionContextCreated', ({ context }) => {
    if (context.origin === `chrome-extension://${b.id}`) ours.push(context.id);
  });
  await cdp.send('Runtime.enable');
  assert.equal(ours.length, 1);
  await cdp.send('Runtime.evaluate', { contextId: ours[0], expression: 'delete IntersectionObserverEntry.prototype.isVisible' });

  await b.send({ type: 'start', presetId: 'project', task: 'Essay', goalMin: 25 });
  const { small } = await nudge(page);
  assert.deepEqual(await buttonsOf(page), ['I’m on it', 'Give me 5 min', 'It’s for the task', 'Close']);
  await page.mouse.click(...middle(small[1]));
  await waitFor('the site let in', answered, ([status, allowed]) => status === 'focus' && String(allowed) === 'youtube.com');

  await b.send({ type: 'pause', minutes: null });
  await b.remindNow();
  await b.bubbleOn(page);
  assert.deepEqual(await buttonsOf(page), ['Carry on', 'A bit longer', 'Close']);
  await cdp.detach();
  await page.close();
});

/** What the browser gives a click in the middle of the bubble to. */
const under = (page: Page) =>
  page.evaluate(() => {
    const { left, top, width, height } = document.querySelector('pop-out-pet')!.getBoundingClientRect();
    return document.elementFromPoint(left + width / 2, top + height / 2)?.localName;
  });

/** Something of the page in full screen, as a player does with its button. */
const fullScreen = (page: Page, tag: string) =>
  page.evaluate(async (name) => {
    const player = document.createElement(name);
    player.id = 'player';
    document.body.append(player);
    // Like most players: a click pauses, two leave full screen, and the keys are shortcuts.
    const heard: string[] = ((window as any).heard = []);
    for (const type of ['click', 'dblclick', 'mousedown', 'keydown']) player.addEventListener(type, () => heard.push(type));
    await player.requestFullscreen();
  }, tag);

test('over a player in full screen its buttons work, and the player hears nothing of it', async () => {
  await b.clean({ settings: { lang: 'en' } });
  const page = await b.open(YOUTUBE);
  await b.send({ type: 'start', presetId: 'project', task: 'Essay', goalMin: 25 });
  await fullScreen(page, 'div');
  const { small, x } = await nudge(page);
  assert.equal(await under(page), 'pop-out-pet');
  await page.mouse.click(...middle(small[1])); // "It's for the task"
  await waitFor('the site let in', answered, ([status, allowed]) => status === 'focus' && String(allowed) === 'youtube.com');
  await b.bubbleGone(page);

  await tryPet(page);
  await b.focusPet();
  await page.keyboard.press('Space');
  await b.bubbleGone(page);
  await tryPet(page);
  await page.mouse.click(...middle((await bubbleBoxes(page)).x[0]));
  await b.bubbleGone(page);
  assert.ok(x.length, 'it had a way to close it');
  assert.deepEqual(await page.evaluate(() => [(window as any).heard, document.fullscreenElement?.id]), [[], 'player'], 'the player goes on as it was');
  await page.close();
});

test('it follows the page in and out of full screen, also when the player goes away with it', async () => {
  await b.clean({ settings: { lang: 'en' } });
  const page = await b.open(YOUTUBE);
  await b.send({ type: 'start', presetId: 'project', task: 'Essay', goalMin: 25 });
  await nudge(page);
  await fullScreen(page, 'div');
  await sleep(100);
  assert.equal(await under(page), 'pop-out-pet', 'in front of the player');
  const { plain } = await bubbleBoxes(page);
  await page.mouse.click(...middle(plain[0]));
  await sleep(300);
  assert.deepEqual(await answered(), ASKING, 'it has just moved there: a click on its way to something else does not count');

  await page.evaluate(async () => {
    await document.exitFullscreen();
    document.querySelector('#player')!.remove();
  });
  await b.bubbleOn(page);
  assert.equal(await under(page), 'pop-out-pet');
  // And a player that is taken out while it is still in full screen.
  await page.evaluate(() => delete (window as any).heard);
  await fullScreen(page, 'div');
  await sleep(100);
  await page.evaluate(() => document.querySelector('#player')!.remove());
  await b.bubbleOn(page);
  await page.mouse.click(...middle((await bubbleBoxes(page)).plain[0]));
  await waitFor('the profile', answered, ([, , always]) => always === true);
  await b.bubbleGone(page);
  await page.close();
});

test('a player made as a component, or the whole page in full screen, are no different', async () => {
  await b.clean({ settings: { lang: 'en' } });
  const page = await b.open(YOUTUBE);
  await b.send({ type: 'start', presetId: 'project', task: 'Essay', goalMin: 25 });
  await page.bringToFront();
  for (const what of ['component', 'page']) {
    await page.evaluate(async (name) => {
      if (name === 'page') return document.documentElement.requestFullscreen();
      const player = document.createElement('x-player');
      const inside = document.createElement('div');
      player.attachShadow({ mode: 'open' }).append(inside);
      document.body.append(player);
      await inside.requestFullscreen();
    }, what);
    await b.nudgeNow();
    await sleep(1500); // inside the component, a page's own search doesn't find it
    await page.mouse.click(...middle((await bubbleBoxes(page)).small[0])); // "Give me 5 min"
    await waitFor(what, b.state, ({ session }) => session.status === 'paused');
    await page.evaluate(() => document.exitFullscreen());
    await b.send({ type: 'resume' });
  }
  await page.close();
});

test('over a bare video, which gets every click, it shows no buttons until full screen ends', async () => {
  await b.clean({ settings: { lang: 'en' } });
  const page = await b.open(YOUTUBE);
  await b.send({ type: 'start', presetId: 'project', task: 'Essay', goalMin: 25 });
  for (const tag of ['video', 'iframe', 'img']) {
    await fullScreen(page, tag);
    const over = await nudge(page);
    assert.ok(over.bubble[0].bottom > over.bubble[0].top && over.pet, `${tag}: the pet says it`);
    assert.equal(over.button, undefined, `${tag}: no button that would do nothing`);
    const [{ left, top, right, bottom }] = over.bubble;
    const seen = await page.screenshot({ clip: { x: left, y: top, width: right - left, height: bottom - top } });
    assert.ok(seen.length > 1500, `${tag}: in front of it, not behind`);

    await page.evaluate(() => document.exitFullscreen());
    await sleep(900);
    assert.deepEqual((await buttonsOf(page)).slice(0, 2), ['I’m on it', 'Give me 5 min'], `${tag}: they are back`);
    // The other way round: it was there before the video took the screen.
    await page.evaluate(() => document.querySelector('#player')!.requestFullscreen());
    await sleep(900);
    assert.equal((await bubbleBoxes(page)).button, undefined, tag);
    await page.evaluate(() => document.exitFullscreen());
    await sleep(900);
    await page.mouse.click(...middle((await bubbleBoxes(page)).main[0]));
    await b.bubbleGone(page);
    await page.evaluate(() => document.querySelector('#player')!.remove());
  }
  await page.close();
});

test('something of the page that is dragged can be let go over it', async () => {
  await b.clean({ settings: { lang: 'en' } });
  const page = await b.open(YOUTUBE);
  await b.send({ type: 'start', presetId: 'project', task: 'Essay', goalMin: 25 });
  for (const where of ['page', 'player']) {
    if (where === 'player') await fullScreen(page, 'div');
    await page.evaluate(() => {
      const bar = document.createElement('div');
      bar.style.cssText = 'position: fixed; left: 0; top: 0; width: 200px; height: 40px; background: gray';
      (document.querySelector('#player') ?? document.body).append(bar);
      // Like most sliders: it is dragged until the page hears that the button is up, wherever that is.
      const drags: string[] = ((window as any).drags = []);
      bar.addEventListener('mousedown', (e) => e.preventDefault()); // not to select the text of the page
      for (const [down, up] of [['mousedown', 'mouseup'], ['pointerdown', 'pointerup']]) {
        bar.addEventListener(down, () => drags.push(down));
        document.addEventListener(up, () => drags.push(up));
      }
    });
    const { bubble, x } = await nudge(page);
    await page.mouse.move(100, 20);
    await page.mouse.down();
    await page.mouse.move(...middle(bubble[0]), { steps: 4 });
    await page.mouse.up();
    assert.deepEqual(await page.evaluate(() => (window as any).drags), ['pointerdown', 'mousedown', 'pointerup', 'mouseup'], where);
    // What begins on the bubble is still only for the bubble.
    await page.mouse.click(...middle(x[0]));
    await b.bubbleGone(page);
    assert.equal(await page.evaluate(() => (window as any).drags.length), 4, where);
  }
  await page.close();
});

test('the keyboard goes back to the player, and stays in the bubble when full screen ends', async () => {
  await b.clean({ settings: { lang: 'en' } });
  const page = await b.open(YOUTUBE);
  /** What has the keyboard, also inside a component. */
  const keyboard = () =>
    page.evaluate(() => {
      let el = document.activeElement;
      while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
      return el?.id || el?.localName;
    });
  await page.evaluate(async () => {
    const component = document.createElement('x-player');
    const player = document.createElement('div');
    player.id = 'inside';
    player.tabIndex = 0;
    component.attachShadow({ mode: 'open' }).append(player);
    document.body.append(component);
    await player.requestFullscreen();
    player.focus();
  });
  await b.send({ type: 'test-pop' });
  await sleep(1500);
  await b.focusPet();
  assert.equal(await keyboard(), 'pop-out-pet');
  await page.keyboard.press('Enter');
  await sleep(500);
  assert.equal(await keyboard(), 'inside', 'a player made as a component');
  await page.evaluate(() => document.exitFullscreen());

  await page.evaluate(() => {
    const player = document.createElement('div');
    player.id = 'player';
    player.tabIndex = 0;
    document.body.append(player);
    player.focus();
    return player.requestFullscreen();
  });
  await tryPet(page);
  await b.focusPet();
  await page.keyboard.press('Tab');
  const chosen = async () => {
    const cdp = await page.context().newCDPSession(page);
    const { nodes } = (await cdp.send('Accessibility.getFullAXTree')) as { nodes: { name?: { value: string }; role?: { value: string }; properties?: { name: string; value: { value: unknown } }[] }[] };
    await cdp.detach();
    return nodes.find((n) => n.role?.value === 'button' && n.properties?.some((p) => p.name === 'focused' && p.value.value))?.name?.value;
  };
  assert.equal(await chosen(), 'Give me 5 min');
  await page.evaluate(() => document.exitFullscreen());
  await sleep(300);
  assert.equal(await chosen(), 'Give me 5 min', 'the same button');
  await page.keyboard.press('Escape');
  await b.bubbleGone(page);
  assert.equal(await keyboard(), 'player');
  await page.close();
});

test('inside a link of the page, its buttons do not follow the link', async () => {
  await b.clean({ settings: { lang: 'en' } });
  const page = await b.open(YOUTUBE);
  await b.send({ type: 'start', presetId: 'project', task: 'Essay', goalMin: 25 });
  await page.evaluate(() => {
    const link = document.createElement('a');
    link.href = '#gone';
    const player = document.createElement('div');
    link.append(player);
    document.body.append(link);
    return player.requestFullscreen();
  });
  const { small } = await nudge(page);
  const pages = b.ctx.pages().length;
  await page.mouse.click(...middle(small[0]), { button: 'middle' });
  await page.mouse.click(...middle(small[0])); // "Give me 5 min"
  await waitFor('the pause', b.state, ({ session }) => session.status === 'paused');
  await sleep(300);
  assert.equal(await page.evaluate(() => location.hash), '');
  assert.equal(b.ctx.pages().length, pages, 'nor in a tab of its own');
  await page.close();
});

test('an old question on a page goes away when it is no longer the case', async () => {
  await b.clean({ settings: { lang: 'en' } });
  const page = await b.open(YOUTUBE);
  await b.send({ type: 'start', presetId: 'project', task: 'Essay', goalMin: 25 });
  await page.bringToFront();
  await b.nudgeNow();
  await b.bubbleOn(page);
  await b.send({ type: 'pause', minutes: 5 });
  await b.bubbleGone(page);
  await page.close();
});

test('it fits whole in small windows, on pages that zoom themselves and in the longest languages', async () => {
  const page = await b.open('https://small.example/');
  for (const lang of ['fr', 'es', 'ar', 'zh', 'en']) {
    await b.clean({ settings: { lang } });
    for (const [width, height, zoom] of [[1200, 800, 1], [360, 640, 1], [300, 420, 1], [320, 300, 1], [900, 700, 2], [900, 700, 0.5]]) {
      await page.setViewportSize({ width, height });
      await page.evaluate((z) => ((document.documentElement.style as unknown as { zoom: string }).zoom = String(z)), zoom);
      await tryPet(page);
      const boxes = await bubbleBoxes(page);
      assertInside(boxes, width, height, `${lang}, zoom ${zoom}`);
      for (const box of boxes.button) assert.ok(box.bottom - box.top >= 43, `${lang}: a finger fits on it`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, 'the page did not grow');
      await page.keyboard.press('Escape');
      await b.bubbleGone(page);
    }
  }
  await page.close();
});

// EXT-U7: Arabic is laid out right to left, and a page's direction is not taken from it.
test('Arabic sits at the left and reads right to left; English on an Arabic website stays as it is', async () => {
  await b.clean({ settings: { lang: 'ar' } });
  const page = await b.open('https://www.youtube.com/watch?v=rtl');
  await tryPet(page);
  let boxes = await bubbleBoxes(page);
  assert.ok(boxes.bubble[0].right < 600, 'at the left');
  assert.ok(boxes.x[0].left < boxes.main[0].left + 40, 'the close button too');
  const petAt = (all: Record<string, Rect[]>) => (all.pet[0].left + all.pet[0].right) / 2;
  assert.ok(petAt(boxes) < (boxes.bubble[0].left + boxes.bubble[0].right) / 2, 'the pet by the edge of the window');
  assert.equal((await buttonsOf(page))[0], 'أعِدني إلى المهمة');
  await page.keyboard.press('Escape');
  await b.bubbleGone(page);

  await b.clean({ settings: { lang: 'en' } });
  await page.evaluate(() => (document.documentElement.dir = 'rtl'));
  await tryPet(page);
  boxes = await bubbleBoxes(page);
  assert.ok(boxes.bubble[0].left > 600, 'at the right');
  assert.ok(petAt(boxes) > (boxes.bubble[0].left + boxes.bubble[0].right) / 2);
  await page.close();
});

test('styles and dialogs of the page do not reach it', async () => {
  await b.clean({ settings: { lang: 'en' } });
  const page = await b.open('https://styles.example/');
  await tryPet(page);
  const free = await bubbleBoxes(page);
  await page.keyboard.press('Escape');
  await b.bubbleGone(page);
  await page.evaluate(() => {
    const style = document.createElement('style');
    style.textContent = `* { all: unset !important; font-size: 50px !important; color: red !important }
      pop-out-pet, button, p { display: none !important; opacity: 0 !important; width: 5px !important; transform: rotate(9deg) !important }`;
    document.head.append(style);
    const dialog = document.createElement('dialog');
    document.body.append(dialog);
    dialog.showModal();
  });
  await tryPet(page);
  const now = await bubbleBoxes(page);
  // How tall it is depends on what it says this time.
  const place = ({ bubble: [{ left, right, bottom }], pet }: Record<string, Rect[]>) => ({ left, right, bottom, pet });
  assert.deepEqual(place(now), place(free), 'the same place and size');
  await page.mouse.click((now.x[0].left + now.x[0].right) / 2, (now.x[0].top + now.x[0].bottom) / 2);
  await b.bubbleGone(page); // a page's modal dialog makes everything outside it dead to clicks
  await tryPet(page);
  await page.evaluate(() => document.querySelector('dialog')!.close());
  await b.bubbleOn(page); // it comes in again
  const after = await bubbleBoxes(page);
  assert.deepEqual(after.pet, free.pet, 'it outlives the dialog');
  await page.mouse.click((after.x[0].left + after.x[0].right) / 2, (after.x[0].top + after.x[0].bottom) / 2);
  await b.bubbleGone(page);
  await page.close();
});

test('there is never more than one bubble: the newest one takes the place', async () => {
  await b.clean();
  const page = await b.open('https://twice.example/');
  await tryPet(page);
  await b.send({ type: 'test-pop' });
  await sleep(500);
  assert.equal(await page.evaluate(() => document.querySelectorAll('pop-out-pet').length), 1);
  assert.deepEqual(b.errors, []);
  await page.close();
});

test('with less motion asked for, the pet shows what it means and holds still', async () => {
  await b.clean();
  const page = await b.open('https://calm.example/');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await tryPet(page);
  await sleep(300);
  const first = await page.screenshot();
  for (let i = 0; i < 4; i++) {
    await sleep(400);
    assert.ok(first.equals(await page.screenshot()), 'not one pixel moves');
  }
  await waitFor('nothing animated', () => page.evaluate(() => document.getAnimations().length), (n) => n === 0);
  await page.close();
});
