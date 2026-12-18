// Tilt is measured from directly overhead. Keep the horizon out of frame.
const rad = Math.PI / 180;
export const limitTilt = (value) => Math.max(0, Math.min(68 * rad, value));
export const limitSpan = (value) => Math.max(10, Math.min(1600, value));
const wrap = (value) => Math.atan2(Math.sin(value), Math.cos(value));
const deadZone = (v, min) => Math.sign(v) * Math.max(0, Math.abs(v) - min);

// Inverse of the orthographic ground-plane projection, in world units.
export function offset(dx, dy, { angle, tilt, span }, width) {
  const s = Math.sin(angle),
    c = Math.cos(angle),
    k = span / width;
  const depth = dy / Math.cos(tilt);
  return [(dx * c + depth * s) * k, (depth * c - dx * s) * k];
}
function measure([a, b]) {
  const dx = b.clientX - a.clientX,
    dy = b.clientY - a.clientY;
  return {
    x: (a.clientX + b.clientX) / 2,
    y: (a.clientY + b.clientY) / 2,
    distance: Math.max(20, Math.hypot(dx, dy)),
    angle: Math.atan2(dy, dx),
  };
}

// Always compute from the original camera to avoid accumulating touch jitter.
export function startGesture(points, camera, width, height) {
  const origin = measure(points);
  const [ax, az] = offset(
    origin.x - width / 2,
    origin.y - height / 2,
    camera,
    width,
  );
  let mode = null,
    turn = 0,
    lastAngle = origin.angle;
  return (current) => {
    const p = measure(current);
    turn += wrap(p.angle - lastAngle);
    lastAngle = p.angle;
    const dy = p.y - origin.y,
      dx = p.x - origin.x;
    const spread = p.distance - origin.distance;
    const vertical = current.map(
      (finger, i) => finger.clientY - points[i].clientY,
    );
    if (!mode) {
      const parallel =
        vertical[0] * vertical[1] > 0 &&
        Math.min(...vertical.map(Math.abs)) > 5 &&
        Math.abs(vertical[0] - vertical[1]) < Math.abs(dy) * 0.8;
      if (
        parallel &&
        Math.abs(dy) > 10 &&
        Math.abs(dy) > Math.abs(dx) * 1.15 &&
        Math.abs(spread) < Math.max(12, Math.abs(dy) * 0.6)
      )
        mode = "tilt";
      else if (
        Math.abs(spread) > 8 ||
        Math.abs(turn) > 6 * rad ||
        Math.hypot(dx, dy) > 16
      )
        mode = "transform";
      else return null;
    }
    if (mode === "tilt") {
      return {
        ...camera,
        tilt: limitTilt(camera.tilt - deadZone(dy, 9) * rad * 0.31),
      };
    }
    // Independent thresholds let a pinch include an intentional twist.
    const raw = wrap(camera.angle + deadZone(turn, 4 * rad));
    const angle = Math.abs(raw) < 2.5 * rad ? 0 : raw;
    const ratio = origin.distance / (origin.distance + deadZone(spread, 6));
    const view = {
      ...camera,
      angle,
      span: limitSpan(camera.span * ratio ** 0.85),
    };
    const [bx, bz] = offset(p.x - width / 2, p.y - height / 2, view, width);
    return { ...view, x: camera.x + ax - bx, z: camera.z + az - bz };
  };
}
