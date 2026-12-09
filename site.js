// The home page's behaviour (see build-site.ts for its parts): sections rising into view, the navigation bar, the
// opening's iPhone, the film and the tours, the iPhone Duo, the watch, the gallery wall with its lightbox, and sharing.
// The 3D devices come from devices.js; where WebGL is missing (or devices.js cannot load) the same parts drive the
// flat screens the page already shows, so every feature stays visible.
import { assetUrl } from './assets.js?v=8c9e913a9eba';
import { paintTimer, countdown, SIMMER_SECONDS } from './demo-timer.js?v=818930ba69aa';

const REDUCED_MOTION = matchMedia('(prefers-reduced-motion: reduce)').matches;
/** How long each screen of a feature stays before the next one. */
const SCREEN_STAY_MS = 3200;

const readJson = (id) => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`the page has no #${id} data block`);
  return JSON.parse(element.textContent);
};

/**
 * Shows each name in turn, starting now, as show(name, index, first); returns a function that stops it. A hidden tab
 * keeps its place.
 */
function cycleScreens(screens, show, element) {
  show(screens[0], 0, true);
  if (screens.length < 2) return () => {};
  let index = 0;
  let visible = false;
  let timer;
  function schedule() {
    clearInterval(timer);
    if (!visible || document.hidden) return;
    timer = setInterval(() => {
      index = (index + 1) % screens.length;
      show(screens[index], index, false);
    }, SCREEN_STAY_MS);
  }
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    schedule();
  });
  observer.observe(element);
  document.addEventListener('visibilitychange', schedule);
  return () => {
    clearInterval(timer);
    observer.disconnect();
    document.removeEventListener('visibilitychange', schedule);
  };
}

/** Runs `callback` once, the first time `element` comes into view. */
function onFirstView(element, callback, threshold = 0.35, rootMargin = '0px') {
  if (!element) return;
  let started = false;
  function start() {
    if (started) return;
    started = true;
    observer.disconnect();
    element.removeEventListener('pointerdown', start, true);
    element.removeEventListener('click', start, true);
    callback();
  }
  const observer = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) start();
  }, { threshold, rootMargin });
  // A jump from the navigation or a keyboard activation can reach a feature before its observer fires.
  element.addEventListener('pointerdown', start, true);
  element.addEventListener('click', start, true);
  observer.observe(element);
}

// ---------------------------------------------------------------- displays: 3D or flat, the same to their sections

/**
 * A phone display: the 3D iPhone when it can be drawn, else the flat screen in its outline. `margin` is the room
 * round the phone (1 fits it exactly).
 */
/**
 * A device's flat screen stands in only where the 3D one cannot draw (no WebGL, or the browser takes its drawing away);
 * it never shows beside the 3D device, whose size and turn it cannot match.
 */
function useFlatScreen(container) {
  container.classList.remove('is-3d');
  container.classList.add('is-flat');
}

/** iOS Safari can take a page's 3D drawing away (memory, a long time in the background); the flat screen covers it. */
function watchDrawing(container, canvas) {
  canvas.addEventListener('webglcontextlost', () => {
    console.warn('[GrocGo site] the browser took the 3D drawing away; showing the flat screen', container.dataset.device);
    useFlatScreen(container);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    container.classList.remove('is-flat');
    container.classList.add('is-3d');
  });
}

function mountPhone(container, devices, options) {
  if (devices) {
    try {
      const canvas = container.querySelector('canvas');
      const stage = new devices.PhoneStage(canvas, options);
      stage.screen.onFirstPicture = () => container.classList.add('is-3d');
      watchDrawing(container, canvas);
      return stage;
    } catch (error) {
      console.warn('[GrocGo site] the 3D phone could not start; showing the flat screen', error);
    }
  }
  useFlatScreen(container);
  return null;
}

/** Keep a clip or timer on the same glass when the phone rotates or falls back to HTML. */
function livePhoneSurface(container, stage) {
  const frame = container.querySelector('.flat-phone');
  let surface;
  return function setLiveSurface(source) {
    if (surface === source) return;
    surface?.remove();
    surface = source;
    frame.classList.toggle('has-live-screen', Boolean(source));
    if (source) {
      source.className = 'screen-media';
      source.setAttribute('aria-hidden', 'true');
      frame.append(source);
    }
    stage?.setLiveSurface(source);
  };
}

function phoneDisplay(container, devices, options) {
  const flat = container.querySelector('.flat-phone img');
  const showFlat = (name) => { flat.src = assetUrl(`screens/${name}.webp`); };
  const stage = mountPhone(container, devices, options);
  const setLiveSurface = livePhoneSurface(container, stage);
  if (stage) {
    let current;
    stage.canvas.addEventListener('webglcontextlost', () => { if (current) showFlat(current); });
    return {
      stage, setLiveSurface,
      show(name, change) {
        current = name;
        stage.screen.show(name, change);
        if (container.classList.contains('is-flat')) showFlat(name);
      },
      preload: (names) => stage.preload(names),
    };
  }
  return { stage: null, setLiveSurface, show: showFlat, preload: () => {} };
}

function duoDisplay(container, devices, { margin, onFirstPicture } = {}) {
  if (devices) {
    try {
      const canvas = container.querySelector('canvas');
      const stage = new devices.DuoStage(canvas, { margin });
      let fallback, posture, picture;
      stage.duo.screens.innerRight.onFirstPicture = () => {
        if (!container.classList.contains('is-flat')) container.classList.add('is-3d');
        onFirstPicture?.();
      };
      watchDrawing(container, canvas);
      canvas.addEventListener('webglcontextlost', () => {
        fallback ??= flatDuoDisplay(container);
        if (posture) fallback.setPosture(posture);
        if (picture) fallback.showInner(picture);
        fallback.setFold(stage.fold);
      });
      return {
        stage,
        setPosture(next) { posture = next; stage.setPosture(next); fallback?.setPosture(next); },
        showInner(name, change) { picture = name; stage.showInner(name, change); fallback?.showInner(name); },
        setFold(open) { stage.setFold(open); fallback?.setFold(open); },
      };
    } catch (error) {
      console.warn('[GrocGo site] the 3D iPhone Duo could not start; showing the flat screen', error);
    }
  }
  useFlatScreen(container);
  return flatDuoDisplay(container);
}

