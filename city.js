import * as T from "three";
export function city(scene, land, stations) {
  const town = new T.Group(),
    ground = new T.Group();
  scene.add(town, ground);
  let seed = 24;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const cube = new T.BoxGeometry(),
    ball = new T.DodecahedronGeometry(0.5),
    batches = new Map();
  function block(x, y, z, w, h, l, color, geo = cube, angle = 0) {
    if (!batches.has(geo)) batches.set(geo, []);
    batches.get(geo).push([x, y, z, w, h, l, color, angle]);
  }
  for (const ring of land) {
    const shape = new T.Shape(ring.map(([x, z]) => new T.Vector2(x, -z)));
    const mesh = new T.Mesh(
      new T.ExtrudeGeometry(shape, { depth: 0.72, bevelEnabled: false }),
      new T.MeshStandardMaterial({ color: 0xffefd0 }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = -0.72;
    mesh.receiveShadow = true;
    ground.add(mesh);
  }
  function tree(x, z) {
    let s = 0.32 + rand() * 0.44;
    block(
      x,
      0.36,
      z,
      s,
      s * 1.45,
      s,
      ["#68af51", "#9acc59", "#42a46b", "#b6d953"][Math.floor(rand() * 4)],
      ball,
    );
  }
  const park = (x, z) => x > -7.7 && x < 0.25 && z < -21 && z > -62;
  block(-3.75, 0.04, -41.5, 7.9, 0.08, 41, "#98d65c");
  for (let i = 0; i < 950; i++) {
    let x = -7.45 + rand() * 7.4,
      z = -61.6 + rand() * 40;
    if (Math.abs(x + 3.7) > 2.4 || Math.sin(z * 1.4 + x) > -0.2) tree(x, z);
  }
  for (let z of [-47, -46, -45, -35, -26])
    block(-3, 0.12, z, 4, 0.15, 3, "#54c4d6", ball);
  const colors = [
    "#faf3df",
    "#f4d6ab",
    "#fff6eb",
    "#e1eaf0",
    "#e5c3a2",
    "#b5d1db",
    "#ffe7cb",
    "#faab82",
  ];
  for (let z = -153; z < 57; z += 1.48) {
    const xs = [];
    land[0].forEach(([a, b], i) => {
      if (!i) return;
      let [c, d] = land[0][i - 1];
      if (b > z != d > z) xs.push(a + ((c - a) * (z - b)) / (d - b));
    });
    xs.sort((a, b) => a - b);
    for (let i = 0; i < xs.length; i += 2) {
      for (let x = Math.ceil(xs[i]); x < xs[i + 1]; x++) {
        if (park(x, z)) continue;
        if (x - xs[i] < 1 || xs[i + 1] - x < 1 || z < -116 || rand() < 0.12) {
          tree(x, z);
          continue;
        }
        if (x % 4 === 0) continue;
        const tall =
          (z > -19 && z < 6 && Math.abs(x) < 8) || (z > 40 && z < 53 && x < 9);
        const h = 0.32 + rand() ** 2 * (tall ? 3.9 : 1.3);
        let c = colors[Math.floor(rand() * colors.length)];
        block(x, h / 2, z, 0.88, h, 1.08, c);
        if (h > 1.3) {
          block(x, h + 0.1, z, 0.6, 0.22, 0.77, c);
          if (tall && rand() < 0.55)
            for (let y = 0.38; y < h; y += 0.38)
              block(x, y, z, 0.895, 0.12, 1.09, "#87a6b7");
        }
      }
    }
  }
  // Model outer neighborhoods at lower density, clustered along subway corridors.
  const neighborhoods = new Set();
  for (const [, x, z] of Object.values(stations)) {
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++)
        neighborhoods.add(
          Math.floor(x / 6) + i + "," + (Math.floor(z / 6) + j),
        );
  }
  for (const ring of land.slice(1)) {
    const ys = ring.map((p) => p[1]);
    for (let z = Math.min(...ys) + 1.3; z < Math.max(...ys); z += 2.5) {
      const xs = [];
      for (let i = 1; i < ring.length; i++) {
        const [a, b] = ring[i - 1],
          [c, d] = ring[i];
        if (b > z != d > z) xs.push(a + ((c - a) * (z - b)) / (d - b));
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i < xs.length; i += 2) {
        for (let x = xs[i] + 1.4; x < xs[i + 1] - 1.3; x += 2.25) {
          if (!neighborhoods.has(Math.floor(x / 6) + "," + Math.floor(z / 6)))
            continue;
          if (rand() < 0.21) {
            tree(x, z);
            continue;
          }
          const h = 0.35 + rand() ** 2 * 1.5;
          block(
            x,
            h / 2,
            z,
            1.65,
            h,
            1.92,
            colors[Math.floor(rand() * colors.length)],
          );
        }
      }
    }
  }
  function tower(x, z, h, c) {
    for (let i = 0; i < 4; i++)
      block(
        x,
        h * (0.31 + i * 0.1),
        z,
        1.6 - i * 0.32,
        h * 0.62,
        1.6 - i * 0.32,
        c,
      );
    for (let j = 1; j < 6; j++)
      for (let side of [-1, 1]) {
        block(
          x + side * 0.803,
          h * 0.31,
          z + (j - 3) * 0.27,
          0.02,
          h * 0.57,
          0.102,
          "#68879b",
        );
        block(
          x + (j - 3) * 0.27,
          h * 0.31,
          z + side * 0.803,
          0.102,
          h * 0.57,
          0.02,
          "#68879b",
        );
      }
    block(x, h, z, 0.17, h * 0.41, 0.17, "#f8f5eb");
  }
  tower(0, 0, 11, "#ffe3a8");
  tower(5, -6, 6.3, "#e9f7ff");
  tower(1, 46, 10.5, "#86bad8");
  // Brooklyn Bridge, compressed span
  const bridgeX = 12.4,
    bridgeZ = 46;
  block(bridgeX + 6, 0.64, bridgeZ, 14, 0.32, 1.25, "#d69361");
  for (let side of [-1, 1]) {
    let z = bridgeZ + side * 0.65;
    for (let x of [bridgeX + 2, bridgeX + 10]) {
      block(x, 1.62, z, 0.62, 4.4, 0.35, "#ebbd8f");
      block(x, 3.48, bridgeZ, 0.65, 0.52, 1.62, "#ffd1a9");
    }
    for (let i = 0; i <= 48; i++) {
      let d = i / 4,
        y =
          1.15 +
          2.6 * (d < 2 ? d / 2 : d > 10 ? (12 - d) / 2 : (d - 6) / 4) ** 2;
      block(bridgeX + d, y, z, 0.29, 0.14, 0.13, "#fff2dc");
      if (i % 2 === 0)
        block(bridgeX + d, 0.4 + y / 2, z, 0.065, y - 0.8, 0.065, "#f3eee7");
    }
  }
  // Ferries and wakes
  for (let i = 0; i < 10; i++) {
    const x = -21 - rand() * 12,
      z = rand() * 120 - 60;
    block(x, -0.55, z, 1, 0.38, 2.5, "white");
    block(x, -0.23, z, 0.78, 0.3, 1.55, i % 2 ? "#ff7541" : "#2577aa");
    block(x, -0.01, z, 0.53, 0.2, 1, "white");
    block(x, -0.68, z + 2, 0.7, 0.05, 2, "#c5f5f6");
  }
  for (let i = 0; i < 4700; i++)
    block(
      rand() * 220 - 110,
      -0.683,
      rand() * 350 - 200,
      0.25 + rand() * 0.88,
      0.02,
      0.075,
      rand() < 0.3 ? "#ebffff" : "#a4e4ee",
      cube,
      0.89,
    );
  for (let [geo, rows] of batches) {
    let mesh = new T.InstancedMesh(
      geo,
      new T.MeshStandardMaterial({ flatShading: true }),
      rows.length,
    );
    rows.forEach(([x, y, z, w, h, l, c, a], i) => {
      mesh.setMatrixAt(
        i,
        new T.Matrix4()
          .makeRotationY(a)
          .scale(new T.Vector3(w, h, l))
          .setPosition(x, y, z),
      );
      mesh.setColorAt(i, new T.Color(c));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    town.add(mesh);
  }
  return { town, ground };
}
