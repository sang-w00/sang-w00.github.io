// Floor coordinates and headings are in MuJoCo's Z-up world.
export const home = { pos: [-0.63, -0.13], yaw: -0.68 };
export const dock = { pos: [-1.68, 0.10], yaw: -1.30 };

// The open turning pocket clears the end of the kitchen partition in both directions.
const corner = [-1.21, 0.46];

const limit = (value, maximum) => Math.max(-maximum, Math.min(maximum, value));
const headingError = (target, heading) => Math.atan2(Math.sin(target - heading), Math.cos(target - heading));

export function createRoute(world) {
  let destination;
  let started;
  let phase;
  let passedCorner;

  function stop() {
    world.setCommand(0, 0, 0);
    destination = null;
  }

  function step(target) {
    if (destination !== target) {
      destination = target;
      started = world.simTime;
      phase = 'turn';
      passedCorner = false;
    }
    if (phase === 'arrived' || phase === 'failed') return phase;
    if (world.robot.fell || world.simTime - started > 23) {
      world.setCommand(0, 0, 0);
      phase = 'failed';
      return phase;
    }

    const pose = world.pelvisPose();
    if (!passedCorner && Math.hypot(corner[0] - pose.x, corner[1] - pose.y) < 0.20) {
      passedCorner = true;
      phase = 'turn';
    }
    const point = passedCorner ? target.pos : corner;
    const dx = point[0] - pose.x;
    const dy = point[1] - pose.y;
    const distance = Math.hypot(dx, dy);
    const bearing = headingError(Math.atan2(dy, dx), pose.yaw);
    const yawError = headingError(target.yaw, pose.yaw);
    const tolerance = target === dock ? 0.066 : 0.09;
    // The walking policy drifts during braking. Lead the last sideways step
    // at the wall so the standing right shoulder centers on the lettering.
    const lead = phase === 'align' && target === dock;

    if (phase === 'turn' && Math.abs(bearing) < 0.35) phase = 'walk';
    if (passedCorner && phase === 'walk' && distance < 0.39) phase = 'align';
    if (phase === 'align' && distance < tolerance && Math.abs(yawError) < 0.075) {
      phase = 'settle';
    }

    if (phase === 'turn') {
      world.setCommand(0, 0, limit(2.2 * bearing, 1.3));
    } else if (phase === 'walk') {
      world.setCommand(Math.min(0.82, 0.35 + 0.55 * distance) * Math.max(0, Math.cos(bearing)), 0, limit(2 * bearing, 1.2));
    } else if (phase === 'align') {
      const alongX = lead ? dx + 0.07 : dx;
      const alongY = lead ? dy - 0.045 : dy;
      const c = Math.cos(pose.yaw), s = Math.sin(pose.yaw);
      const forward = alongX * c + alongY * s;
      const lateral = alongY * c - alongX * s;
      world.setCommand(limit(1.7 * forward, 0.46), limit(1.7 * lateral, 0.35), limit(2.2 * yawError, 1.12));
    } else {
      world.setCommand(0, 0, 0);
      if (world.robot.mode === 'stand' && world.robot.stand.blend > 0.98) {
        phase = distance < 0.14 && Math.abs(yawError) < 0.2 ? 'arrived' : 'align';
      }
    }
    return phase === 'arrived' ? phase : 'moving';
  }

  return { stepToWall: () => step(dock), stepHome: () => step(home), stop, restart: stop };
}
