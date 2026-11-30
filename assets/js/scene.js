(() => {
  const scene = document.querySelector('.scene');
  const preview = scene.querySelector('.scene-preview');
  const film = scene.querySelector('.scene-film');
  const motion = scene.querySelector('.scene-motion');
  const launch = scene.querySelector('.scene-launch');
  const live = scene.querySelector('.scene-live');
  const frameHost = scene.querySelector('.scene-frame');
  const close = scene.querySelector('.scene-close');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let wantsMotion = !reducedMotion.matches && !navigator.connection?.saveData;
  let inView = false;

  function syncPlayback() {
    if (!inView || document.hidden || preview.hidden || !wantsMotion) {
      film.pause();
      return;
    }
    if (!film.hasAttribute('src')) film.src = film.dataset.src;
    film.play().catch(() => {
      // Autoplay can be blocked. The play button also works with a user gesture.
    });
  }

  function updateMotionButton() {
    motion.setAttribute('aria-label', film.paused ? 'Play preview' : 'Pause preview');
    motion.classList.toggle('playing', !film.paused);
  }

  motion.hidden = false;
  motion.addEventListener('click', () => {
    wantsMotion = film.paused;
    syncPlayback();
  });
  film.addEventListener('play', updateMotionButton);
  film.addEventListener('pause', updateMotionButton);
  film.addEventListener('error', () => { motion.hidden = true; });
  reducedMotion.addEventListener('change', () => {
    wantsMotion = !reducedMotion.matches;
    syncPlayback();
  });
  document.addEventListener('visibilitychange', syncPlayback);
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    syncPlayback();
  }).observe(scene);

  launch.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    film.pause();
    preview.hidden = true;
    live.hidden = false;
    const frame = document.createElement('iframe');
    frame.title = 'Drive a Unitree G1 in a reconstructed living room';
    frame.src = launch.href;
    frame.allowFullscreen = true;
    frameHost.append(frame);
    frame.focus({ preventScroll: true });
  });

  close.addEventListener('click', () => {
    frameHost.replaceChildren();
    live.hidden = true;
    preview.hidden = false;
    launch.focus({ preventScroll: true });
    syncPlayback();
  });
})();
