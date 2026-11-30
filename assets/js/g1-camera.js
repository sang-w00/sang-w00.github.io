import { CatmullRomCurve3, Vector3 } from 'https://scannet-sim.github.io/vendor/three/three.module.min.js';

// The dolly crosses the open side of the aisle, clear of the kitchen partition.
const aisle = new CatmullRomCurve3([
  new Vector3(1.02, 1.20, 1.40),
  new Vector3(0.84, 1.36, 0.10),
  new Vector3(0.20, 1.48, -0.82),
  new Vector3(-0.95, 1.52, -1.50),
  new Vector3(-1.98, 1.48, -1.58),
  new Vector3(-2.67, 1.38, -1.12)
]);

export function createGreetingCamera(view, world, placement) {
  const homeTarget = new Vector3();
  const writingEye = new Vector3().fromArray(placement.writingCamera);
  const writingTarget = new Vector3().fromArray(placement.writingTarget);
  const eye = new Vector3();
  const target = new Vector3();
  let returning = false;

  function setShot(position, lookAt) {
    view.mode = 'free';
    view.camera.position.copy(position);
    view.controls.target.copy(lookAt);
    view.controls.update();
  }

  function moveTo(position, lookAt, delta, rate) {
    const weight = 1 - Math.exp(-rate * delta);
    view.camera.position.lerp(position, weight);
    view.controls.target.lerp(lookAt, weight);
    view.controls.update();
    return view.camera.position.distanceTo(position) < 0.035 &&
      view.controls.target.distanceTo(lookAt) < 0.035;
  }

  function reset() {
    returning = false;
    const p = world.pelvisPose();
    homeTarget.set(p.x, p.z - 0.05, -p.y);
    setShot(aisle.points[0], homeTarget);
  }

  function travel(delta) {
    const p = world.pelvisPose();
    const distance = (homeTarget.x - p.x) / (homeTarget.x - writingTarget.x);
    const progress = Math.max(0, Math.min(1, distance));
    // Begin moving as G1 turns to leave; arrive back at the original shot.
    const fraction = returning ? progress : 0.18 + 0.82 * progress;
    aisle.getPointAt(fraction, eye);
    target.set(p.x, homeTarget.y + 0.09 * progress, -p.y);
    moveTo(eye, target, delta, 2.6);
  }

  function writing(delta) {
    returning = true;
    return moveTo(writingEye, writingTarget, delta, 4.2);
  }

  function finish(delta) {
    if (!moveTo(aisle.points[0], homeTarget, delta, 4.2)) return false;
    setShot(aisle.points[0], homeTarget);
    return true;
  }

  return { reset, travel, writing, finish };
}