function flatDuoDisplay(container) {
  const flat = container.querySelector('.flat-phone img');
  const frame = flat.parentElement;
  const surface = document.createElement('span');
  surface.className = 'duo-flat-screen';
  const glass = document.createElement('span');
  glass.className = 'duo-flat-glass';
  glass.setAttribute('aria-hidden', 'true');
  const diffuse = new Image();
  diffuse.alt = '';
  glass.append(diffuse);
  flat.before(surface);
  surface.append(flat, glass);
  let cover, inner, cooking;
  let open = 0;
  const draw = () => {
    const onCover = open < 0.5 && Boolean(cover);
    const name = onCover ? cover : inner;
    frame.classList.toggle('is-cover', onCover);
    frame.classList.toggle('is-cooking', Boolean(cooking));
    const lift = Math.sin(Math.PI * open);
    glass.style.opacity = onCover || cooking || open === 1 ? '0' : String(Math.min(1, 2.9 * lift));
    if (name && flat.dataset.screen !== name) {
      flat.dataset.screen = name;
      flat.src = assetUrl(`screens/${name}.webp`);
    }
  };
  return {
    stage: null,
    setPosture(posture) { cover = posture.cover; cooking = posture.laptop; draw(); },
    showInner(name) { inner = name; diffuse.src = assetUrl(`screens/${name}.webp`); draw(); },
    setFold(value) { open = value; draw(); },
  };
}

// ---------------------------------------------------------------- sections

function setupReveals() {
  const parts = document.querySelectorAll('.reveal');
  if (REDUCED_MOTION || !('IntersectionObserver' in window)) {
    parts.forEach((part) => part.classList.add('is-in'));
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('is-in');
      observer.unobserve(entry.target);
    }
  }, { threshold: 0.15, rootMargin: '0px 0px -8% 0px' });
  parts.forEach((part) => observer.observe(part));
}

/** Reveal the bar after the opening. On phones a deliberate downward or upward scroll changes its size. */
function setupNavigation() {
  let compact = false;
  let turnY = innerHeight * 0.7;
  function update() {
    const y = scrollY;
    const revealAt = innerHeight * 0.7;
    document.body.classList.toggle('nav-on', y > revealAt);
    if (y <= revealAt) {
      compact = false;
      turnY = revealAt;
    } else {
      // Measure from the last low or high point so a small scroll correction keeps the banner steady.
      turnY = compact ? Math.max(turnY, y) : Math.min(turnY, y);
      if (Math.abs(y - turnY) >= 64) {
        compact = !compact;
        turnY = y;
      }
    }
    document.body.classList.toggle('nav-compact', compact);
  }
  addEventListener('scroll', update, { passive: true });
  addEventListener('resize', update);
  update();
}

function phoneClip(setLiveSurface, url, loop = false) {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.loop = loop;
  video.preload = 'none';
  video.src = url;
  let active = true;
  let finished = false;
  video.onplaying = () => { if (active && !video.paused) setLiveSurface(video); };
  video.onended = video.onerror = () => { finished = true; if (active) setLiveSurface(null); };
  return {
    sync(visible, reduced) {
      if (!visible || reduced) {
        video.pause();
        if (reduced) setLiveSurface(null);
      } else if (!finished && video.paused) {
        video.play().catch(() => {}); // The native still stays visible if the browser declines autoplay.
      }
    },
    stop() {
      active = false;
      video.pause();
      video.removeAttribute('src');
      video.load();
      setLiveSurface(null);
    },
  };
}

function simmerTimer(display, button, onManual) {
  const canvas = document.createElement('canvas');
  canvas.width = 660;
  canvas.height = 1434;
  const ctx = canvas.getContext('2d');
  const background = new Image();
  let ready = false, active = true, visible = false;
  let state = 'idle', remaining = SIMMER_SECONDS * 1000, end = 0, tick, autoStart;
  function draw() {
    clearTimeout(tick);
    if (!active) return;
    if (state === 'running') {
      remaining = Math.max(0, end - Date.now());
      if (remaining === 0) state = 'finished';
    }
    const seconds = Math.ceil(remaining / 1000);
    const verb = { idle: 'Start', running: 'Pause', paused: 'Resume', finished: 'Restart' }[state];
    button.textContent = verb + ' timer · ' + countdown(seconds);
    if (ready && visible && state !== 'idle') {
      paintTimer(ctx, state, seconds);
      display.setLiveSurface(canvas);
      display.stage?.refreshLiveSurface();
    }
    if (state === 'running' && visible) tick = setTimeout(draw, (remaining % 1000 || 1000) + 5);
  }
  function toggle() {
    if (state === 'running') {
      remaining = Math.max(0, end - Date.now());
      state = remaining > 0 ? 'paused' : 'finished';
    } else {
      if (state === 'finished') remaining = SIMMER_SECONDS * 1000;
      end = Date.now() + remaining;
      state = 'running';
    }
    draw();
  }
  function press() { onManual(); clearTimeout(autoStart); toggle(); }
  background.onload = () => {
    if (!active || !ctx) return;
    ctx.drawImage(background, 0, 0, canvas.width, canvas.height);
    ready = true;
    draw();
  };
  background.src = assetUrl('screens/phone-rice-simmer.webp');
  button.hidden = false;
  button.addEventListener('click', press);
  draw();
  return {
    sync(inView, reduced, manual) {
      visible = inView;
      clearTimeout(autoStart);
      if (visible && !reduced && !manual && state === 'idle') autoStart = setTimeout(toggle, 1000);
      draw();
    },
    press,
    stop() {
      active = false;
      clearTimeout(tick);
      clearTimeout(autoStart);
      button.removeEventListener('click', press);
      button.hidden = true;
      display.setLiveSurface(null);
    },
  };
}

