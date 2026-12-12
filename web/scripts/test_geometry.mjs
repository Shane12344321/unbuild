import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

// Run the actual model factories, including their browser-only textures and labels.
const server = await createServer({ server: { host: '127.0.0.1', port: 5196 } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' });
  const page = await browser.newPage();
  await page.route('**/geometry.html', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Mesh check</title>' })
  );
  await page.goto(server.resolvedUrls.local[0] + 'geometry.html');

  const report = await page.evaluate(async () => {
    const T = await import('/@id/three');
    const { makeCore } = await import('/src/model/core.ts');
    const { makeHousing } = await import('/src/model/housing.ts');
    const { makeLens } = await import('/src/model/lens.ts');
    const { PARTS } = await import('/src/engine/catalog.ts');
    const pieces = { ...makeCore(), ...makeHousing(), ...makeLens() };
    const errors = [];
    let meshes = 0,
      triangles = 0,
      vertices = 0;
    const owners = new Map();
    const face = new T.Triangle();
    const center = new T.Vector3(6, -4, 0);
    const channel = new T.Box3(new T.Vector3(-17, -25, -16), new T.Vector3(29, 17, 13)).expandByScalar(
      -0.001
    );
    let portRadius = Infinity;
    const edge = new T.Line3(),
      nearest = new T.Vector3();

    // Sweep the other modules' complete envelopes along Z through each aperture.
    // Ignore parts entirely outside the surrounding plate and tangent surfaces.
    function sweeps(plate) {
      const outer = new T.Box3().setFromCenterAndSize(
        new T.Vector3(...plate.center),
        new T.Vector3(...plate.size)
      );
      const probes = [];
      for (const {
        id,
        center: [x, y],
        size: [w, h],
      } of PARTS) {
        const prism = new T.Box3()
          .setFromCenterAndSize(new T.Vector3(x, y, plate.center[2]), new T.Vector3(w, h, plate.size[2] + 1))
          .expandByScalar(-0.001);
        if (id !== plate.id && outer.intersectsBox(prism)) probes.push({ id, prism, hit: false });
      }
      return probes;
    }

    // Test the entire projected face. A triangle can bridge an opening even
    // when every vertex lies outside it. Axial walls project to line segments.
    function checkPort(a, b, c) {
      a.z = b.z = c.z = 0;
      if (face.containsPoint(center)) portRadius = 0;
      for (const [p, q] of [
        [a, b],
        [b, c],
        [c, a],
      ]) {
        if (p.equals(q)) nearest.copy(p);
        else edge.set(p, q).closestPointToPoint(center, true, nearest);
        portRadius = Math.min(portRadius, nearest.distanceTo(center));
      }
    }

    for (const part of PARTS) {
      const { id, size } = part;
      const group = pieces[id];
      if (!group?.isGroup) throw new Error('Missing 3D group for ' + id);
      group.updateMatrixWorld(true);
      const bounds = new T.Box3();
      const probes = id === 'frame' || id === 'front' ? sweeps(part) : [];
      let obstructed = false;
      group.traverse((mesh) => {
        if (!mesh.isMesh) return;
        meshes++;
        // Hover and X-ray change emissive properties in place.
        for (const material of [mesh.material].flat()) {
          const other = owners.get(material);
          if (other && other !== id) errors.push(id + ' shares a material with ' + other);
          owners.set(material, id);
        }
        const {
          index,
          attributes: { position },
        } = mesh.geometry;
        vertices += position.count;
        const points = Array.from({ length: position.count }, (_, i) => {
          const v = new T.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
          bounds.expandByPoint(v);
          return v;
        });
        const count = (index || position).count;
        if (count % 3) throw new Error(id + ' has an incomplete triangle');
        triangles += count / 3;
        if (id !== 'frame' && id !== 'front') return;
        const at = (i) => points[index ? index.getX(i) : i];
        for (let i = 0; i < count; i += 3) {
          face.set(at(i), at(i + 1), at(i + 2));
          for (const probe of probes) probe.hit ||= probe.prism.intersectsTriangle(face);
          if (id === 'frame') obstructed ||= channel.intersectsTriangle(face);
          else checkPort(face.a, face.b, face.c);
        }
      });
      if (obstructed) errors.push('Mesh intrudes into the 46 × 42 mm chassis channel');
      if (probes.length) {
        const allowed = id === 'front' ? ['filter', 'sensor'] : ['filter', 'processor', 'sensor', 'shutter'];
        const clear = probes
          .filter((p) => !p.hit)
          .map((p) => p.id)
          .sort();
        if (clear.join() !== allowed.join())
          errors.push('Incorrect clearances through ' + id + ' for ' + clear);
      }
      for (const [i, axis] of ['x', 'y', 'z'].entries()) {
        for (const sign of [-1, 1]) {
          const wall = part.center[i] + (sign * size[i]) / 2;
          const actual = (sign === 1 ? bounds.max : bounds.min)[axis];
          const excess = sign * (actual - wall);
          // Allow floating-point noise outward and up to 40 microns of
          // inward clearance for the machined lens seams.
          if (!Number.isFinite(actual) || excess > 0.001 || excess < -0.04) {
            errors.push(`${id} ${axis} wall at ${actual} mm, expected ${wall} mm`);
          }
        }
      }
    }
    return {
      expected: PARTS.map((p) => p.id),
      actual: Object.keys(pieces),
      meshes,
      triangles,
      vertices,
      portRadius,
      errors,
    };
  });

  const { expected, actual, meshes, triangles, vertices, portRadius, errors } = report;
  assert.deepEqual(actual.sort(), expected.sort());
  assert.deepEqual(errors, []);
  // The inscribed 96-sided light trap narrows the nominal radius between vertices.
  assert.ok(
    Math.abs(portRadius - 24 * Math.cos(Math.PI / 96)) < 0.001,
    'Unexpected front port radius of ' + portRadius + ' mm'
  );
  console.log(
    `Verified ${actual.length} modules, ${meshes} meshes, ${vertices} vertices and ${triangles} triangles.`
  );
  console.log(`Clear chassis channel 46 × 42 mm. Minimum front opening radius ${portRadius.toFixed(4)} mm.`);

  const playback = await page.evaluate(checkPlayback);
  assert.equal(playback.routes, 33);
  assert.deepEqual(playback.errors, []);
  console.log(
    `Checked all part pairs in ${playback.frames} poses across ${playback.routes} unlocked routes.`
  );
} finally {
  await browser?.close();
  await server.close();
}

// Relate can forget a part once removed. The animation still has to park
// it somewhere that leaves all subsequent moves clear.
async function checkPlayback() {
  const T = await import('/@id/three');
  const { PARTS } = await import('/src/engine/catalog.ts');
  const { VECTORS } = await import('/src/engine/types.ts');
  const { planFor } = await import('/src/engine/client.ts');
  const { layout } = await import('/src/model/studio.ts');
  const errors = [];
  const samples = 20,
    epsilon = 1e-6;
  let routes = 0,
    frames = 0;
  const parts = PARTS.map(({ id, center, size }) => ({
    id,
    origin: new T.Vector3(...center),
    size: new T.Vector3(...size),
    box: new T.Box3(),
    delta: new T.Vector3(),
  }));
  const overlap = new T.Box3(),
    span = new T.Vector3();

  function passes(plate) {
    if (plate.id !== 'frame' && plate.id !== 'front') return false;
    // Both channels run through Z. Check the entire XY overlap footprint in
    // the moving plate's coordinates, including when the chassis moves in Y.
    const x = 6 + plate.delta.x,
      y = -4 + plate.delta.y;
    const dx = Math.max(x - overlap.min.x, overlap.max.x - x);
    const dy = Math.max(y - overlap.min.y, overlap.max.y - y);
    return plate.id === 'frame'
      ? dx <= 23 + epsilon && dy <= 21 + epsilon
      : Math.hypot(dx, dy) <= 24 + epsilon;
  }

  for (const { id } of parts) {
    const { plan } = await planFor(id, []);
    for (const route of plan.routes) {
      routes++;
      const key = id + ' via ' + route.dir;
      const failures = new Map();
      for (let t = 0; t <= samples * route.moves.length; t++) {
        frames++;
        const progress = t / samples;
        const offsets = layout(route, progress);
        for (const part of parts) {
          const { delta } = part;
          delta.copy(offsets.get(part.id) ?? new T.Vector3());
          const i = route.moves.findIndex((m) => m.id === part.id);
          const distance = delta.length();
          if (i < 0 || progress <= i) {
            if (distance !== 0) throw new Error(key + ' moved ' + part.id + ' prematurely');
          } else {
            const axis = new T.Vector3(...VECTORS[route.moves[i].dir]);
            if (
              !Number.isFinite(distance) ||
              Math.abs(distance - delta.dot(axis)) > epsilon ||
              (progress >= i + 1 && distance < epsilon)
            ) {
              throw new Error(key + ' has invalid travel for ' + part.id + ' at ' + progress);
            }
          }
          part.box.setFromCenterAndSize(part.origin, part.size).translate(delta);
        }
        for (const [i, a] of parts.entries()) {
          for (let j = i + 1; j < parts.length; j++) {
            const b = parts[j];
            if (!a.box.intersectsBox(b.box)) continue;
            overlap.copy(a.box).intersect(b.box).getSize(span);
            if (Math.min(span.x, span.y, span.z) <= epsilon || passes(a) || passes(b)) continue;
            const pair = a.id + ' / ' + b.id;
            if (!failures.has(pair)) failures.set(pair, progress);
          }
        }
      }
      for (const [pair, t] of failures) errors.push(`${key}: ${pair} intersect at step ${t}`);
    }
  }
  return { routes, frames, errors };
}
