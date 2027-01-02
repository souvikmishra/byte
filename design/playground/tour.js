'use strict';
// The phone's tour: ?tour=1 shows only the made-up page, close up, and the embedding page says which
// scene to show ({ byteScene: 3 }) as the visitor scrolls; -1 is the plain feed, before the first. Every scene is BYTE itself: its settings
// are written and its own buttons are pressed; here is only the order, and where to look.
const TOUR = opts.get('tour') === '1', TOUR_W = 944;
const tour = (() => {
  if (!TOUR) return null;
  const view = el('view'), frame = el('page'), doc = () => frame.contentDocument;
  const q = s => doc().querySelector(s), HOME = 'ytd-browse[page-subtype=home] ';
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = ms => new Promise(done => setTimeout(done, ms));
  let turn = 0, seen = null, at = null;

  // The camera: a part of the page, as wide as the window. Only a transform moves. BYTE's panels need
  // some height, so a low window shows more of the page on both sides instead, but never YouTube's side menu.
  const RAIL = 78;
  const zoom = w => Math.min(view.clientWidth / w, view.clientHeight / (w * 1.18));
  function look({ x, y, w, top = 0 }, quick) {
    at = { x, y, w, top };
    const k = zoom(w), seenW = view.clientWidth / k;
    x = Math.max(RAIL, Math.min(x - (seenW - w) / 2, TOUR_W - seenW));
    frame.style.transition = quick || calm ? 'none' : 'transform 800ms cubic-bezier(.2, .8, .2, 1)';
    frame.style.transform = `translate(${-x * k}px, ${-y * k + top}px) scale(${k})`;
  }
  const LEFT = { x: RAIL, y: 62, w: 440 };

  const all = s => [...doc().querySelectorAll(s)];
  const fire = (node, type, more) => node.dispatchEvent(new (frame.contentWindow.PointerEvent)(type, { bubbles: true, composed: true, button: 0, pointerType: 'mouse', ...more }));
  const press = (s, test = () => true) => {
    const b = all(s).find(test);
    if (!b) return false;
    fire(b, 'pointerdown'); fire(b, 'pointerup');
    b.click();
    doc().activeElement?.blur(); // nobody is at the keyboard, so no focus ring
    return true;
  };
  const isOpen = s => q(s)?.getAttribute('aria-expanded') === 'true';
  async function sortBy(test, slow, live = () => true) {
    if (!isOpen('.byte-sort')) press('.byte-sort');
    await wait(slow);
    if (live()) press('.byte-sort-menu [role^=menuitem]', test);
  }
  const tools = open => { if (isOpen('.byte-ib-load') !== open) press('.byte-ib-load'); };
  const channels = open => { if (isOpen('.byte-ib-toggle') !== open) press('.byte-ib-toggle'); };
  // Whatever Curate is doing: what it took comes back, unless it is done.
  const dockButton = name => press('#byte-curate .byte-dk:not([inert]) button', b => b.textContent === name);
  // Undo and the review lead back to picking, which then has to be cancelled.
  function endCurate(steps = 4) {
    const inDock = '#byte-curate .byte-dk:not([inert]) ';
    if (!steps || !q(`${inDock}button`)) return;
    dockButton('Undo') || dockButton('Stop') || dockButton('Cancel') || press(`${inDock}[aria-label=Close], ${inDock}[aria-label^=Back]`);
    const mine = turn;
    setTimeout(() => { if (mine === turn && seen !== SCENES.length - 1) endCurate(steps - 1); }, 60);
  }

  async function curate(live) {
    const pause = async ms => { await wait(ms); return live(); };
    tools(true); if (!await pause(350)) return;
    press('#byte-tool-curate'); if (!await pause(500)) return;
    press('.byte-see button', b => b.textContent === 'Start picking'); if (!await pause(60)) return;
    channels(false); // Curate opens it, and there is no room for it here
    if (!await pause(900)) return;
    const cards = all(`${HOME}ytd-rich-item-renderer`).filter(c => { const r = c.getBoundingClientRect(); return r.width && r.left > CARDS.x && r.right < CARDS.x + CARDS.w; })
      .sort((a, b) => { const p = a.getBoundingClientRect(), q = b.getBoundingClientRect(); return p.top - q.top || p.left - q.left; }).slice(0, 2);
    for (const [i, card] of cards.entries()) {
      fire(card.querySelector('h3'), 'pointerover'); if (!await pause(650)) return;
      press(`.byte-ask button[data-act="${i ? 'stop' : 'less'}"]`); if (!await pause(650)) return;
    }
    dockButton('Review'); if (!await pause(1300)) return;
    const remove = q('#byte-curate .byte-dk:not([inert]) .byte-big');
    if (remove) fire(remove, 'pointerdown');
  }

  const SET = { list: S.LIST_VIEW, calm: S.CALM_TITLES };
  const CARDS = { x: 256, y: 104, w: 456 }; // the middle columns, above Curate's panel
  const rows = { x: 88, y: 92, w: 436 };
  const SCENES = [
    { is: { list: false, calm: false }, look: () => look(LEFT), then: { list: true }, pause: 1100, after: () => look(rows) },
    { is: { list: true, calm: false }, look: () => look({ ...rows, w: 360 }), then: { calm: true }, pause: 1200 },
    { is: { list: true, calm: true }, sorted: true, look: () => look({ x: TOUR_W - 482, y: 62, w: 476 }), act: live => wait(700).then(() => live() && sortBy(b => b.textContent.startsWith('Shortest'), 900, live)) },
    { is: { list: false, calm: true }, look: () => look({ x: 84, y: 62, w: 430 }), act: () => wait(650).then(() => channels(seen === 3)) },
    { is: { list: false, calm: true }, look: () => look({ x: 190, y: 94, w: 460 }), async act(live) {
      tools(true); await wait(700); if (!live()) return;
      press('#byte-tool-analyze'); await wait(500); if (!live()) return;
      press('.byte-go');
    } },
    { is: { list: false, calm: true }, look: () => look(CARDS), act: curate },
  ];

  const PLAIN = { is: SCENES[0].is, look: SCENES[0].look };
  const put = is => write(Object.fromEntries(Object.entries(is).map(([k, v]) => [SET[k], v])));
  async function show(n) {
    const scene = n < 0 ? PLAIN : SCENES[n];
    if (!scene || n === seen || !doc()?.querySelector(HOME)) return;
    const mine = ++turn, live = () => mine === turn, isFirst = seen === null;
    seen = n;
    endCurate();
    tools(false);
    channels(false);
    if (isOpen('.byte-sort')) press('.byte-sort');
    put(scene.is);
    scene.look();
    if (isFirst) look(at, true);
    // Waited for: Tools, which two scenes open, would close the menu before its first line is pressed.
    if (!scene.sorted && q('.byte-sort[data-sorted]')) await sortBy((b, i) => i === 0, 0, live);
    if (!live()) return;
    if (scene.then) { await wait(scene.pause); if (live()) { put(scene.then); scene.after?.(); } }
    if (live() && scene.act) await scene.act(live);
  }
  function size() {
    Object.assign(frame.style, { width: `${TOUR_W}px`, height: `${Math.ceil(view.clientHeight / zoom(CARDS.w)) + CARDS.y}px` });
    if (at) look(at, true);
  }
  return { show, size };
})();
if (TOUR) {
  document.documentElement.classList.add('tour');
  data[S.GRID] = 4;
  addEventListener('message', e => { if (e.source === parent && e.data && Number.isInteger(e.data.byteScene)) tour.show(e.data.byteScene); });
}
