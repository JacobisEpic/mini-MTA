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
  const drum = new T.CylinderGeometry(0.5, 0.5, 1, 10),
    cone = new T.ConeGeometry(0.5, 1, 10),
    dome = new T.CylinderGeometry(0.23, 0.5, 1, 8);
  const building = cube.clone();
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
  // Centers use the same rotated 100 m grid as the GTFS importer. The
  // footprints are slightly enlarged so the silhouettes read at phone scale.
  const chrysler = {
    name: "Chrysler Building",
    x: 5.89,
    y: 9.5,
    z: -7.32,
    span: 14,
  };
  const wtc = {
    name: "One World Trade Center",
    x: -1.26,
    y: 12.7,
    z: 46.02,
    span: 16,
  };
  const bridge = {
    name: "Brooklyn Bridge",
    x: 14.47,
    y: 3.9,
    z: 45.7,
    span: 23,
  };
  const garden = {
      name: "Madison Square Garden",
      x: -6.82,
      z: 1.1,
      y: 1.75,
      span: 10,
    },
    stadium = {
      name: "Yankee Stadium",
      x: 0.28,
      z: -103.24,
      y: 1.65,
      span: 11,
    },
    globe = { name: "Unisphere", x: 105.13, z: -55.61, y: 3.55, span: 10 },
    wheel = {
      name: "Coney Island Wonder Wheel",
      x: 98.08,
      z: 166.74,
      y: 4.45,
      span: 10,
    };
  function near(x, z, p, radius) {
    return (x - p.x) ** 2 + (z - p.z) ** 2 < radius ** 2;
  }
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
        if (
          park(x, z) ||
          near(x, z, garden, 2.27) ||
          Math.hypot(x, z) < 1.7 ||
          near(x, z, chrysler, 1.6) ||
          near(x, z, wtc, 1.85) ||
          (Math.abs(z - bridge.z) < 1.35 && Math.abs(x - bridge.x) < 5.9)
        )
          continue;
        if (x - xs[i] < 1 || xs[i + 1] - x < 1 || z < -116 || rand() < 0.12) {
          tree(x, z);
          continue;
        }
        if (x % 4 === 0) continue;
        const tall =
          (z > -19 && z < 6 && Math.abs(x) < 8) || (z > 40 && z < 53 && x < 9);
        const h = 0.32 + rand() ** 2 * (tall ? 3.9 : 1.3);
        let c = colors[Math.floor(rand() * colors.length)];
        block(x, h / 2, z, 0.88, h, 1.08, c, building);
        if (h > 0.8 && h < 1.6 && rand() < 0.18) {
          block(x, h + 0.09, z, 0.36, 0.2, 0.36, "#425875");
          block(x, h + 0.33, z, 0.34, 0.38, 0.34, "#ad6746", drum);
          block(x, h + 0.59, z, 0.47, 0.18, 0.47, "#4d6070", cone);
        }
        if (h > 1.3) {
          block(x, h + 0.1, z, 0.6, 0.22, 0.77, c);
          if (tall && rand() < 0.32)
            for (let y = 0.38; y < h; y += 0.38)
              block(x, y, z, 0.895, 0.12, 1.09, "#5b91a8");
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
          if (
            near(x, z, globe, 6) ||
            near(x, z, stadium, 3.5) ||
            near(x, z, wheel, 3.1) ||
            (Math.abs(z - bridge.z) < 1.7 && Math.abs(x - bridge.x) < 6.6)
          )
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
            building,
          );
        }
      }
    }
  }
  // Art Deco setbacks, fluted limestone and a lit mast.
  const limestone = "#f6d9a5",
    steel = "#698698",
    silver = "#e0f5ff";
  function facade(x, z, width, base, height, color, count) {
    block(x, base + height / 2, z, width, height, width, color);
    for (let j = 0; j < count; j++)
      for (const side of [-1, 1]) {
        const d = width * ((j + 0.5) / count - 0.5),
          pane = (width * 0.51) / count;
        block(
          x + d,
          base + height / 2,
          z + (side * width) / 2,
          pane,
          height * 0.94,
          0.025,
          steel,
        );
        block(
          x + (side * width) / 2,
          base + height / 2,
          z + d,
          0.025,
          height * 0.94,
          pane,
          steel,
        );
      }
  }
  facade(0, 0, 2.6, 0, 1.5, limestone, 9);
  facade(0, 0, 2.1, 1.5, 1.3, limestone, 8);
  facade(0, 0, 1.55, 2.8, 5.6, limestone, 6);
  facade(0, 0, 1.19, 8.4, 0.94, limestone, 5);
  for (let j = 0; j < 4; j++)
    block(
      0,
      9.45 + j * 0.19,
      0,
      1.06 - j * 0.17,
      0.2,
      1.06 - j * 0.17,
      j % 2 ? "#ffc34b" : silver,
    );
  block(0, 10.61, 0, 0.28, 1, 0.28, steel, drum);
  block(0, 11.67, 0, 0.1, 1.38, 0.1, silver, drum);
  block(0, 12.4, 0, 0.18, 0.18, 0.18, "#f85238", ball);
  // Chrysler's nested, scalloped steel crown.
  facade(chrysler.x, chrysler.z, 2, 0, 1.6, silver, 7);
  facade(chrysler.x, chrysler.z, 1.58, 1.6, 4.22, silver, 6);
  for (let j = 0; j < 6; j++) {
    const w = 1.85 - j * 0.25;
    block(
      chrysler.x,
      5.95 + j * 0.36,
      chrysler.z,
      w,
      0.76,
      w,
      silver,
      dome,
      Math.PI / 8,
    );
    block(
      chrysler.x,
      5.92 + j * 0.36,
      chrysler.z,
      w * 0.95,
      0.11,
      w * 0.95,
      steel,
      drum,
    );
  }
  block(chrysler.x, 8.5, chrysler.z, 0.28, 2, 0.28, silver, cone);
  // One World Trade Center, a square base twisting into a smaller square roof.
  const glass = new T.BufferGeometry(),
    vertices = [];
  const corner = (i, top) => {
    const a = (i * Math.PI) / 2 + (top ? 0 : Math.PI / 4);
    return [
      Math.sin(a) * (top ? 1 : 1.65),
      top ? 10 : 1.5,
      Math.cos(a) * (top ? 1 : 1.65),
    ];
  };
  for (let i = 0; i < 4; i++) {
    const a = corner(i, false),
      b = corner(i + 1, false),
      c = corner(i, true),
      d = corner(i + 1, true);
    vertices.push(...a, ...b, ...d, ...a, ...d, ...c, 0, 10, 0, ...c, ...d);
  }
  glass.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  glass.computeVertexNormals();
  block(wtc.x, 0.75, wtc.z, 2.34, 1.5, 2.34, "#477ca1");
  block(wtc.x, 0, wtc.z, 1, 1, 1, "#58acce", glass);
  block(wtc.x, 10.08, wtc.z, 1.4, 0.16, 1.4, silver, cube, Math.PI / 4);
  block(wtc.x, 11.36, wtc.z, 0.105, 2.65, 0.105, steel, drum);
  block(wtc.x, 12.7, wtc.z, 0.17, 0.17, 0.17, "#ff7156", ball);
  // Beams share the box instance batch with buildings and railings.
  const up = new T.Vector3(0, 1, 0),
    tau = 2 * Math.PI;
  function beam(a, b, width, color) {
    const axis = b.clone().sub(a);
    const mid = a.clone().lerp(b, 0.5);
    const length = axis.length();
    const rotation = new T.Quaternion().setFromUnitVectors(
      up,
      axis.normalize(),
    );
    block(
      mid.x,
      mid.y,
      mid.z,
      width,
      length + width * 0.5,
      width,
      color,
      cube,
      rotation,
    );
  }
  function radial(p, r, h, a) {
    return new T.Vector3(p.x + r * Math.sin(a), h, p.z + r * Math.cos(a));
  }
  function ring(p, diameter, base, height, c, geo = drum) {
    block(p.x, base + height / 2, p.z, diameter, height, diameter, c, geo);
  }
  // Madison Square Garden's drum, alternating ribs and radial cable roof.
  ring(garden, 3.1, 0, 0.95, "#877564");
  ring(garden, 3.25, 0.95, 0.25, "#486378");
  ring(garden, 3.35, 1.2, 0.18, limestone);
  ring(garden, 3.12, 1.38, 0.13, "#b6c4ca");
  ring(garden, 0.63, 1.51, 0.15, steel);
  for (let i = 0; i < 40; i++) {
    const a = (i * tau) / 40,
      p = radial(garden, 1.54, 0.53, a);
    block(p.x, p.y, p.z, 0.12, 1.06, 0.13, limestone, cube, a);
    if (i % 2 === 0)
      beam(
        radial(garden, 0.29, 1.64, a),
        radial(garden, 1.5, 1.49, a),
        0.038,
        silver,
      );
  }
  // Open Bronx ballpark, stepped navy stands, infield and arched frieze.
  ring(stadium, 4.45, 0, 0.07, "#75bb5e");
  block(
    stadium.x,
    0.081,
    stadium.z + 0.37,
    1.15,
    0.025,
    1.15,
    "#e5af72",
    cube,
    Math.PI / 4,
  );
  block(
    stadium.x,
    0.103,
    stadium.z + 0.37,
    0.85,
    0.025,
    0.85,
    "#71ae49",
    cube,
    Math.PI / 4,
  );
  for (let i = 0; i < 32; i++) {
    const a = (i * tau) / 32;
    if (i % 8 === 0) {
      const base = radial(stadium, 0.76, 0.13, a);
      block(base.x, base.y, base.z + 0.37, 0.115, 0.035, 0.115, "white");
    }
    const tier = (r, y, w, h, d, color) => {
      const p = radial(stadium, r, y, a);
      block(p.x, y, p.z, w, h, d, color, cube, a);
    };
    const h = i > 11 && i < 21 ? 0.45 : 1.06;
    tier(2, h / 2, 0.42, h, 0.25, "#eee1cb");
    tier(1.5, h * 0.16, 0.31, h * 0.31, 0.33, "#4774aa");
    tier(1.79, h * 0.34, 0.37, h * 0.68, 0.32, "#24497c");
    tier(2, h + 0.08, 0.07, 0.16, 0.08, "white");
    tier(2, h + 0.17, 0.41, 0.05, 0.11, "white");
  }
  block(stadium.x, 0.92, stadium.z - 2, 1.76, 0.85, 0.13, "#16395a");
  block(stadium.x, 0.96, stadium.z - 1.92, 1.54, 0.55, 0.04, "#4a9aca");
  // Flushing Meadows globe and orbital bands, with a tier of fountain jets.
  ring(globe, 10, 0, 0.08, "#8ac762");
  ring(globe, 5, 0.08, 0.12, "#efe7d3");
  ring(globe, 4.55, 0.2, 0.045, "#3eafcc");
  ring(globe, 1.38, 0.245, 0.92, steel, dome);
  const radius = 1.32;
  function hoop(point, color, width) {
    let prev = point(0);
    for (let i = 1; i <= 28; i++) {
      const next = point((tau * i) / 28);
      beam(prev, next, width, color);
      prev = next;
    }
  }
  for (let i = 0; i < 6; i++) {
    hoop(
      (t) =>
        radial(
          globe,
          radius * Math.sin(t),
          2.21 + radius * Math.cos(t),
          (tau * i) / 12,
        ),
      silver,
      0.042,
    );
  }
  for (let i = -2; i <= 2; i++) {
    const dy = i * 0.47;
    hoop(
      (t) => radial(globe, Math.sqrt(radius ** 2 - dy ** 2), 2.21 + dy, t),
      silver,
      0.045,
    );
  }
  for (const tilt of [-0.72, 0.43]) {
    hoop(
      (t) =>
        new T.Vector3(
          globe.x + 1.58 * Math.cos(t),
          2.21 + 1.58 * Math.sin(t) * Math.sin(tilt),
          globe.z + 1.58 * Math.sin(t) * Math.cos(tilt),
        ),
      steel,
      0.055,
    );
  }
  for (let i = 0; i < 28; i++) {
    const a = (tau * i) / 28,
      p = radial(globe, 2, 0.39, a);
    block(p.x, p.y, p.z, 0.08, 0.33, 0.08, "#d5ffff", cone);
    const t = radial(globe, 4.35, 0.38, a);
    block(t.x, t.y, t.z, 0.73, 0.95, 0.73, i % 2 ? "#449e63" : "#659b42", ball);
  }
  // Twin trusses, radial spokes, hanging cars and the orange A-frame.
  const rim = (r, a, d) =>
    new T.Vector3(
      wheel.x + Math.cos(a) * r,
      2.38 + Math.sin(a) * r,
      wheel.z + d,
    );
  for (const d of [-0.22, 0.22]) {
    hoop((a) => rim(1.85, a, d), "#ef6240", 0.082);
    hoop((a) => rim(1.4, a, d), steel, 0.046);
    for (let i = 0; i < 12; i++)
      beam(rim(0, 0, d), rim(1.85, (tau * i) / 12, d), 0.045, silver);
    for (const sign of [-1, 1])
      beam(
        new T.Vector3(wheel.x + sign * 1.06, 0.05, wheel.z + d * 2),
        rim(0, 0, d),
        0.14,
        "#ed642f",
      );
  }
  block(wheel.x, 2.38, wheel.z, 0.56, 0.56, 0.92, "#fea904", ball);
  for (let i = 0; i < 16; i++) {
    const a = (tau * i) / 16,
      p = rim(1.85, a, 0);
    block(
      p.x,
      p.y,
      p.z,
      0.32,
      0.33,
      0.53,
      ["#df4036", "#2c75ce", "#ffd038", "white"][i % 4],
    );
    block(p.x, p.y + 0.05, p.z, 0.33, 0.105, 0.54, "#284864");
  }
  const landmarks = [
    { name: "Empire State Building", x: 0, y: 12.4, z: 0, span: 16 },
    chrysler,
    wtc,
    bridge,
    { name: "Central Park", x: -3.75, y: 1, z: -41.5, span: 32 },
    garden,
    stadium,
    globe,
    wheel,
  ];
  // Brooklyn Bridge, compressed span
  const bridgeX = bridge.x - 6,
    bridgeZ = bridge.z;
  block(bridge.x, 0.64, bridgeZ, 11, 0.32, 1.25, "#d69361");
  for (let side of [-1, 1]) {
    let z = bridgeZ + side * 0.65;
    for (let x of [bridgeX + 3.5, bridgeX + 8.5]) {
      block(x, 1.62, z, 0.62, 4.4, 0.35, "#ebbd8f");
      block(x, 3.48, bridgeZ, 0.65, 0.52, 1.62, "#ffd1a9");
    }
    for (let i = 2; i <= 46; i++) {
      let d = i / 4,
        y =
          1.15 +
          2.6 *
            (d < 3.5
              ? (d - 0.5) / 3
              : d > 8.5
                ? (11.5 - d) / 3
                : (d - 6) / 2.5) **
              2;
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
      0,
    );
  for (let [geo, rows] of batches) {
    let mesh = new T.InstancedMesh(
      geo,
      new T.MeshStandardMaterial({ flatShading: true }),
      rows.length,
    );
    if (geo === building) {
      // Generate windows on vertical faces, fading to solid colors at map scale.
      mesh.material.onBeforeCompile = (shader) => {
        shader.vertexShader =
          "varying vec3 facadePosition;\n" +
          shader.vertexShader.replace(
            "#include <begin_vertex>",
            "#include <begin_vertex>\n facadePosition=mat3(instanceMatrix)*position;",
          );
        shader.fragmentShader =
          "varying vec3 facadePosition;\n" +
          shader.fragmentShader.replace(
            "#include <color_fragment>",
            `
          #include <color_fragment>
          vec2 grid=vec2(facadePosition.x+facadePosition.z,facadePosition.y)*vec2(4.2,3.8);
          vec2 pixel=fwidth(grid);
          vec2 cell=abs(fract(grid)-.5);
          float wall=step(.00001,abs(dFdx(facadePosition.y))+abs(dFdy(facadePosition.y)));
          float pane=(1.-smoothstep(.17,.28,cell.x))*(1.-smoothstep(.18,.34,cell.y));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.06,.18,.25),wall*pane*(1.-smoothstep(.22,.8,max(pixel.x,pixel.y)))*.79);
        `,
          );
      };
    }
    rows.forEach(([x, y, z, w, h, l, c, a], i) => {
      mesh.setMatrixAt(
        i,
        (a.isQuaternion
          ? new T.Matrix4().makeRotationFromQuaternion(a)
          : new T.Matrix4().makeRotationY(a)
        )
          .scale(new T.Vector3(w, h, l))
          .setPosition(x, y, z),
      );
      mesh.setColorAt(i, new T.Color(c));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    town.add(mesh);
  }
  return { town, ground, landmarks };
}
