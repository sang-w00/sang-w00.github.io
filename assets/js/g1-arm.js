// The walking model welds these original Unitree mesh links to the pelvis.
// Only their rendered poses change. MuJoCo keeps the stock lower-body policy and collision model.
import * as THREE from 'https://scannet-sim.github.io/vendor/three/three.module.min.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const identity = new THREE.Quaternion();

// G1 pelvis frame, metres, Z up. Joint pivots are from g1_12dof.xml.
// The wrist/hand STL is one piece starting 10 cm beyond the elbow.
const shoulder = V(0, -0.14055, 0.288961);
const elbow = V(0.0157745, -0.146798, 0.105243);
const palm = V(0.305, -0.142, 0.106);
const penAxis = V(0.68, 0.72, 0.14).normalize();
const tip = palm.clone().addScaledVector(penAxis, 0.107);
const upperRest = elbow.clone().sub(shoulder);
const lowerRest = tip.clone().sub(elbow);

// Set one axis, then roll about it so a second axis stays as close as possible
// to a desired direction (the palm facing the visitor or nib facing the wall).
function orient(from, to, secondary, desired) {
  const axis = to.clone().normalize();
  const rotation = new THREE.Quaternion().setFromUnitVectors(from.clone().normalize(), axis);
  const a = secondary.clone().applyQuaternion(rotation).projectOnPlane(axis);
  const b = desired.clone().projectOnPlane(axis);
  if (a.lengthSq() > 1e-8 && b.lengthSq() > 1e-8) {
    a.normalize();
    b.normalize();
    const roll = Math.atan2(axis.dot(a.clone().cross(b)), a.dot(b));
    rotation.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, roll));
  }
  return rotation;
}

function createMarker() {
  const marker = new THREE.Group();
  marker.name = 'handheld-marker';
  marker.position.copy(palm).sub(elbow);
  marker.quaternion.setFromUnitVectors(V(0, 1, 0), penAxis);
  const body = new THREE.MeshStandardMaterial({ color: 0x34609a, roughness: 0.72 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x202b36, roughness: 0.85 });
  const parts = [
    [0.009, 0.009, -0.042, 0.077, body],
    [0.005, 0.009, 0.077, 0.098, dark],
    [0.0015, 0.005, 0.098, 0.107, dark]
  ];
  for (const [top, bottom, start, end, material] of parts) {
    const part = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, end - start, 12), material);
    part.position.y = (start + end) / 2;
    marker.add(part);
  }
  return marker;
}

