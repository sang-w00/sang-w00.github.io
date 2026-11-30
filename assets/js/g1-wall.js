import * as THREE from 'https://scannet-sim.github.io/vendor/three/three.module.min.js';

// MuJoCo spawn coordinates; camera and lettering use Three.js's Y-up frame.
export const placement = {
  spawn: { pos: [1.51307, 0.05188], yaw: -2.865 },
  camera: [0.63, 1.32, 0.90],
  target: [1.30, 0.99, -0.24],
  writingCamera: [0.72, 1.18, 0.41],
  writingTarget: [1.28, 1.04, -0.27]
};

// Single-line handwritten glyphs. Each path is a continuous marker stroke.
const glyphs = {
  S: [8, 'M8 2 C6.4 -0.8 1.8 0.5 1.4 3.2 C0.8 6.3 8.3 5.8 7.1 9.4 C6.4 11.8 2.8 12.1 0.6 10.7'],
  a: [6.6, 'M5.6 5.1 C2 3.1 -0.7 7.9 0.9 10.2 C2.4 12.4 5 8.4 5.7 5.3 Q4.5 12.2 6.6 10.5'],
  n: [6.4, 'M1.6 4.9 L0.7 11.2 C1.6 7 4.2 3.6 5.3 5.3 C6.1 6.4 3.7 12.2 6.4 10.6'],
  g: [6.8, 'M5.9 5.1 C2.6 2.9 -0.8 7.6 1.0 10.0 C3.0 12.0 5.3 7.6 5.8 5.3 L4.8 11.7 C4.0 16.2 0.5 15.7 1.2 13.7 Q1.7 12.0 6.7 10.3'],
  w: [8.5, 'M1.5 4.9 C0.0 12.3 2.1 13.1 4.4 6.1 C3.1 13.6 6.1 12.4 8.2 5.4 Q8.0 7.0 8.8 7.1'],
  o: [6.5, 'M5.5 5.5 C2.3 3.0 -0.5 7.5 1.1 10.2 C2.9 13.1 6.2 8.9 5.6 5.8 Q4.9 4.1 4.1 6.1 Q4.5 7.5 6.8 6.5'],
  Y: [8.2, 'M0.8 0.9 Q1.1 4.9 3.3 6.8 Q5.9 4.2 8.9 0.7', 'M3.4 6.5 Q3.1 9.2 2.6 11.5'],
  u: [6.7, 'M1.5 5.1 C0.5 7.8 -0.1 11.4 2.0 11.0 Q4.2 10.3 5.7 5.4 C4.9 9.5 4.4 11.8 6.8 10.4']
};

const width = 54;
const height = 32;
const metresPerUnit = 0.0079;

function lettering() {
  const points = [];
  let length = 0;
  function append(x, y, ink) {
    const last = points.at(-1);
    if (last) length += Math.hypot(x - last.x, y - last.y);
    points.push({ x, y, ink, length });
  }
  for (const [word, left, top] of [['Sangwoo', 1.3, 1], ['Youn', 12, 17]]) {
    let x = left;
    for (const letter of word) {
      const [advance, ...strokes] = glyphs[letter];
      for (const stroke of strokes) {
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', stroke);
        const distance = path.getTotalLength();
        const steps = Math.ceil(distance / 0.35);
        for (let i = 0; i <= steps; ++i) {
          const p = path.getPointAtLength(i * distance / steps);
          append(x + p.x, top + p.y, i > 0);
        }
      }
      x += advance + 0.4;
    }
  }
  return { points, length };
}

export function createWall(view) {
  const { points, length } = lettering();
  // Outward face of bay_partition_end_inst20, confirmed on static_structure_3.
  const right = new THREE.Vector3(0.962, 0, -0.273).normalize();
  const normal = new THREE.Vector3(-right.z, 0, right.x);
  const center = new THREE.Vector3(1.2789, 1.004, -0.4376)
    .addScaledVector(right, -0.066).addScaledVector(normal, 0.0025);

  const canvas = document.createElement('canvas');
  const scale = 8;
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.strokeStyle = '#163431';
  ctx.lineWidth = 0.82;
  ctx.lineCap = ctx.lineJoin = 'round';
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(4, view.renderer.capabilities.getMaxAnisotropy());
  const ink = new THREE.Mesh(
    new THREE.PlaneGeometry(width * metresPerUnit, height * metresPerUnit),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false })
  );
  ink.name = 'Sangwoo Youn marker strokes';
  ink.position.copy(center);
  ink.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
  view.scene.add(ink);

  function locate(progress) {
    const distance = THREE.MathUtils.clamp(progress, 0, 1) * length;
    let low = 1, high = points.length - 1;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (points[mid].length < distance) low = mid + 1;
      else high = mid;
    }
    const a = points[low - 1], b = points[low];
    const f = THREE.MathUtils.clamp((distance - a.length) / (b.length - a.length || 1), 0, 1);
    return { i: low, f, x: a.x + f * (b.x - a.x), y: a.y + f * (b.y - a.y) };
  }

  let previous = locate(0);
  function clear() {
    ctx.clearRect(0, 0, width, height);
    texture.needsUpdate = true;
    previous = locate(0);
  }

  return {
    normal,
    sample(progress) {
      const at = locate(progress);
      const penDown = points[at.i].ink;
      const point = center.clone().addScaledVector(right, (at.x - width / 2) * metresPerUnit);
      point.y += (height / 2 - at.y) * metresPerUnit;
      if (!penDown) point.addScaledVector(normal, 0.014 * Math.sin(Math.PI * at.f));
      return { point, penDown };
    },
    drawTo(progress) {
      const at = locate(progress);
      if (at.i < previous.i || (at.i === previous.i && at.f < previous.f)) clear();
      if (at.i === previous.i && at.f === previous.f) return;
      ctx.beginPath();
      ctx.moveTo(previous.x, previous.y);
      for (let i = previous.i; i <= at.i; ++i) {
        const p = i === at.i ? at : points[i];
        if (points[i].ink) ctx.lineTo(p.x, p.y);
        else ctx.moveTo(p.x, p.y);
      }
      ctx.stroke();
      texture.needsUpdate = true;
      previous = at;
    },
    clear
  };
}