/** Play the opening phone’s sample trip. A tap gives the visitor control for the rest of this visit. */
function playShoppingDemo(container, display, steps) {
  const button = container.parentElement.querySelector('.demo-next');
  const clockButton = container.parentElement.querySelector('.demo-clock');
  const label = button.firstElementChild;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let index = 0;
  let visible = false;
  let manual = false;
  let timer, media, pointer;
  function hold() {
    manual = true;
    clearTimeout(timer);
  }
  function show() {
    const step = steps[index];
    media?.stop();
    media = null;
    display.show(step.screen, 'dissolve');
    container.dataset.screen = step.screen;
    if (step.screen === 'phone-rice-simmer') media = simmerTimer(display, clockButton, hold);
    if (step.screen === 'phone-rice-nutrition') media = phoneClip(display.setLiveSurface, assetUrl('screens/phone-rice-nutrition.mp4'));
    label.textContent = step.action;
    const next = steps[(index + 1) % steps.length];
    display.preload([next.screen]);
  }
  function advance() {
    index = (index + 1) % steps.length;
    show();
    schedule();
  }
  function schedule() {
    clearTimeout(timer);
    media?.sync(visible && !document.hidden, motion.matches, manual);
    if (visible && !document.hidden && !manual && !motion.matches && !button.matches(':focus')) {
      timer = setTimeout(advance, media ? 6500 : SCREEN_STAY_MS);
    }
  }
  function tap() {
    hold();
    advance();
  }
  function down(event) { pointer = { x: event.clientX, y: event.clientY }; }
  function up(event) {
    if (!pointer || Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 8) return;
    pointer = null;
    let point;
    if (display.stage && !container.classList.contains('is-flat')) point = display.stage.screenPoint(event.clientX, event.clientY);
    else {
      const rect = container.querySelector('.flat-phone img').getBoundingClientRect();
      point = {x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height};
    }
    if (!point || point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) return;
    if (media?.press && point.x > 24/440 && point.x < 270/440 && point.y > 362/956 && point.y < 418/956) media.press();
    else if (steps[index].screen === 'phone-rice-nutrition' && point.x > .10 && point.x < .90 && point.y >= 767/956 && point.y <= 817/956) tap();
  }
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    schedule();
  }, { threshold: 0.25 });
  observer.observe(container);
  document.addEventListener('visibilitychange', schedule);
  motion.addEventListener('change', schedule);
  button.addEventListener('click', tap);
  button.addEventListener('focus', schedule);
  button.addEventListener('blur', schedule);
  container.addEventListener('pointerdown', down);
  container.addEventListener('pointerup', up);
  button.hidden = false;
  show();
  return () => {
    clearTimeout(timer);
    media?.stop();
    observer.disconnect();
    document.removeEventListener('visibilitychange', schedule);
    motion.removeEventListener('change', schedule);
    button.removeEventListener('click', tap);
    button.removeEventListener('focus', schedule);
    button.removeEventListener('blur', schedule);
    container.removeEventListener('pointerdown', down);
    container.removeEventListener('pointerup', up);
    button.hidden = true;
  };
}

/** Keep the list facing the reader until they rotate or drag the phone. */
function setupHero(devices) {
  const container = document.querySelector('[data-device="hero"]');
  if (!container) return;
  const display = phoneDisplay(container, devices, { margin: 1.012 });
  playShoppingDemo(container, display, readJson('shopping-demo'));
  if (display.stage) setupPhoneRotation(container, display.stage);
}

function setupPhoneRotation(container, stage) {
  const button = container.parentElement.querySelector('.turn-iphone');
  const label = button.querySelector('.turn-label');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let turn = 0;
  let animation = 0;
  let back = false;
  const draw = () => stage.setPose({ yaw: turn }, { instantly: true });
  stage.idle = false;
  function updateLabel() {
    label.textContent = reduced.matches ? (back ? 'Show front' : 'Show back') : 'Rotate iPhone';
  }
  button.addEventListener('click', () => {
    if (reduced.matches) {
      back = !back;
      turn = back ? Math.PI : 0;
      updateLabel();
      draw();
      return;
    }
    if (animation) return;
    const start = performance.now();
    // Ease to the rear three-quarter view, then ease back to the app. Both joins have zero angular speed.
    function rotate(now) {
      const halves = Math.min(2, (now - start) / 1150);
      const half = Math.floor(halves);
      const t = halves - half;
      turn = halves === 2 ? 0 : Math.PI * (half + t * t * (3 - 2 * t));
      draw();
      animation = halves < 2 ? requestAnimationFrame(rotate) : 0;
    }
    animation = requestAnimationFrame(rotate);
  });
  function faceForward() {
    cancelAnimationFrame(animation);
    animation = 0;
    back = false;
    turn = 0;
    updateLabel();
    draw();
  }
  reduced.addEventListener('change', faceForward);
  button.hidden = false;
  updateLabel();
  stage.followPointer(container, { drag: true });
  return faceForward;
}

