// A single shallow bow using the G1's balanced standing controller.
export function greet(world) {
  const robot = world?.robot;
  if (!robot || matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};

  // Offsets in radians relative to the planted stance; ankle feedback remains active.
  const offsets = {
    hip_pitch_joint: -0.22,
    knee_joint: 0.15,
    ankle_pitch_joint: -0.04
  };
  const joints = Object.entries(offsets).flatMap(([joint, offset]) =>
    ['left', 'right'].map(side => ({ index: robot.cfg.joints.indexOf(side + '_' + joint), offset }))
  );
  if (joints.some(joint => joint.index < 0)) return () => {};

  const deadline = world.simTime + 4;
  let finished = false;
  let frame;
  let stance;
  let rest;
  let began;

  function cancel() {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(frame);
    if (stance && robot.stand === stance) {
      for (const { index } of joints) stance.hold[index] = rest[index];
    }
  }

  function update() {
    if (robot.fell || world.nav?.active || world.drag || robot.cmdGoal.some(v => Math.abs(v) > 0.01)) {
      cancel();
      return;
    }
    if (!stance && robot.mode === 'stand' && robot.stand.blend >= 0.99) {
      stance = robot.stand;
      rest = stance.hold.slice();
      began = world.simTime;
    }
    if (stance) {
      const t = world.simTime - began;
      if (robot.stand !== stance || t >= 2.22) {
        cancel();
        return;
      }
      // Ease into the bow, hold briefly, then return to the original standing targets.
      let amount = 1;
      if (t < 0.9) amount = (1 - Math.cos(Math.PI * t / 0.9)) / 2;
      else if (t > 1.12) amount = (1 + Math.cos(Math.PI * (t - 1.12) / 1.1)) / 2;
      for (const { index, offset } of joints) stance.hold[index] = rest[index] + offset * amount;
    } else if (world.simTime >= deadline) {
      cancel();
      return;
    }
    frame = requestAnimationFrame(update);
  }

  update();
  return cancel;
}
