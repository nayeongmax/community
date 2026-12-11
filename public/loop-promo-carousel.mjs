const interval = 4000;
const edgeSlides = 2;

export function createPromoCarousel(host, { node, placedBanner }) {
  const viewport = node('div', '', 'loop-promo-viewport');
  const track = node('div', '', 'loop-promo-track');
  const controls = node('div', '', 'loop-promo-controls');
  const dots = node('div', '', 'loop-promo-dots');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const control = (text, label, action) => {
    const button = node('button', text);
    button.type = 'button';
    button.setAttribute('aria-label', label);
    button.onclick = action;
    return button;
  };
  const previous = control('‹', '이전 홍보 배너', () => step(-1));
  const next = control('›', '다음 홍보 배너', () => step(1));
  const pause = control('Ⅱ', '자동 넘김 일시정지', () => {
    paused = !paused;
    syncPause();
    schedule();
  });
  previous.className = 'loop-promo-arrow loop-promo-prev';
  next.className = 'loop-promo-arrow loop-promo-next';
  controls.append(dots, pause);
  viewport.append(track, previous, next);
  host.append(viewport, controls);

  let displayed = [], length = 0, active = 0, position = 0, timer, transition;
  let paused = motion.matches, pointerStart, suppressClickUntil = 0;

  function syncPause() {
    pause.textContent = paused ? '▶' : 'Ⅱ';
    pause.setAttribute('aria-label', paused ? '자동 넘김 재생' : '자동 넘김 일시정지');
  }
  function schedule() {
    clearTimeout(timer);
    if (host.hidden || length < 2 || paused || document.hidden ||
        host.matches(':hover') || host.contains(document.activeElement)) return;
    timer = setTimeout(() => step(1), interval);
  }
  function layout(animate = false) {
    const slide = track.children[position];
    if (!slide) return;
    const center = (viewport.clientWidth - slide.offsetWidth) / 2;
    track.classList.toggle('is-moving', animate && !motion.matches);
    track.style.transform = 'translate3d(' + (center - slide.offsetLeft) + 'px,0,0)';
  }
  function complete() {
    clearTimeout(transition);
    transition = undefined;
    position = length > 1 ? active + edgeSlides : active;
    layout();
  }
  function select(index, visualPosition) {
    if (transition) complete();
    if (index === active || length < 2) return;
    position = visualPosition;
    active = index;
    syncSelection();
    if (motion.matches) complete();
    else {
      layout(true);
      transition = setTimeout(complete, 1100);
    }
    schedule();
  }
  function step(direction) {
    select((active + direction + length) % length, active + edgeSlides + direction);
  }
  function syncSelection() {
    const realPosition = length > 1 ? active + edgeSlides : active;
    for (const [index, slide] of Array.from(track.children).entries()) {
      const selected = index === realPosition;
      slide.inert = !selected;
      slide.setAttribute('aria-hidden', String(!selected));
    }
    for (const [index, dot] of Array.from(dots.children).entries()) {
      dot.setAttribute('aria-current', String(index === active));
    }
  }
  function update(banners, visible) {
    const items = visible ? banners : [];
    if (items.length === displayed.length && items.every((item, index) => {
      const previous = displayed[index];
      return item.id === previous.id && item.title === previous.title && item.image === previous.image && item.link === previous.link;
    })) return;
    displayed = items;
    clearTimeout(transition);
    transition = undefined;
    length = items.length;
    active = 0;
    position = length > 1 ? edgeSlides : 0;
    const slides = length > 1 ? [...items.slice(-edgeSlides), ...items, ...items.slice(0, edgeSlides)] : items;
    track.replaceChildren(...slides.map(item => {
      const slide = node('div', '', 'loop-promo-slide');
      const banner = placedBanner(item);
      banner.firstElementChild.draggable = false;
      slide.append(banner);
      return slide;
    }));
    dots.replaceChildren(...items.map((item, index) =>
      control('', (index + 1) + '번 홍보 배너 · ' + item.title, () => select(index, index + edgeSlides))
    ));
    controls.hidden = previous.hidden = next.hidden = length < 2;
    host.classList.toggle('is-single', length === 1);
    host.hidden = length === 0;
    syncPause();
    syncSelection();
    layout();
    schedule();
  }

  new ResizeObserver(() => complete()).observe(viewport);
  track.addEventListener('transitionend', event => {
    if (event.target === track && event.propertyName === 'transform') complete();
  });
  host.addEventListener('mouseenter', schedule);
  host.addEventListener('mouseleave', schedule);
  host.addEventListener('focusin', schedule);
  host.addEventListener('focusout', () => requestAnimationFrame(schedule));
  document.addEventListener('visibilitychange', schedule);
  motion.addEventListener('change', () => {
    paused = motion.matches;
    syncPause();
    complete();
    schedule();
  });
  host.addEventListener('keydown', event => {
    if (length < 2 || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    // Keep keyboard focus inside the carousel when the current banner becomes inert.
    if (track.contains(document.activeElement)) dots.children[active].focus();
    step(event.key === 'ArrowLeft' ? -1 : 1);
  });
  viewport.addEventListener('pointerdown', event => {
    if (event.pointerType === 'touch' && length > 1) pointerStart = event.clientX;
  });
  viewport.addEventListener('pointercancel', () => { pointerStart = undefined; });
  viewport.addEventListener('pointerup', event => {
    if (pointerStart === undefined) return;
    const distance = event.clientX - pointerStart;
    pointerStart = undefined;
    if (Math.abs(distance) < 40) return;
    suppressClickUntil = performance.now() + 400;
    step(distance < 0 ? 1 : -1);
  });
  viewport.addEventListener('click', event => {
    if (performance.now() < suppressClickUntil) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);
  return { update };
}