function setupFeaturePhone(devicesReady) {
  const section = document.querySelector('#features');
  const container = section.querySelector('.device-feature');
  const picker = section.querySelector('.highlight-picker');
  const inputs = [...picker.querySelectorAll('input')];
  const query = new URLSearchParams(location.search);
  const feature = query.get('feature');
  // Older links used the tool or its result as the name of a tab.
  const aliases = { overview: 'list', store: 'list', arrival: 'list', tuner: 'list', 'to-list': 'list',
    budget: 'ai-chef', 'cook-your-way': 'ai-chef', share: 'ai-chef', link: 'ai-chef',
    cooking: 'recipes', cost: 'recipes', nutrition: 'recipes' };
  const initial = inputs.find(input => input.value === (aliases[feature] ?? feature));
  if (initial) {
    initial.checked = true;
    if (!location.hash) section.scrollIntoView({ block: 'start', behavior: 'instant' });
  }
  const galleries = section.querySelector('.highlight-galleries');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const mobile = matchMedia('(max-width: 760px), (pointer: coarse) and (max-width: 1000px) and (max-height: 500px)');
  let stage, faceForward, visible = false;
  let clipLink, clip, setLiveSurface, phoneInView = false;
  function syncClip() {
    const onScreen = phoneInView && !document.hidden;
    if (clipLink && setLiveSurface && onScreen && !motion.matches) {
      clip ??= phoneClip(setLiveSurface, clipLink.href, clipLink.dataset.clip === 'loop');
    }
    clip?.sync(onScreen, motion.matches);
  }
  function show(link) {
    clip?.stop();
    clip = null;
    clipLink = link.hasAttribute('data-clip') ? link : null;
    const chapter = link.closest('[data-highlight]').dataset.highlight;
    const selector = `[data-highlight="${chapter}"]`;
    const photo = container.querySelector('img' + selector);
    const caption = section.querySelector('.highlight-copy ' + selector);
    const screen = 'feature-' + link.dataset.shot;
    const still = clipLink ? new URL(assetUrl(`screens/${screen}.webp`), document.baseURI).href : link.href;
    if (photo.src !== still) photo.src = still;
    if (visible) photo.loading = 'eager';
    photo.alt = link.dataset.alt;
    caption.querySelector('h3').textContent = link.dataset.title;
    caption.querySelector('p').textContent = link.dataset.description;
    const sharing = caption.querySelector('.highlight-sharing');
    if (sharing) sharing.hidden = link.dataset.shot !== 'social';
    section.querySelector('.full-photo' + selector).href = link.href;
    for (const shot of link.parentElement.querySelectorAll('a')) {
      if (shot === link) shot.setAttribute('aria-current', 'true');
      else shot.removeAttribute('aria-current');
    }
    faceForward?.();
    container.dataset.screen = screen;
    stage?.screen.show(screen, 'dissolve');
    syncClip();
  }
  function openChapter(shot) {
    const chapter = inputs.find(input => input.checked).value;
    const links = [...galleries.querySelectorAll(`[data-highlight="${chapter}"] a`)];
    show(links.find(link => link.dataset.shot === shot) ?? links[0]);
  }
  // A choice made from farther down the page brings the whole phone and its controls back into view once.
  function keepPhoneInView() {
    const viewport = window.visualViewport;
    if (!mobile.matches || (viewport && viewport.scale > 1)) return;
    const viewportTop = viewport?.offsetTop ?? 0;
    const top = viewportTop + parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)
      + parseFloat(getComputedStyle(container).scrollMarginTop);
    const bottom = viewportTop + (viewport?.height ?? innerHeight) - parseFloat(getComputedStyle(galleries).scrollMarginBottom);
    const phoneBox = container.getBoundingClientRect();
    const start = Math.min(phoneBox.top, picker.getBoundingClientRect().top);
    const end = Math.max(phoneBox.bottom, galleries.getBoundingClientRect().bottom);
    if (end - start <= bottom - top + 1 && (start < top - 2 || end > bottom + 2)) {
      window.scrollBy({ top: start - top, behavior: motion.matches ? 'instant' : 'smooth' });
    }
  }
  picker.addEventListener('change', () => {
    openChapter();
    keepPhoneInView();
  });
  galleries.addEventListener('click', event => {
    const link = event.target.closest('a[data-shot]');
    if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    show(link);
    keepPhoneInView();
  });
  new IntersectionObserver(([entry]) => {
    phoneInView = entry.intersectionRatio >= 0.2;
    syncClip();
  }, { threshold: 0.2 }).observe(container);
  document.addEventListener('visibilitychange', syncClip);
  motion.addEventListener('change', syncClip);
  const oldShot = { store: 'store', arrival: 'store', tuner: 'store', budget: 'planner', share: 'social', link: 'social', nutrition: 'nutrition', cost: 'nutrition', cooking: 'timer' };
  openChapter(query.get('screen') ?? oldShot[feature]);
  onFirstView(section, async () => {
    visible = true;
    const firstImage = container.querySelector('img[data-highlight="' + inputs.find(input => input.checked).value + '"]');
    firstImage.loading = 'eager';
    stage = mountPhone(container, await devicesReady, { margin: 1.012, highResolution: true });
    setLiveSurface = livePhoneSurface(container, stage);
    if (stage) {
      faceForward = setupPhoneRotation(container, stage);
      stage.screen.show(container.dataset.screen, 'dissolve');
    }
    syncClip();
  }, .01, '160px 0px');
}

/** Picking a Duo row changes its posture and moves the hinge slider into the selected row. */
function setupDuoRows(explorer, onOpen) {
  const rows = Array.from(explorer.querySelectorAll('.explorer-row'));
  const buttons = rows.map(row => row.querySelector('.row-head'));
  let current = -1;
  function open(index) {
    if (index === current) return;
    current = index;
    rows.forEach((row, i) => {
      row.classList.toggle('is-open', i === current);
      buttons[i].setAttribute('aria-expanded', String(i === current));
    });
    onOpen(index, rows[index].querySelector('.row-body'));
  }
  buttons.forEach((button, i) => {
    button.addEventListener('click', () => open(i));
    button.addEventListener('keydown', event => {
      const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
      if (!step) return;
      event.preventDefault();
      open(Math.max(0, Math.min(rows.length - 1, i + step)));
      buttons[current].focus({ preventScroll: true });
    });
  });
  open(0);
}