export function createArm(view, world) {
  const torso = new THREE.Group();
  const upper = new THREE.Group();
  const lower = new THREE.Group();
  torso.name = 'G1 right arm';
  upper.position.copy(shoulder);
  lower.position.copy(elbow);
  torso.add(upper, lower);
  torso.matrixAutoUpdate = false;
  torso.visible = false;
  const originals = [];
  let walkingHand, gesturingHand;
  const links = new Map([
    ['g1_right_shoulder_roll_link', upper],
    ['g1_right_shoulder_yaw_link', upper],
    ['g1_right_elbow_link', lower],
    ['g1_right_wrist_roll_rubber_hand', lower]
  ]);
  for (const { g, mesh } of view.robotGeoms) {
    const model = world.model;
    const name = world.mj.mj_id2name(model, world.mj.mjtObj.mjOBJ_MESH.value, model.geom_dataid[g]);
    const part = links.get(name);
    if (!part) continue;
    const copy = new THREE.Mesh(mesh.geometry, mesh.material);
    const q = model.geom_quat.subarray(4 * g, 4 * g + 4);
    copy.position.fromArray(model.geom_pos, 3 * g).sub(part.position);
    copy.quaternion.set(q[1], q[2], q[3], q[0]);
    copy.name = name;
    part.add(copy);
    originals.push(mesh);
    if (name === 'g1_right_wrist_roll_rubber_hand') {
      walkingHand = mesh;
      gesturingHand = copy;
    }
  }
  if (originals.length !== links.size) throw new Error('Unitree right-arm visual links are missing');
  const marker = createMarker();
  // Both hand meshes use the same STL frame. Express the grip in that frame
  // once, so the same marker follows either hand even while the pelvis moves.
  gesturingHand.updateMatrix();
  marker.applyMatrix4(gesturingHand.matrix.clone().invert());
  walkingHand.add(marker);
  const inverseHandBind = new THREE.Matrix4().makeTranslation(elbow.x, elbow.y, elbow.z)
    .multiply(gesturingHand.matrix).invert();
  view.root.add(torso);

  function trackPelvis() {
    // Use the hand pose that view.sync() just rendered, including during a step.
    torso.matrix.multiplyMatrices(walkingHand.matrix, inverseHandBind);
    torso.matrixWorldNeedsUpdate = true;
    torso.updateWorldMatrix(true, false);
  }

  function pose(upperRotation, lowerRotation, amount) {
    torso.visible = true;
    for (const original of originals) original.visible = false;
    if (marker.parent !== gesturingHand) gesturingHand.add(marker);
    const blend = THREE.MathUtils.clamp(amount, 0, 1);
    upper.quaternion.slerpQuaternions(identity, upperRotation, blend);
    lower.quaternion.slerpQuaternions(identity, lowerRotation, blend);
    lower.position.copy(upperRest).applyQuaternion(upper.quaternion).add(shoulder);
    return lowerRest.clone().applyQuaternion(lower.quaternion).add(lower.position).applyMatrix4(torso.matrixWorld);
  }

  function rest() {
    torso.visible = false;
    for (const original of originals) original.visible = true;
    if (marker.parent !== walkingHand) walkingHand.add(marker);
  }

  return {
    wave(seconds, amount = 1) {
      trackPelvis();
      const swing = Math.sin(seconds * 2 * Math.PI * 1.65);
      const elbowDirection = V(0.035, -0.17, 0.04);
      const handDirection = V(0.12, 0.25 + 0.43 * swing, 0.93);
      return pose(
        new THREE.Quaternion().setFromUnitVectors(upperRest.clone().normalize(), elbowDirection.normalize()),
        orient(V(1, 0, 0), handDirection, V(0, 1, 0), V(1, 0, 0)),
        amount
      );
    },

    // target and outward normal are in Three.js world space (Y up).
    // Return the physical location of the rendered nib, including reach clamping.
    writeTo(target, normal, amount = 1) {
      trackPelvis();
      const inverse = torso.matrixWorld.clone().invert();
      const goal = target.clone().applyMatrix4(inverse).sub(shoulder);
      const reach = goal.length();
      const axis = reach > 1e-6 ? goal.divideScalar(reach) : V(1, 0, 0);
      const a = upperRest.length(), b = lowerRest.length();
      const distance = THREE.MathUtils.clamp(reach, Math.abs(a - b) + 1e-5, a + b - 1e-5);
      const along = (a * a - b * b + distance * distance) / (2 * distance);
      const away = Math.sqrt(Math.max(0, a * a - along * along));
      const pole = V(-0.1, -0.65, -1).projectOnPlane(axis);
      if (pole.lengthSq() < 1e-8) pole.copy(V(1, 0, 0)).projectOnPlane(axis);
      const upperDir = axis.clone().multiplyScalar(along).addScaledVector(pole.normalize(), away);
      const lowerDir = axis.clone().multiplyScalar(distance).sub(upperDir);
      const inward = normal.clone().negate().transformDirection(inverse);
      return pose(
        new THREE.Quaternion().setFromUnitVectors(upperRest.clone().normalize(), upperDir.normalize()),
        orient(lowerRest, lowerDir, penAxis, inward),
        amount
      );
    },

    rest,
    dispose() {
      rest();
      marker.removeFromParent();
      view.root.remove(torso);
      const materials = new Set();
      for (const part of marker.children) {
        part.geometry.dispose();
        materials.add(part.material);
      }
      for (const material of materials) material.dispose();
    }
  };
}
