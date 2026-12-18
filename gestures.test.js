import test from "node:test";
import assert from "node:assert/strict";
import { startGesture, offset, limitTilt } from "./gestures.js";
const camera = { angle: 0, tilt: 0.7, x: 4, z: 10, span: 55 };
const points = (x1, y1, x2, y2) => [
  { clientX: x1, clientY: y1 },
  { clientX: x2, clientY: y2 },
];
const start = points(100, 400, 300, 400);
const gesture = (a = start, view = camera) => startGesture(a, view, 400, 800);
test("tap jitter does not disturb the camera", () => {
  assert.equal(gesture()(points(102, 402, 297, 399)), null);
});
test("two-finger tilt ignores drift and stops at overhead and skyline limits", () => {
  const move = gesture();
  const v = move(points(104, 378, 298, 374));
  assert(v.tilt > camera.tilt);
  assert.deepEqual({ ...v, tilt: camera.tilt }, camera);
  assert.equal(move(points(130, 800, 318, 790)).tilt, 0);
  assert.equal(move(points(102, 45, 305, 31)).tilt, limitTilt(Infinity));
});
test("twist works clockwise and counterclockwise, including past the angle boundary", () => {
  const quarter = gesture()(points(200, 300, 200, 500));
  assert(quarter.angle > 1.4 && quarter.angle < 1.6);
  assert.equal(quarter.span, camera.span);
  assert.equal(quarter.tilt, camera.tilt);
  const result = gesture(points(300, 399, 100, 401))(
    points(297, 426, 103, 374),
  );
  assert(result.angle > 0 && result.angle < 0.3);
  const reverse = gesture()(points(200, 500, 200, 300));
  assert.equal(reverse.angle, -quarter.angle);
});
test("combined pinch and twist retain the ground point under the fingertips", () => {
  const move = gesture(points(50, 220, 150, 220));
  const view = move(points(70, 260, 250, 370));
  assert(view.span < camera.span);
  assert(view.angle > 0);
  const [dx, dz] = offset(-100, -180, camera, 400),
    [u, v] = offset(-40, -85, view, 400);
  assert(Math.abs(camera.x + dx - view.x - u) < 1e-8);
  assert(Math.abs(camera.z + dz - view.z - v) < 1e-8);
});
test("vertical pinch does not tilt or rotate", () => {
  const result = gesture(points(200, 350, 200, 450))(
    points(200, 250, 200, 550),
  );
  assert(result.span < camera.span);
  assert.equal(result.tilt, camera.tilt);
  assert.equal(result.angle, 0);
});