/** Each Duo feature unfolds once, then shows its two-pane view. Replay and the slider take over on demand. */
function setupDuo(devices) {
  const explorer = document.querySelector('.explorer-duo');
  if (!explorer) return;
  const postures = readJson('duo-postures');
  const container = explorer.querySelector('[data-device="duo"]');
  let ready = false;
  const display = duoDisplay(container, devices, {
    margin: 1.025,
    onFirstPicture() { ready = true; syncPlayback(); },
  });
  ready = !display.stage;
  display.stage?.followPointer(container, { drag: true });
  const fold = explorer.querySelector('.fold');
  const slider = fold.querySelector('input');
  const replay = explorer.querySelector('.replay-duo');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const HALF_OPEN = 0.62;
  const UNFOLD_MS = 1200;
  const SLIDER_MAX = Number(slider.max);
  const sliderOpen = () => Number(slider.value) / SLIDER_MAX;
  let posture = postures[0];
  let visible = false;
  let pending = true;
  let open = 0;
  let foldTarget = 0;
  let foldFrame = 0;
  let splitTimer = 0;

  function drawFold(amount) {
    open = amount;
    display.setFold(amount);
    const value = String(Math.round(amount * SLIDER_MAX));
    if (slider.value !== value) slider.value = value;
  }

  // Both renderers and the slider use the same hinge position. Dragging goes directly to the finger.
  function moveFold(target, instantly = false) {
    cancelAnimationFrame(foldFrame);
    foldFrame = 0;
    foldTarget = target;
    if (instantly || motion.matches || target === open) return drawFold(target);
    const from = open;
    const start = performance.now();
    const duration = UNFOLD_MS * Math.sqrt(Math.abs(target - from));
    function frame(now) {
      const t = Math.min(1, (now - start) / duration);
      drawFold(t === 1 ? target : from + (target - from) * t * t * (3 - 2 * t));
      foldFrame = t < 1 ? requestAnimationFrame(frame) : 0;
    }
    foldFrame = requestAnimationFrame(frame);
  }

  function play() {
    clearTimeout(splitTimer);
    pending = false;
    display.showInner(posture.inner[0]);
    if (posture.laptop || motion.matches) {
      moveFold(posture.laptop ? HALF_OPEN : 1, true);
      return;
    }
    moveFold(0, true);
    moveFold(1);
    if (posture.inner[1]) {
      splitTimer = setTimeout(() => display.showInner(posture.inner[1], 'open'), UNFOLD_MS + 3600);
    }
  }

  function syncPlayback() {
    if (visible && !document.hidden) {
      if (ready && pending) play();
    } else {
      clearTimeout(splitTimer);
      if (foldFrame) moveFold(foldTarget, true);
    }
  }

  setupDuoRows(explorer, (index, body) => {
    posture = postures[index];
    display.setPosture(posture);
    display.showInner(posture.inner[0]);
    fold.hidden = Boolean(posture.laptop);
    replay.hidden = Boolean(posture.laptop) || motion.matches;
    body.append(fold);
    pending = true;
    syncPlayback();
  });
  replay.addEventListener('click', play);
  slider.addEventListener('input', () => {
    clearTimeout(splitTimer);
    pending = false;
    moveFold(sliderOpen(), true);
  });
  slider.addEventListener('change', () => moveFold(sliderOpen() < 0.5 ? 0 : 1));
  motion.addEventListener('change', () => {
    replay.hidden = Boolean(posture.laptop) || motion.matches;
    pending = true;
    syncPlayback();
  });
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncPlayback();
  }, { threshold: 0.15 }).observe(container);
  document.addEventListener('visibilitychange', syncPlayback);
}

const wait = (milliseconds) => new Promise((resolve) => { setTimeout(resolve, milliseconds); });

/**
 * Walk in: while the section is on screen, a pin walks the route into Whole Foods; on arrival the store lights up, the
 * note "You're at Whole Foods" comes up and the phone's list switches to that store (site.css, .is-arrived). Then it
 * starts again. With motion turned off it simply shows the arrival.
 */
function setupWalkIn() {
  const stage = document.querySelector('.walk-in');
  if (!stage) return;
  const route = stage.querySelector('.walk-route');
  const trail = stage.querySelector('.walk-trail');
  const walker = stage.querySelector('.walker');
  const length = route.getTotalLength();
  trail.style.strokeDasharray = `${length} ${length}`;
  const place = (amount) => {
    const point = route.getPointAtLength(length * amount);
    walker.setAttribute('transform', `translate(${point.x.toFixed(1)} ${point.y.toFixed(1)})`);
    trail.style.strokeDashoffset = String(length * (1 - amount));
  };
  if (REDUCED_MOTION) {
    place(1);
    stage.classList.add('is-arrived');
    return;
  }
  const WALK_MS = 3200;
  const ARRIVED_MS = 4200;
  const REST_MS = 900;
  let visible = false;
  let running = false;
  const canPlay = () => visible && !document.hidden;
  const walk = () => new Promise((resolve) => {
    const start = performance.now();
    const step = (now) => {
      if (!canPlay()) { resolve(false); return; }
      const amount = Math.min(1, (now - start) / WALK_MS);
      place(amount < 0.5 ? 2 * amount * amount : 1 - (-2 * amount + 2) ** 2 / 2);
      if (amount < 1) requestAnimationFrame(step);
      else resolve(true);
    };
    requestAnimationFrame(step);
  });
  const run = async () => {
    if (running || !canPlay()) return;
    running = true;
    while (canPlay()) {
      stage.classList.remove('is-arrived');
      place(0);
      await wait(REST_MS);
      if (!canPlay() || !(await walk())) break;
      stage.classList.add('is-arrived');
      await wait(ARRIVED_MS);
    }
    running = false;
  };
  place(0);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) run();
  }).observe(stage);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) run(); });
}

/** Share to GrocGo: the four steps light up one after another while the section is on screen. */
function setupShareSteps() {
  const steps = Array.from(document.querySelectorAll('.share-step'));
  if (steps.length === 0) return;
  const list = steps[0].parentElement;
  if (REDUCED_MOTION) return;
  const STEP_MS = 2200;
  let current = -1;
  let timer = null;
  // A sideways swipe on the row takes over: the steps stop playing and stay where the finger puts them, until the row
  // leaves the screen. Scrolling the page up or down with a finger on the row (it fills a phone's width) does not.
  let handedOver = false;
  const light = (index) => {
    current = index;
    steps.forEach((step, stepIndex) => step.classList.toggle('is-current', stepIndex === index));
    // On a phone the row is wider than the screen: slide it so the playing step sits in the middle.
    if (list.scrollWidth > list.clientWidth + 1) {
      const step = steps[index];
      list.scrollTo({ left: step.offsetLeft - (list.clientWidth - step.offsetWidth) / 2, behavior: 'smooth' });
    }
  };
  const stop = () => {
    clearInterval(timer);
    timer = null;
    list.classList.remove('is-playing');
  };
  const play = () => {
    list.classList.add('is-playing');
    light(0);
    timer = setInterval(() => { if (!document.hidden) light((current + 1) % steps.length); }, STEP_MS);
  };
  const handOver = () => {
    handedOver = true;
    stop();
  };
  const SWIPE_POINTS = 10;
  let touchStart = null;
  list.addEventListener('touchstart', (event) => {
    const touch = event.touches[0];
    touchStart = { x: touch.clientX, y: touch.clientY };
  }, { passive: true });
  list.addEventListener('touchmove', (event) => {
    if (!touchStart) return;
    const touch = event.touches[0];
    const across = Math.abs(touch.clientX - touchStart.x);
    const down = Math.abs(touch.clientY - touchStart.y);
    if (across > SWIPE_POINTS && across > down) handOver();
    if (across > SWIPE_POINTS || down > SWIPE_POINTS) touchStart = null; // decided: a swipe along the row or a page scroll
  }, { passive: true });
  list.addEventListener('wheel', (event) => { if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) handOver(); }, { passive: true });
  new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) {
      if (timer) stop();
      handedOver = false; // back on screen later, it plays again
      return;
    }
    if (!handedOver && !timer) play();
  }, { threshold: 0.4 }).observe(list);
}

