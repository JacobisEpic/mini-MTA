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
          Math.hypot(x, z) < 1.7 ||
          Math.hypot(x - 5, z + 6) < 1.4 ||
          Math.hypot(x - 1, z - 46) < 1.55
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
  facade(5, -6, 2, 0, 1.6, silver, 7);
  facade(5, -6, 1.58, 1.6, 4.22, silver, 6);
  for (let j = 0; j < 6; j++) {
    const w = 1.85 - j * 0.25;
    block(5, 5.95 + j * 0.36, -6, w, 0.76, w, silver, dome, Math.PI / 8);
    block(5, 5.92 + j * 0.36, -6, w * 0.95, 0.11, w * 0.95, steel, drum);
  }
  block(5, 8.5, -6, 0.28, 2, 0.28, silver, cone);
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
  block(1, 0.75, 46, 2.34, 1.5, 2.34, "#477ca1");
  block(1, 0, 46, 1, 1, 1, "#58acce", glass);
  block(1, 10.08, 46, 1.4, 0.16, 1.4, silver, cube, Math.PI / 4);
  block(1, 11.36, 46, 0.105, 2.65, 0.105, steel, drum);
  block(1, 12.7, 46, 0.17, 0.17, 0.17, "#ff7156", ball);
  const landmarks = [
    { name: "Empire State Building", x: 0, y: 12.4, z: 0, span: 16 },
    { name: "Chrysler Building", x: 5, y: 9.5, z: -6, span: 14 },
    { name: "One World Trade Center", x: 1, y: 12.7, z: 46, span: 16 },
    { name: "Brooklyn Bridge", x: 18.4, y: 3.9, z: 46, span: 23 },
    { name: "Central Park", x: -3.75, y: 1, z: -41.5, span: 32 },
  ];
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
  return { town, ground, landmarks };
}
