export function engine({ patterns, runs }) {
  const schedules = {};
  for (const [route, head, path, stops] of patterns) {
    let length = 0;
    path.forEach(([x, z], i) => {
      if (i) length += Math.hypot(x - path[i - 1][0], z - path[i - 1][1]);
      path[i].push(length);
    });
  }
  for (const [p, ...times] of runs) {
    const [route, head, , stops] = patterns[p];
    stops
      .slice(0, -1)
      .forEach(([id], i) =>
        (schedules[id] ??= []).push({ route, head, time: times[i * 2 + 1] }),
      );
  }
  function locate(run, now) {
    const [route, head, path, stops] = patterns[run[0]];
    const t = now < run[1] ? now + 86400 : now;
    if (t < run[1] || t > run.at(-1) || path.length < 2) return;
    let i = 1;
    while (i < stops.length - 1 && t > run[2 * i + 1]) i++;
    let start = path[stops[i - 1][1]][2],
      end = path[stops[i][1]][2];
    let d =
      start +
      (end - start) *
        Math.max(
          0,
          (t - run[2 * i]) / Math.max(1, run[2 * i + 1] - run[2 * i]),
        );
    let j = 1;
    while (j < path.length - 1 && path[j][2] < d) j++;
    let [x, z, a] = path[j - 1],
      [u, v, b] = path[j],
      f = (d - a) / (b - a || 1);
    return {
      route,
      head,
      x: x + (u - x) * f,
      z: z + (v - z) * f,
      angle: Math.atan2(u - x, v - z),
      next: stops[i][0],
      eta: run[2 * i + 1] - t,
    };
  }
  return { locate, schedules };
}