/** Change the app on the glass while the case, crown and band hold their position. */
function setupWatch() {
  const section = document.querySelector('#watch');
  if (!section) return;
  const watch = section.querySelector('.watch');
  const views = readJson('watch-screens');
  const screen = watch.querySelector('.watch-screen img');
  cycleScreens(views, view => {
    screen.src = assetUrl(`screens/${view.screen}.webp`);
    watch.setAttribute('aria-label', 'GrocGo on Apple Watch Ultra. ' + view.alt + '.');
  }, section.querySelector('.watch-stage'));
}

// ---------------------------------------------------------------- the gallery

const modulo = (value, size) => ((value % size) + size) % size;

/**
 * A lightbox: an item opens out of its tile; arrows and the keyboard step through all of them. `show(item)` makes
 * the item's picture or film and `caption(item)` gives its two caption lines, so the gallery and the films share it.
 */
function createLightbox(dialog, items, { show, caption }) {
  const media = dialog.querySelector('.lightbox-media');
  const feature = dialog.querySelector('.lightbox-feature');
  const title = dialog.querySelector('.lightbox-title');
  let index = 0;

  function render(nextIndex, fromBox) {
    index = modulo(nextIndex, items.length);
    const item = items[index];
    const element = show(item);
    element.className = 'lightbox-picture';
    media.replaceChildren(element);
    [feature.textContent, title.textContent] = caption(item);
    if (!fromBox || REDUCED_MOTION || typeof element.animate !== 'function') return;
    // Open out of the tile: start where the tile is, at its size, and grow into place.
    const box = element.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const scale = fromBox.width / box.width;
    const shiftX = fromBox.left + fromBox.width / 2 - (box.left + box.width / 2);
    const shiftY = fromBox.top + fromBox.height / 2 - (box.top + box.height / 2);
    element.animate([
      { transform: `translate(${shiftX}px, ${shiftY}px) scale(${scale})`, borderRadius: '28px' },
      { transform: 'none', borderRadius: '18px' },
    ], { duration: 520, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
  }

  function open(nextIndex, sourceElement) {
    if (!dialog.open) dialog.showModal();
    render(nextIndex, sourceElement ? sourceElement.getBoundingClientRect() : null);
  }

  // One film alone has nothing to step to.
  dialog.querySelectorAll('.lightbox-step').forEach((button) => { button.hidden = items.length < 2; });
  dialog.querySelector('.lightbox-close').addEventListener('click', () => dialog.close());
  dialog.querySelectorAll('.lightbox-step').forEach((button) => button.addEventListener('click', () => render(index + Number(button.dataset.step))));
  dialog.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (step) { event.preventDefault(); render(index + step); }
  });
  // A click on the dimmed backdrop (the dialog itself, not its contents) closes it.
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => media.replaceChildren());
  return open;
}

/**
 * The wall: columns of tiles that run on forever in every direction. It drifts slowly by itself, follows a drag
 * (with a little glide after), sideways scrolling and the arrow keys. A tap opens the lightbox.
 *
 * It stays light on a phone: no tile exists until the wall is about a screen away, and each video plays in one tile
 * at a time (its other copies show its still), so the page does not fetch and decode the same video over and over.
 */
