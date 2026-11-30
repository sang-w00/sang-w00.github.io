const scene = document.querySelector('.scene');
const canvas = scene.querySelector('#scene-canvas');
const status = scene.querySelector('.scene-status');
const project = 'https://scannet-sim.github.io/';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

async function startScene() {
  let touched = false;
  scene.addEventListener('pointerdown', () => { touched = true; }, { once: true });
  const [{ default: loadMujoco }, physics, { WorldView }, { placement }, { createGreeting }] = await Promise.all([
    import(project + 'vendor/mujoco/mujoco.js'),
    import(project + 'demo/js/world.js'),
    import(project + 'demo/js/view.js'),
    import('./g1-wall.js'),
    import('./g1-greeting.js?v=signature')
  ]);
  const progress = new physics.Progress();
  const [engine, room, robot] = await Promise.all([
    loadMujoco({ locateFile: name => project + 'vendor/mujoco/' + name }),
    physics.loadScenePackage(project + 'assets/scenes/living_ours/', progress),
    physics.loadRobotPackage(project + 'assets/g1/', progress)
  ]);

  room.meta.spawn = placement.spawn;
  const world = new physics.SimWorld(engine, room, robot);
  const view = new WorldView(canvas, world, { camMode: 'follow', maxDpr: 1.25, noRobotDrag: true });
  await view.init();

  function frameGreeting() {
    view.mode = 'free';
    view.camera.position.fromArray(placement.camera);
    view.controls.target.fromArray(placement.target);
    view.controls.update();
  }
  function followRobot() {
    if (view.mode === 'follow') return;
    const position = view.camera.position.clone();
    view.setMode('follow');
    view.camera.position.copy(position);
    view.controls.update();
  }
  frameGreeting();
  const greeting = createGreeting(view, world);
  greeting.restart(!touched && !reducedMotion.matches);

  const keys = new Set();
  const keyMap = new Map([
    ['KeyW', 'f'], ['ArrowUp', 'f'], ['KeyS', 'b'], ['ArrowDown', 'b'],
    ['KeyA', 'l'], ['ArrowLeft', 'l'], ['KeyD', 'r'], ['ArrowRight', 'r']
  ]);
  const stick = scene.querySelector('.scene-stick');
  let stickPointer = null;
  let stickX = 0;
  let stickY = 0;

  function takeControl() {
    touched = true;
    greeting.stop();
  }
  function drive() {
    const directions = new Set(Array.from(keys, key => keyMap.get(key)));
    const forward = Number(directions.has('f')) - Number(directions.has('b')) - stickY;
    const turn = Number(directions.has('l')) - Number(directions.has('r')) - stickX;
    const speed = Math.min(1, Math.max(-1, forward)) * (forward < 0 ? 0.45 : 0.7);
    const yawRate = Math.min(1, Math.max(-1, turn)) * 0.9;
    if (speed || yawRate) followRobot();
    world.setCommand(speed, 0, yawRate);
  }
  function releaseStick() {
    if (stickPointer !== null && stick.hasPointerCapture(stickPointer)) {
      stick.releasePointerCapture(stickPointer);
    }
    stickPointer = null;
    stickX = 0;
    stickY = 0;
    stick.style.removeProperty('--stick-x');
    stick.style.removeProperty('--stick-y');
    drive();
  }
  function stopDriving() {
    keys.clear();
    releaseStick();
  }
  function reset() {
    takeControl();
    stopDriving();
    world.resetScene();
    frameGreeting();
    greeting.restart(!reducedMotion.matches);
  }

  canvas.addEventListener('pointerdown', () => {
    takeControl();
    canvas.focus({ preventScroll: true });
  });
  canvas.addEventListener('wheel', takeControl, { passive: true });
  canvas.addEventListener('keydown', event => {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.code === 'KeyR') {
      if (!event.repeat) reset();
      return;
    }
    if (!keyMap.has(event.code)) return;
    event.preventDefault();
    takeControl();
    keys.add(event.code);
    drive();
  });
  canvas.addEventListener('keyup', event => {
    if (keys.delete(event.code)) {
      event.preventDefault();
      drive();
    }
  });
  canvas.addEventListener('blur', stopDriving);
  window.addEventListener('blur', stopDriving);
  scene.querySelector('.scene-reset')?.addEventListener('click', reset);
  function steer(event) {
    if (event.pointerId !== stickPointer) return;
    const bounds = stick.getBoundingClientRect();
    const radius = (bounds.width - stick.firstElementChild.offsetWidth) / 2;
    const dx = event.clientX - bounds.x - bounds.width / 2;
    const dy = event.clientY - bounds.y - bounds.height / 2;
    const scale = Math.max(1, radius, Math.hypot(dx, dy));
    stickX = dx / scale;
    stickY = dy / scale;
    stick.style.setProperty('--stick-x', stickX * radius + 'px');
    stick.style.setProperty('--stick-y', stickY * radius + 'px');
    drive();
  }
  stick.addEventListener('pointerdown', event => {
    if (event.button !== 0 || stickPointer !== null) return;
    event.preventDefault();
    takeControl();
    stickPointer = event.pointerId;
    stick.setPointerCapture(stickPointer);
    steer(event);
  });
  stick.addEventListener('pointermove', steer);
  for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    stick.addEventListener(eventName, event => {
      if (event.pointerId === stickPointer) releaseStick();
    });
  }

  let inView = false;
  let frameId = 0;
  let previousTime;
  let firstFrame = true;

  function tick(now) {
    const elapsed = previousTime === undefined ? 0 : Math.min((now - previousTime) / 1000, 0.06);
    previousTime = now;
    world.advance(elapsed, 12);
    view.sync();
    greeting.update(elapsed);
    view.render();
    frameId = requestAnimationFrame(tick);

    if (firstFrame) {
      firstFrame = false;
      scene.dataset.state = 'ready';
      status.textContent = '';
    }
  }
  function updateLoop() {
    if (inView && !document.hidden) {
      if (!frameId) frameId = requestAnimationFrame(tick);
    } else {
      cancelAnimationFrame(frameId);
      frameId = 0;
      previousTime = undefined;
      stopDriving();
    }
  }
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    updateLoop();
  }).observe(scene.querySelector('.scene-stage'));
  document.addEventListener('visibilitychange', updateLoop);
  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches) greeting.stop();
  });
}

scene.dataset.state = 'loading';
startScene().catch(error => {
  scene.dataset.state = 'error';
  status.textContent = 'The live scene could not load.';
  console.error('ScanNet-Sim:', error);
});
