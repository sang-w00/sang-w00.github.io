import { createArm } from './g1-arm.js';
import { createWall, placement } from './g1-wall.js';

const waveDuration = 1.85;
const reachDuration = 0.65;
const writeDuration = 6.8;
const endHold = 0.2;
const lowerDuration = 0.7;

function ease(value) {
  const x = Math.min(1, Math.max(0, value));
  return x * x * (3 - 2 * x);
}

// The leg controller continues running while the visual arm follows the marker path.
export function createGreeting(view, world) {
  const arm = createArm(view, world);
  const wall = createWall(view);
  const wideTarget = view.controls.target.clone().fromArray(placement.target);
  const widePosition = view.camera.position.clone().fromArray(placement.camera);
  const writingTarget = wideTarget.clone().fromArray(placement.writingTarget);
  const writingPosition = widePosition.clone().fromArray(placement.writingCamera);
  let time = 0;
  let playing = false;
  let missedContact = 0;
  let signed = false;

  function stop() {
    if (playing) arm.rest();
    playing = false;
  }

  function restart(animate) {
    stop();
    wall.clear();
    time = 0;
    missedContact = 0;
    signed = false;
    playing = animate;
    if (!animate) {
      wall.drawTo(1);
      view.camera.position.copy(writingPosition);
      view.controls.target.copy(writingTarget);
      view.controls.update();
    }
  }

  function update(delta) {
    if (!playing) return;
    if (world.robot.fell) {
      stop();
      return;
    }
    time += delta;
    if (time < waveDuration) {
      const amount = ease(time / 0.35) * ease((waveDuration - time) / 0.42);
      arm.wave(time, amount);
      return;
    }

    // Move in as the hand reaches for the wall; keep the writing legible at phone widths.
    const closeUp = ease((time - waveDuration) / 1.35);
    view.camera.position.lerpVectors(widePosition, writingPosition, closeUp);
    view.controls.target.lerpVectors(wideTarget, writingTarget, closeUp);
    const writingTime = time - waveDuration - reachDuration;
    const progress = Math.max(0, Math.min(1, writingTime / writeDuration));
    const sample = wall.sample(progress);
    const loweringAt = writeDuration + endHold;
    const amount = ease((time - waveDuration) / reachDuration)
      * ease((loweringAt + lowerDuration - writingTime) / lowerDuration);
    const tip = arm.writeTo(sample.point, wall.normal, amount);
    if (writingTime >= 0 && !signed) {
      // Never fill in skipped letters if the robot is nudged out of reach.
      if (tip.distanceTo(sample.point) > 0.008) {
        time -= delta;
        missedContact += delta;
        if (missedContact > 0.45) stop();
        return;
      }
      missedContact = 0;
      wall.drawTo(progress);
      signed = progress === 1;
    }
    if (writingTime >= loweringAt + lowerDuration) stop();
  }

  return { update, restart, stop };
}
