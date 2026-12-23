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
  const clip = (r: Rect) => ({ x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top });
  const colours = async (r: Rect) => {
    const png = await page.screenshot({ clip: clip(r) });
    return b.probe.evaluate(async (data) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const g = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
      g.drawImage(bitmap, 0, 0);
      const { data: px } = g.getImageData(0, 0, bitmap.width, bitmap.height);
      const found = new Set<number>();
      for (let i = 0; i < px.length; i += 4) found.add((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]);
      return found.size;
    }, png.toString('base64'));
  };
  assert.ok((await colours(boxes.pet[0])) >= 5, 'the pet is drawn, not an empty box');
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

  // And with nobody in the way, the same button works.
  await page.evaluate(() => document.querySelector('iframe')!.remove());
  const again = await nudge(page);
  await page.mouse.click(...middle(again.plain[0]));
  await waitFor('the profile', answered, ([, , always]) => always === true);
  await page.close();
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