function setupGalleryWall(wall, items, open) {
  /** Tile heights as a share of their width, dealt out in turn so neighbours differ. */
  const TILE_SHAPES = [2.17, 1.3, 1.72, 1.04, 2.17, 1.45];
  const COLUMN_COUNT = 6;
  const TILES_PER_COLUMN = 6;
  const DRIFT = { x: -14, y: -9 }; // pixels a second
  const GLIDE_RATE = 3.2; // how fast a flick slows down
  const KEY_STEP = 260;
  const layer = document.createElement('div');
  layer.className = 'gallery-wall';
  wall.append(layer);
  wall.classList.add('is-wall');

  let columnWidth = 0;
  let viewportWidth = 0;
  let viewportHeight = 0;
  let gap = 0;
  let columns = [];
  const nodes = new Map();
  const offset = { x: 0, y: 0 };
  const velocity = { x: 0, y: 0 };
  let visible = false;
  let hovered = false;
  let drag = null;
  let last = 0;
  let frameRequest = 0;
  let scrollTimer = 0;
  let near = false;
  /** The one tile that plays each video, by gallery item. */
  const playingTiles = new Map();
  /** A tile's video can be refused (Low Power Mode stops muted videos playing by themselves): its still stays. */
  const playTile = (video) => video.play().catch((error) => console.warn('[GrocGo site] a gallery video did not play', video.src.split('/').pop(), error.name));

  function layout() {
    viewportWidth = wall.clientWidth;
    viewportHeight = wall.clientHeight;
    const narrow = viewportWidth < 700;
    if (columnWidth === (narrow ? 150 : 232)) return;
    columnWidth = narrow ? 150 : 232;
    gap = narrow ? 12 : 20;
    columns = Array.from({ length: COLUMN_COUNT }, (_, column) => {
      let top = 0;
      const tiles = Array.from({ length: TILES_PER_COLUMN }, (_, row) => {
        const item = (column * 7 + row * 5) % items.length;
        const height = Math.round(columnWidth * TILE_SHAPES[(column + row * 2) % TILE_SHAPES.length]);
        const tile = { item, top, height };
        top += height + gap;
        return tile;
      });
      // Every other column starts part of a tile lower, so the rows never line up.
      return { tiles, period: top, stagger: (column % 2) * Math.round(columnWidth * 0.7) };
    });
    for (const node of nodes.values()) node.remove();
    nodes.clear();
    playingTiles.clear();
  }

  function tileNode(item, height) {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'wall-tile';
    node.dataset.index = String(item);
    node.style.width = `${columnWidth}px`;
    node.style.height = `${height}px`;
    const entry = items[item];
    let picture;
    if (entry.kind === 'video' && !REDUCED_MOTION && !playingTiles.has(item)) {
      playingTiles.set(item, node);
      picture = document.createElement('video');
      Object.assign(picture, { src: assetUrl(`gallery/${entry.name}.mp4`), poster: assetUrl(`gallery/${entry.name}-tile.webp`), muted: true, loop: true, playsInline: true, preload: 'none' });
      picture.setAttribute('aria-hidden', 'true');
      if (visible && !scrollTimer && !document.hidden) playTile(picture);
    } else {
      picture = document.createElement('img');
      Object.assign(picture, { src: assetUrl(`gallery/${entry.name}-tile.webp`), alt: '', decoding: 'async', draggable: false });
    }
    const label = document.createElement('span');
    label.className = 'gallery-label';
    label.textContent = entry.feature;
    node.append(picture, label);
    node.setAttribute('aria-label', `${entry.title} (${entry.kind === 'video' ? 'video' : 'picture'})`);
    node.tabIndex = -1;
    return node;
  }

  function draw() {
    if (!near) return;
    const pitch = columnWidth + gap;
    const first = Math.floor(-offset.x / pitch) - 1;
    const last = first + Math.ceil(viewportWidth / pitch) + 2;
    // Tile positions stay fixed in the wall. Pan their common layer once per frame.
    layer.style.transform = `translate3d(${offset.x.toFixed(1)}px, ${offset.y.toFixed(1)}px, 0)`;
    const seen = new Set();
    for (let column = first; column <= last; column += 1) {
      const { tiles, period, stagger } = columns[modulo(column, COLUMN_COUNT)];
      const columnTop = offset.y + stagger;
      for (let round = Math.floor(-columnTop / period) - 1; columnTop + round * period < viewportHeight; round += 1) {
        for (let index = 0; index < tiles.length; index += 1) {
          const tile = tiles[index];
          const y = columnTop + round * period + tile.top;
          if (y > viewportHeight || y + tile.height < 0) continue;
          const key = `${column}:${round}:${index}`;
          seen.add(key);
          let node = nodes.get(key);
          if (!node) {
            node = tileNode(tile.item, tile.height);
            node.style.left = `${column * pitch}px`;
            node.style.top = `${stagger + round * period + tile.top}px`;
            nodes.set(key, node);
            layer.append(node);
          }
        }
      }
    }
    for (const [key, node] of nodes) {
      if (seen.has(key)) continue;
      node.remove();
      nodes.delete(key);
      const item = Number(node.dataset.index);
      if (playingTiles.get(item) === node) playingTiles.delete(item);
    }
  }

  function frame(now) {
    const seconds = Math.min(0.05, last ? (now - last) / 1000 : 0);
    last = now;
    if (!drag) {
      const glide = Math.exp(-GLIDE_RATE * seconds);
      velocity.x *= glide;
      velocity.y *= glide;
      const drift = REDUCED_MOTION ? 0 : hovered ? 0.25 : 1;
      offset.x += (velocity.x + DRIFT.x * drift) * seconds;
      offset.y += (velocity.y + DRIFT.y * drift) * seconds;
    }
    draw();
    frameRequest = visible && !document.hidden && !scrollTimer ? requestAnimationFrame(frame) : 0;
    if (!frameRequest) last = 0;
  }
  const start = () => { if (!frameRequest && !document.hidden && !scrollTimer) frameRequest = requestAnimationFrame(frame); };

  wall.addEventListener('pointerenter', () => { hovered = true; });
  wall.addEventListener('pointerleave', () => { hovered = false; });
  wall.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    drag = { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, time: performance.now(), moved: false, tile: event.target.closest('.wall-tile') };
    velocity.x = 0;
    velocity.y = 0;
  });
  wall.addEventListener('pointermove', (event) => {
    if (!drag) return;
    const dx = event.clientX - drag.x;
    const dy = event.pointerType === 'touch' ? 0 : event.clientY - drag.y; // a finger's up-and-down scrolls the page
    if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 6) {
      drag.moved = true;
      wall.setPointerCapture(event.pointerId);
      wall.classList.add('is-dragging');
    }
    const now = performance.now();
    const seconds = Math.max(0.001, (now - drag.time) / 1000);
    offset.x += dx;
    offset.y += dy;
    velocity.x = dx / seconds;
    velocity.y = dy / seconds;
    drag.x = event.clientX;
    drag.y = event.clientY;
    drag.time = now;
  });
  const release = (event) => {
    if (!drag) return;
    const { moved, tile } = drag;
    drag = null;
    wall.classList.remove('is-dragging');
    if (event.type === 'pointerup' && !moved && tile) open(Number(tile.dataset.index), tile);
  };
  wall.addEventListener('pointerup', release);
  wall.addEventListener('pointercancel', release);
  // Sideways scrolling moves the wall; up-and-down scrolling stays with the page.
  wall.addEventListener('wheel', (event) => {
    const sideways = event.shiftKey ? event.deltaY : event.deltaX;
    if (Math.abs(sideways) <= Math.abs(event.shiftKey ? event.deltaX : event.deltaY)) return;
    event.preventDefault();
    offset.x -= sideways;
  }, { passive: false });
  wall.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[event.key];
    if (step) {
      event.preventDefault();
      velocity.x += step[0] * KEY_STEP * GLIDE_RATE;
      velocity.y += step[1] * KEY_STEP * GLIDE_RATE;
      start();
    } else if (event.key === 'Enter' || event.key === ' ') {
      // Open the tile nearest the middle of the wall.
      const box = wall.getBoundingClientRect();
      const middle = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      let nearest = null;
      let nearestDistance = Infinity;
      for (const node of nodes.values()) {
        const tileBox = node.getBoundingClientRect();
        const distance = Math.hypot(tileBox.left + tileBox.width / 2 - middle.x, tileBox.top + tileBox.height / 2 - middle.y);
        if (distance < nearestDistance) { nearest = node; nearestDistance = distance; }
      }
      if (nearest) { event.preventDefault(); open(Number(nearest.dataset.index), nearest); }
    }
  });

  function setVideosPlaying(playing) {
    for (const video of layer.querySelectorAll('video')) {
      if (playing) playTile(video);
      else video.pause();
    }
  }
  // Let the page's vertical scroll finish before decoding videos or drifting the wall. The tile posters stay visible.
  function waitForScroll() {
    if (!visible || document.hidden) return;
    if (!scrollTimer) setVideosPlaying(false);
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      scrollTimer = 0;
      if (visible && !document.hidden) { setVideosPlaying(true); start(); }
    }, 160);
  }
  addEventListener('scroll', waitForScroll, { passive: true });
  new ResizeObserver(() => { layout(); draw(); }).observe(wall);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) waitForScroll();
    else {
      clearTimeout(scrollTimer);
      scrollTimer = 0;
      setVideosPlaying(false);
    }
  }).observe(wall);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) setVideosPlaying(false);
    else if (visible) waitForScroll();
  });
  // The tiles come in a screen ahead of the wall, so they are ready by the time it scrolls into view.
  new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting || near) return;
    near = true;
    draw();
  }, { rootMargin: '100% 0px' }).observe(wall);
  layout();
  draw();
}

