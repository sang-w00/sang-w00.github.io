import { createArm } from './g1-arm.js?v=fa7d37da42';
import { createWall, placement } from './g1-wall.js?v=deae7fe986';
import { createRoute } from './g1-route.js?v=488abbc6c3';
import { createGreetingCamera } from './g1-camera.js?v=707e3bb1cb';

const waveDuration = 1.9;
const reachDuration = 0.7;
const writeDuration = 6.8;
const holdDuration = 0.4;
const lowerDuration = 0.65;

function ease(value) {
  const x = Math.min(1, Math.max(0, value));
  return x * x * (3 - 2 * x);
}

export function createGreeting(view, world) {
  const arm = createArm(view, world);
  const wall = createWall(view);
  const route = createRoute(world);
  const camera = createGreetingCamera(view, world, placement);
  let phase = 'idle';
  let time = 0;
  let missedContact = 0;

  function enter(next) {
    phase = next;
    time = 0;
  }

  function stop() {
    if (phase === 'idle') return;
    route.stop();
    arm.rest();
    enter('idle');
  }

  function restart(animate) {
    stop();
    route.restart();
    wall.clear();
    camera.reset();
    missedContact = 0;
    if (animate) {
      enter('wave');
    } else {
      wall.drawTo(1);
    }
  }

  function walk(delta) {
    camera.travel(delta);
    const outbound = phase === 'to-wall';
    const result = outbound ? route.stepToWall() : route.stepHome();
    if (result === 'arrived') enter(outbound ? 'reach' : 'home');
    if (result === 'failed') stop();
  }

  function update(delta) {
    if (phase === 'idle') return;
    if (world.robot.fell) {
      stop();
      return;
    }
    time += delta;
    switch (phase) {
      case 'wave': {
        const amount = ease(time / 0.35) * ease((waveDuration - time) / 0.4);
        arm.wave(time, amount);
        if (time >= waveDuration) {
          arm.rest();
          enter('to-wall');
        }
        break;
      }
      case 'to-wall':
      case 'to-home':
        walk(delta);
        break;
      case 'reach': {
        const framed = camera.writing(delta);
        arm.writeTo(wall.sample(0).point, wall.normal, ease(time / reachDuration));
        if (framed && time >= reachDuration) enter('write');
        break;
      }
      case 'write': {
        camera.writing(delta);
        const progress = Math.min(1, time / writeDuration);
        const { point } = wall.sample(progress);
        const tip = arm.writeTo(point, wall.normal);
        if (tip.distanceTo(point) <= 0.008) {
          missedContact = 0;
          wall.drawTo(progress);
          if (progress === 1) enter('lower');
        } else {
          // If the physical stance is disturbed, keep ink at the last real contact.
          time -= delta;
          missedContact += delta;
          if (missedContact > 0.7) {
            arm.rest();
            enter('to-home');
          }
        }
        break;
      }
      case 'lower': {
        camera.writing(delta);
        const amount = 1 - ease((time - holdDuration) / lowerDuration);
        arm.writeTo(wall.sample(1).point, wall.normal, amount);
        if (amount === 0) {
          arm.rest();
          enter('to-home');
        }
        break;
      }
      case 'home':
        if (camera.finish(delta)) stop();
        break;
    }
  }

  return { update, restart, stop };
}