/** A gallery item as the lightbox shows it: a looping tile video, or a picture that sharpens when its full size arrives. */
function galleryMedia(item) {
  if (item.kind === 'video') {
    const video = document.createElement('video');
    Object.assign(video, { src: assetUrl(`gallery/${item.name}.mp4`), poster: assetUrl(`gallery/${item.name}-tile.webp`), muted: true, loop: true, playsInline: true, autoplay: !REDUCED_MOTION, controls: true });
    return video;
  }
  // The tile's small picture shows at once (it is already loaded), and the sharp one replaces it when it arrives.
  const picture = document.createElement('img');
  Object.assign(picture, { src: assetUrl(`gallery/${item.name}-tile.webp`), alt: item.title, decoding: 'async' });
  const sharp = new Image();
  sharp.onload = () => { if (picture.isConnected) picture.src = sharp.src; };
  sharp.onerror = () => console.warn(`[GrocGo site] gallery picture "${item.name}" did not load`);
  sharp.src = assetUrl(`gallery/${item.name}.webp`);
  return picture;
}

/** A film as the lightbox plays it: with its sound and its controls, started by the visitor's own tap. */
function filmMedia(film) {
  const video = document.createElement('video');
  Object.assign(video, { src: assetUrl(`films/${film.name}.mp4`), poster: assetUrl(`films/${film.name}-cover.webp`), playsInline: true, autoplay: true, controls: true });
  video.setAttribute('aria-label', film.title);
  return video;
}

/**
 * The film and the tours: each section ([data-films]) plays its own films in its own lightbox. A card opens out of
 * itself; a button elsewhere (the opening's "Watch the film") names its group and just opens the film.
 */
function setupFilms() {
  const openers = {};
  for (const section of document.querySelectorAll('[data-films]')) {
    const group = section.dataset.films;
    const films = readJson(`${group}-list`);
    openers[group] = createLightbox(section.querySelector('.lightbox'), films, { show: filmMedia, caption: (film) => [film.length, film.title] });
  }
  for (const button of document.querySelectorAll('[data-film]')) {
    const open = openers[button.dataset.filmGroup];
    if (!open) {
      console.warn(`[GrocGo site] a film button names the group "${button.dataset.filmGroup}", which the page does not have`);
      continue;
    }
    button.addEventListener('click', () => open(Number(button.dataset.film), button.classList.contains('film') ? button : null));
  }
}

function setupGallery() {
  const section = document.querySelector('.gallery-section');
  if (!section) return;
  const items = readJson('gallery-items');
  const open = createLightbox(section.querySelector('.lightbox'), items, { show: galleryMedia, caption: (item) => [item.feature, item.title] });
  const wall = section.querySelector('.gallery');
  // The plain grid (what the page shows without this script) opens the lightbox too.
  wall.querySelector('.gallery-grid').addEventListener('click', (event) => {
    const button = event.target.closest('.gallery-open');
    if (button) open(Number(button.dataset.index), button);
  });
  setupGalleryWall(wall, items, open);
}

// ---------------------------------------------------------------- sharing

function setupShareButton() {
  const button = document.querySelector('.share');
  const status = document.querySelector('.share-status');
  if (!button || !status) return;
  button.addEventListener('click', async () => {
    const url = button.dataset.shareUrl;
    const shared = { title: 'GrocGo', text: 'GrocGo: the shopping list and AI Chef of the future.', url };
    if (navigator.share) {
      try {
        await navigator.share(shared);
        return;
      } catch (error) {
        if (error.name === 'AbortError') return;
        console.warn('[GrocGo site] share sheet failed; copying the link instead', error);
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      status.textContent = 'Link copied. Paste it anywhere to share GrocGo.';
    } catch (error) {
      console.warn('[GrocGo site] could not copy the link', error);
      status.textContent = `Share this link: ${url}`;
    }
  });
}

// ---------------------------------------------------------------- start

async function loadDevices() {
  try {
    const devices = await import('./devices.js?v=28c89281ae5a');
    return devices.canDraw3D() ? devices : null;
  } catch (error) {
    console.warn('[GrocGo site] the 3D devices could not load; showing flat screens', error);
    return null;
  }
}

setupReveals();
setupNavigation();
setupWatch();
setupWalkIn();
setupShareSteps();
setupFilms();
setupGallery();
setupShareButton();
const devicesReady = loadDevices();
setupFeaturePhone(devicesReady);
const devices = await devicesReady;
setupHero(devices);
// Prepare the foldable phone one viewport before it enters.
onFirstView(document.querySelector('#duo'), () => setupDuo(devices), 0, '100% 0px');
