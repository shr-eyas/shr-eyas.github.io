import * as T from "./vendor/three.js";
const $ = (s) => document.querySelector(s),
  canvas = $("#field"),
  reduced = matchMedia("(prefers-reduced-motion: reduce)");
const { sin, cos, pow, PI, abs } = Math,
  tau = PI * 2,
  V = T.Vector3;
let W, H, S, seed, notes, view, flowers, animation;
function rand() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}
const context = canvas.getContext("webgl2", { antialias: true, alpha: false });
if (!context) {
  $(".entry").hidden = true;
  $("[role=alert]").textContent =
    "This 3D garden needs WebGL 2. Please enable hardware acceleration or try another browser.";
  throw new Error("WebGL 2 unavailable");
}
const renderer = new T.WebGLRenderer({
  canvas,
  context,
  antialias: true,
  alpha: false,
});
const motes = $("#lights");
seed = 580;
for (let i = 0; i < 48; i++) {
  const mote = document.createElement("i"),
    size = 0.8 + rand() * 2;
  Object.assign(mote.style, {
    width: size + "px",
    height: size + "px",
    left: rand() * 100 + "%",
    top: rand() * 100 + "%",
    animationDelay: -rand() * 16 + "s",
    animationDuration: 6 + rand() * 10 + "s",
  });
  motes.append(mote);
}
const scene = new T.Scene(),
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 6000);
scene.background = new T.Color("#061b14");
const light = new T.OrthographicCamera(-1, 1, 1, -1, 1, 6000);
const shadow = new T.WebGLRenderTarget(2048, 2048);
shadow.depthTexture = new T.DepthTexture(2048, 2048);
const depthMaterial = new T.MeshBasicMaterial({ side: T.DoubleSide });
const uniforms = {
  writing: { value: null },
  sun: { value: new T.Matrix4() },
  shadowMapGarden: { value: shadow.depthTexture },
  zoom: { value: 1 },
  unlocked: { value: 0 },
  extent: { value: 1 },
};
const material = new T.ShaderMaterial({
  side: T.DoubleSide,
  uniforms,
  vertexShader: `
    attribute vec3 dye;
    varying vec3 ink, world, n;
    varying vec2 page;
    varying vec4 sunCoord;
    uniform mat4 sun;
    void main(){
      vec4 p=modelMatrix*vec4(position,1.);
      world=p.xyz;
      sunCoord=sun*p;
      n=mat3(modelMatrix)*normal;
      ink=dye;
      // Keep lettering legible on steeply cupped surfaces. The rest pose
      // supplies the horizontal direction while the intrinsic coordinates
      // follow the curl. Both stay fixed to the mesh when the camera moves.
      float blend=dye.g>max(dye.r,dye.b) ? .26 : .49;
      page=mix(uv,p.xy/57.,blend);
      gl_Position=projectionMatrix*viewMatrix*p;
    }`,
  fragmentShader: `
    varying vec3 ink, world, n;
    varying vec2 page;
    varying vec4 sunCoord;
    uniform sampler2D writing,shadowMapGarden;
    uniform float zoom, unlocked, extent;
    float shade(vec3 q,float bias){
      float sum=0.;
      for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
        float depth=texture2D(shadowMapGarden,q.xy+vec2(float(i),float(j))*.00084).r;
        sum+=smoothstep(-.0003,.0003,depth-q.z+bias);
      }
      return sum/9.;
    }
    void main(){
      vec3 N=normalize(n);
      vec3 eye=vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);
      if(dot(N,eye)<0.) N=-N;
      vec3 L=normalize(vec3(-.63,.78,1.));
      float facing=dot(N,L);
      float light=shade(sunCoord.xyz*.5+.5,.00036+.00038*(1.-abs(facing)));
      float fresnel=pow(1.-max(0.,dot(N,eye)),3.);
      float glint=pow(max(dot(N,normalize(eye+L)),0.),22.);
      float leaf=step(max(ink.r,ink.b),ink.g);
      float depth=clamp(.88+world.z/extent*.82,.27,1.);
      vec2 w=world.xy/extent;
      float canopy=.5+.22*sin(w.y*13.+w.x*8.)+.15*cos(w.y*18.-w.x*21.)+.12*sin(w.x*29.+w.y*22.);
      depth*=mix(1.,.62+.68*canopy,leaf);
      vec3 color=ink*(vec3(.47,.39,.44)+vec3(.64,.7,.57)*max(facing,0.)+.12*fresnel);
      color*=mix(vec3(.60,.51,.61),vec3(1.),light);
      // Cool reflected light keeps the recessed rose petals sky blue.
      if(ink.b>max(ink.r,ink.g)) {
        color+=vec3(.036,.145,.15)*(1.-light*max(facing,0.));
      }
      color+=vec3(1.,.86,.6)*(glint*.145+.085*fresnel)*light;
      color+=vec3(.12,.105,.008)*leaf*light*max(facing,0.);
      color*=depth;
      // At a distance the mip chain averages thousands of tiny glyphs.
      // As they resolve, leave only the illuminated ink on a dark ground.
      vec2 dx=dFdx(page),dy=dFdy(page);
      vec2 face=vec2(1.,1.);
      if(dx.x*dy.y<dx.y*dy.x)face.y=-1.;
      float a=textureGrad(writing,page*face,dx*face,dy*face).r;
      float detail=smoothstep(1.,6.5,zoom)*unlocked;
      float mean=textureLod(writing,page*face,7.).r;
      // Normalize for differences in ink density between scripts.
      float distant=pow(mix(a,mean,.28)/max(.035,mean),.36);
      float coverage=mix(min(1.19,distant),a,detail);
      if(unlocked<.5)coverage=.98;
      color=mix(vec3(.014,.025,.022),color+detail*(.39*sqrt(color)*(1.-color)+vec3(.105,.09,.09)),coverage);
      gl_FragColor=vec4(color,1.);
    }`,
});

function typeset() {
  const sheet = document.createElement("canvas");
  sheet.width = sheet.height = 2048;
  const ctx = sheet.getContext("2d");
  ctx.fillStyle = "black";
  ctx.fillRect(0, 0, 2048, 2048);
  ctx.fillStyle = "white";
  ctx.font = "600 37px system-ui,sans-serif";
  ctx.textBaseline = "middle";
  let i = 0;
  for (let row = 0; row < 32; row++) {
    // Justify each line to the texture boundary so the seam is invisible.
    let x = 0;
    const line = [];
    while (x < 2048) {
      const phrase = notes ? notes[i % notes.length][1] : "✧ ⋅ ❧ ⋅";
      const w = ctx.measureText(phrase).width;
      line.push({ phrase, x });
      x += w + 31;
      i++;
    }
    ctx.setTransform(2048 / x, 0, 0, 1, 0, 0);
    for (const word of line)
      ctx.fillText(word.phrase, word.x + 12, row * 64 + 32);
  }
  const tex = new T.CanvasTexture(sheet);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.anisotropy = 4;
  uniforms.writing.value?.dispose();
  uniforms.writing.value = tex;
  uniforms.unlocked.value = notes ? 1 : 0;
}
// Sample a curved surface into a triangle mesh. UVs follow its own growth axes.
function surface(parent, cols, rows, sample, angle = 0, flip = 1) {
  const positions = [],
    colors = [],
    uv = [],
    index = [],
    u0 = rand(),
    v0 = rand();
  for (let i = 0; i <= rows; i++)
    for (let j = 0; j <= cols; j++) {
      const [x, y, z, r, g, b, u, v] = sample(j / cols, i / rows);
      positions.push(x, y, z);
      colors.push(r, g, b);
      uv.push(
        u0 + 1.83 * (u * flip * cos(angle) - v * sin(angle)),
        v0 + 1.83 * (v * cos(angle) + u * flip * sin(angle)),
      );
      if (i && j) {
        const h = i * (cols + 1) + j;
        index.push(h - cols - 2, h - cols - 1, h, h - cols - 2, h, h - 1);
      }
    }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute("dye", new T.Float32BufferAttribute(colors, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const obj = new T.Mesh(geo, material);
  parent.add(obj);
  return obj;
}
function solid(group, geo, rgb, sx, sy) {
  const dye = [],
    uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    dye.push(...rgb);
    uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy);
  }
  geo.setAttribute("dye", new T.Float32BufferAttribute(dye, 3));
  const obj = new T.Mesh(geo, material);
  group.add(obj);
  return obj;
}
function stalk(g, points, r, color) {
  const path = new T.CatmullRomCurve3(points);
  solid(
    g,
    new T.TubeGeometry(path, 24, r, 10),
    color,
    path.getLength() / 100,
    r * 0.064,
  );
}
function pollen(g, p, r, color) {
  const o = solid(g, new T.SphereGeometry(r, 9, 6), color, r * 0.08, r * 0.04);
  o.position.copy(p);
  o.scale.y = 1.33;
}
function hibiscus(g, r) {
  for (let i = 0; i < 5; i++) {
    const phi = (i * tau) / 5,
      flop = rand() * 0.14;
    surface(
      g,
      84,
      46,
      (u, t) => {
        const k = 2 * u - 1;
        const a = phi + 0.29 * t + k * (0.63 + 0.17 * sin(t * PI));
        const fold =
          0.028 * sin(11 * k + i) +
          0.015 * sin(19 * k + 3 * t) +
          0.008 * sin(35 * k + i);
        const d =
          0.002 +
          t *
            (0.95 +
              0.045 * sin(phi) -
              0.32 * pow(abs(k), 3.7) +
              fold * pow(t, 4));
        const h =
          0.52 * Math.sqrt(t) -
          (0.3 + flop) * t * t +
          0.096 * k * t +
          0.14 * k * k * t +
          fold * t * t +
          0.006 * cos(18 * k) * t;
        const veins =
          pow(0.5 + 0.5 * cos(83 * k + 2 * sin(6 * t + k)), 6) * 0.089;
        const eye = Math.min(1, 0.09 + pow(t, 1.84) * 8);
        const lum = (1 - veins) * (0.75 + 0.29 * t + 0.095 * k);
        const tip = pow(t, 5);
        return [
          r * d * cos(a),
          r * d * sin(a),
          r * h,
          (0.3 + 0.76 * eye) * lum,
          (0.017 + 0.19 * eye + 0.23 * tip) * lum,
          (0.095 + 0.17 * eye + 0.105 * tip) * lum,
          (k * 0.71 * t * r) / 99,
          (t * r) / 97,
        ];
      },
      phi + g.rotation.z + 0.21 - PI / 2,
      -1,
    );
  }
  const axis = (t) =>
    new V(
      r * (0.25 * t + 0.18 * t * t),
      r * (0.27 * t + 0.11 * sin(PI * t)),
      r * (0.045 + 0.9 * t),
    );
  stalk(
    g,
    [axis(0), axis(0.28), axis(0.66), axis(1)],
    r * 0.019,
    [1, 0.3, 0.19],
  );
  for (let i = 0; i < 52; i++) {
    const t = 0.56 + (0.4 * i) / 52,
      a = i * 2.4,
      p = axis(t),
      end = p
        .clone()
        .add(
          new V(cos(a), sin(a), 0.55).multiplyScalar(
            r * (0.048 + 0.046 * rand()),
          ),
        );
    stalk(g, [p, p.clone().lerp(end, 0.59), end], r * 0.0036, [1, 0.72, 0.25]);
    pollen(g, end, r * (0.012 + rand() * 0.011), [
      1.18,
      0.74 + rand() * 0.26,
      0.12,
    ]);
  }
  for (let i = 0; i < 5; i++) {
    const a = (tau * i) / 5,
      p = axis(0.97),
      end = axis(1.09).add(
        new V(cos(a) * 0.065 * r, sin(a) * 0.065 * r, 0.02 * r),
      );
    stalk(g, [p, axis(1.025).lerp(end, 0.38), end], r * 0.007, [1, 0.27, 0.15]);
    pollen(g, end, r * 0.026, [1, 0.17, 0.12]);
  }
}
function rose(g, r) {
  const heart = solid(
    g,
    new T.SphereGeometry(0.54 * r, 30, 18),
    [0.14, 0.47, 0.78],
    r * 0.045,
    r * 0.032,
  );
  heart.position.z = 0.067 * r;
  // Successive petals cup the bud and curl back at their free edges.
  for (let i = 0; i < 27; i++) {
    const f = i / 26,
      phi = i * 2.39996;
    const radius = 0.055 + 0.96 * pow(f, 1.42);
    const spread = 1.42 - 0.58 * f,
      irr = rand() * 0.12;
    surface(
      g,
      44,
      28,
      (u, t) => {
        const k = u * 2 - 1,
          a = phi + k * spread * (0.86 + 0.14 * t) + 0.33 * t;
        const flare = pow(t, 5),
          edge = 1 - Math.sqrt(1 - pow(abs(k), 2.6));
        const d =
          radius *
          (0.29 + 0.5 * sin(t * 1.55) + 0.22 * flare + 0.145 * k - 0.31 * edge);
        const curl = (0.019 * sin(7 * k + i) + 0.009 * sin(k * 14)) * f;
        const h =
          (0.91 - 0.61 * pow(f, 1.68) + irr) * t +
          0.17 * f * sin(PI * t) +
          (0.084 * k - 0.31 * edge + curl) * t -
          0.084 * flare * sin(k * 4 + i) * f;
        const value = 0.32 + 0.43 * t + 0.25 * flare + 0.082 * k - 0.15 * edge;
        return [
          r * d * cos(a),
          r * d * sin(a),
          r * h,
          0.09 + 0.44 * value + 0.16 * flare,
          0.36 + (0.57 + 0.05 * f) * value + 0.05 * flare,
          0.5 + 0.72 * value,
          (k * spread * radius * r) / 122,
          (t * (0.25 + radius * 0.82) * r) / 105,
        ];
      },
      phi + g.rotation.z + 0.29 - PI / 2,
      -1,
    );
  }
}
function leaf(x, y, z, length, phi, brightness) {
  const width = length * (0.15 + 0.15 * rand()),
    sway = rand() - 0.5,
    twist = rand() - 0.5,
    tilt = rand() * 0.44 - 0.15;
  const group = new T.Group();
  group.renderOrder = 1;
  group.position.set(x, y, z);
  group.rotation.z = phi;
  scene.add(group);
  const tone = 0.49 * rand();
  surface(
    group,
    16,
    40,
    (u, t) => {
      const k = 2 * u - 1,
        shape = pow(sin(PI * pow(t, 0.86)), 0.81);
      const side = width * k * shape * (1 + 0.028 * sin(35 * PI * t));
      const vein = pow(
        0.5 + 0.5 * cos((t - 0.24 * abs(k) + 0.08 * k * k) * tau * 8),
        9,
      );
      const fold =
        shape *
        width *
        (0.31 * abs(k) - k * k * 0.31 + 0.032 * vein + 0.04 * sin(30 * t + k));
      const mid = pow(1 - abs(k), 17);
      const h = length * (tilt * t + 0.092 * sin(PI * t)) + fold + side * twist;
      const green = brightness * (0.71 + 0.28 * t + 0.08 * vein + 0.33 * mid);
      return [
        side + length * sway * 0.32 * sin(t * PI),
        t * length,
        h,
        green * (0.07 + tone * 0.34 + 0.12 * mid),
        green * (0.49 + tone * 0.2),
        green * (0.32 - tone * 0.35),
        (k * width) / 112,
        (t * length) / 119,
      ];
    },
    phi,
  );
}
function arrange() {
  seed = 1492;
  flowers = [];
  scene.traverse((o) => o.geometry?.dispose());
  scene.clear();
  const portrait = W / H < 0.89;
  S = portrait ? W : Math.min(W * 0.73, H);
  uniforms.extent.value = S;
  const U = W / S,
    Hs = H / S;
  // Multiple canopies with progressively larger and brighter leaves.
  for (let layer = 0; layer < 3; layer++) {
    const step = 0.193 + layer * 0.046;
    for (let x = -U / 2 - 0.19; x < U / 2 + 0.3; x += step)
      for (let y = -Hs / 2 - 0.28; y < Hs / 2 + 0.3; y += step) {
        const a = rand() * tau,
          l = (0.22 + 0.24 * rand()) * S;
        leaf(
          (x + rand() * 0.21) * S,
          (y + rand() * 0.21) * S,
          (-0.64 + 0.193 * layer + rand() * 0.09) * S,
          l,
          a,
          0.48 + 0.14 * layer + rand() * 0.28,
        );
      }
  }
  const open = portrait
    ? [
        [0.4, 0.264, 0.418, 0, -0.23, -0.18, 0.45],
        [0.65, 0.57, 0.38, 1, 0.48, 0.27, -0.2],
        [0.04, 0.73, 0.247, 1, 0.38, 0.5, 0.5],
        [0.36, 0.93, 0.38, 0, -0.35, 0.43, 1.8],
        [0.99, 0.08, 0.235, 1, 0.2, -0.36, 0],
      ]
    : [
        [0.31, 0.45, 0.335, 0, -0.16, 0.17, 0.56],
        [0.708, 0.49, 0.302, 1, 0.45, -0.18, 0.21],
        [0.96, 0.182, 0.188, 0, -0.23, -0.46, 2.3],
        [0.032, 0.1, 0.182, 1, 0.43, 0.55, 0.4],
        [0.081, 0.93, 0.22, 1, 0.5, 0.19, -0.32],
        [0.485, 0.975, 0.19, 1, -0.5, 0.35, 2],
        [0.958, 0.935, 0.259, 0, 0.34, 0.22, 1.22],
      ];
  const locked = portrait
    ? [
        [0.175, 0.085, 0.25, 1, 0.31, 0.46, -0.28],
        [0.89, 0.13, 0.245, 0, 0.38, -0.29, 2],
        [0.18, 0.846, 0.35, 0, -0.24, 0.4, 0.55],
        [0.83, 0.836, 0.328, 1, 0.4, -0.21, 0.37],
      ]
    : [
        [0.098, 0.353, 0.246, 0, -0.26, 0.26, 0.44],
        [0.899, 0.35, 0.242, 1, 0.21, -0.32, 0.33],
        [0.2, 0.894, 0.246, 1, 0.53, 0.3, 0.33],
        [0.767, 0.941, 0.257, 0, -0.3, -0.18, 1.76],
        [0.973, 0.758, 0.139, 1, 0.4, -0.3, 0.3],
        [0.684, 0.009, 0.111, 1, 0.3, 0.37, 0],
      ];
  for (const [u, v, s, kind, rx, ry, rz] of notes ? open : locked) {
    const x = (u - 0.5) * W,
      y = (0.5 - v) * H,
      r = s * S;
    for (let i = 0; i < 11; i++) {
      const a = (tau * i) / 11 + rand() * 0.3;
      leaf(
        x - r * 0.49 * sin(a),
        y + r * 0.49 * cos(a),
        -S * (0.11 + rand() * 0.06),
        r * (0.81 + rand() * 0.87),
        a,
        0.7 + rand() * 0.5,
      );
    }
    const g = new T.Group();
    g.position.set(x, y, 0);
    g.rotation.set(rx, ry, rz);
    scene.add(g);
    (kind ? rose : hibiscus)(g, r);
    flowers.push(g);
  }
  light.left = light.bottom = -Math.max(W, H) * 0.73;
  light.right = light.top = -light.left;
  light.position.set(-0.63, 0.78, 1).multiplyScalar(2100);
  light.lookAt(0, 0, 0);
  light.updateProjectionMatrix();
  light.updateMatrixWorld();
  uniforms.sun.value.multiplyMatrices(
    light.projectionMatrix,
    light.matrixWorldInverse,
  );
  scene.overrideMaterial = depthMaterial;
  renderer.setRenderTarget(shadow);
  renderer.render(scene, light);
  renderer.setRenderTarget(null);
  scene.overrideMaterial = null;
}
let orbitX = 0,
  orbitY = 0;
function draw() {
  camera.left = -W / 2;
  camera.right = W / 2;
  camera.top = H / 2;
  camera.bottom = -H / 2;
  camera.zoom = view.z;
  uniforms.zoom.value = view.z;
  camera.rotation.set(orbitX, orbitY, 0);
  camera.position
    .set(view.x - W / 2, H / 2 - view.y, 2600)
    .applyQuaternion(camera.quaternion);
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
}
function resize() {
  cancelAnimationFrame(animation);
  W = innerWidth;
  H = innerHeight;
  renderer.setPixelRatio(Math.min(2, devicePixelRatio, 2300 / Math.max(W, H)));
  renderer.setSize(W, H, false);
  orbitX = orbitY = 0;
  view = { x: W / 2, y: H / 2, z: 1 };
  arrange();
  draw();
  if (notes) updateMotes();
}
let resizeTimer;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(resize, 125);
});
canvas.addEventListener("webglcontextrestored", resize);
typeset();
resize();
let selected = 0;
function updateMotes() {
  motes.style.opacity = Math.max(0, 1 - (view.z - 1) * 0.8);
}
function render(v) {
  const limit = (p, size) =>
    Math.max(size / 2 / v.z ** 3, Math.min(size - size / 2 / v.z ** 3, p));
  view = { x: limit(v.x, W), y: limit(v.y, H), z: v.z };
  if (v.z === 1) view = { x: W / 2, y: H / 2, z: 1 };
  draw();
  updateMotes();
}
function travel(to, restore = false) {
  const startX = orbitX,
    startY = orbitY;
  cancelAnimationFrame(animation);
  const from = view,
    t0 = performance.now();
  function frame(now) {
    const t = reduced.matches ? 1 : Math.min(1, Math.max(0, now - t0) / 880),
      p = t * t * (3 - 2 * t);
    const z = t === 1 ? to.z : from.z * (to.z / from.z) ** p;
    const q =
      to.z === from.z ? p : (1 / z - 1 / from.z) / (1 / to.z - 1 / from.z);
    if (restore) {
      orbitX = startX * (1 - p);
      orbitY = startY * (1 - p);
    }
    render({
      x: from.x + (to.x - from.x) * q,
      y: from.y + (to.y - from.y) * q,
      z,
    });
    if (t < 1) animation = requestAnimationFrame(frame);
  }
  animation = requestAnimationFrame(frame);
}

function focus(x, y) {
  travel({ x, y, z: Math.min(80, view.z < 4 ? 21 : view.z * 1.65) });
}
function step(d) {
  selected = (selected + d + flowers.length) % flowers.length;
  const p = flowers[selected].position
    .clone()
    .applyQuaternion(camera.quaternion.clone().invert());
  travel({ x: W / 2 + p.x, y: H / 2 - p.y, z: 3.5 });
}
window.onkeydown = (e) => {
  if (!notes || e.metaKey || e.ctrlKey || e.altKey) return;
  switch (e.key) {
    case "ArrowLeft":
      step(-1);
      break;
    case "ArrowRight":
      step(1);
      break;
    case "Escape":
      travel({ x: W / 2, y: H / 2, z: 1 }, true);
      break;
    case "+":
      travel({ ...view, z: Math.min(80, view.z * 1.75) });
      break;
    case "-":
      travel({ ...view, z: Math.max(1, view.z / 2) });
      break;
  }
};
function zoom(x, y, factor, dx = 0, dy = 0) {
  const z = Math.min(80, Math.max(1, view.z * factor)),
    k = 1 / view.z - 1 / z;
  render({
    x: view.x + (x - W / 2) * k - dx / view.z,
    y: view.y + (y - H / 2) * k - dy / view.z,
    z,
  });
}
canvas.onwheel = (e) => {
  e.preventDefault();
  cancelAnimationFrame(animation);
  zoom(
    e.clientX,
    e.clientY,
    Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0025)),
  );
};
const pointers = new Map();
let tap;
function gesture() {
  const [a, b = a] = pointers.values();
  return [
    (a.clientX + b.clientX) / 2,
    (a.clientY + b.clientY) / 2,
    Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
  ];
}
canvas.onpointerdown = (e) => {
  cancelAnimationFrame(animation);
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, e);
  tap = pointers.size === 1 ? e : null;
};
canvas.onpointermove = (e) => {
  if (!pointers.has(e.pointerId)) return;
  const [u, v, d] = gesture();
  pointers.set(e.pointerId, e);
  const [x, y, r] = gesture();
  if (tap && Math.hypot(x - tap.clientX, y - tap.clientY) < 5) return;
  tap = null;
  if (!d && view.z === 1) {
    orbitX = Math.max(-0.39, Math.min(0.39, orbitX + (y - v) * 0.003));
    orbitY = Math.max(-0.45, Math.min(0.45, orbitY - (x - u) * 0.003));
    draw();
  } else zoom(x, y, d ? r / d : 1, x - u, y - v);
};
canvas.onpointercancel = (e) => {
  pointers.delete(e.pointerId);
  tap = null;
};
canvas.onpointerup = (e) => {
  pointers.delete(e.pointerId);
  if (tap)
    focus(
      view.x + (e.clientX - W / 2) / view.z,
      view.y + (e.clientY - H / 2) / view.z,
    );
  tap = null;
};
const input = $("input");
$("form").onsubmit = async (e) => {
  e.preventDefault();
  const alert = $("[role=alert]");
  $("#enter").disabled = true;
  alert.textContent = "";
  try {
    const res = await fetch("petals.bin", { cache: "no-store" });
    if (!res.ok) throw Error();
    const data = new Uint8Array(await res.arrayBuffer());
    const passwordKey = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(input.value),
      "PBKDF2",
      false,
      ["deriveKey"],
    );
    const key = await crypto.subtle.deriveKey(
      {
        name: "PBKDF2",
        hash: "SHA-256",
        salt: data.slice(0, 16),
        iterations: 600000,
      },
      passwordKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["decrypt"],
    );
    const raw = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: data.slice(16, 28) },
      key,
      data.slice(28),
    );
    notes = JSON.parse(new TextDecoder().decode(raw));
  } catch (error) {
    alert.textContent =
      error.name === "OperationError"
        ? "That password didn’t match. Try again."
        : "Couldn’t open the garden. Please reload.";
    input.select();
    return;
  } finally {
    $("#enter").disabled = false;
  }
  input.value = "";
  $("main").hidden = true;
  canvas.style.cursor = "grab";
  typeset();
  resize();
  if (!reduced.matches) {
    orbitX = -0.13;
    orbitY = 0.21;
    travel(view, true);
    canvas.animate(
      [
        { opacity: 0.25, transform: "scale(1.08)" },
        { opacity: 1, transform: "scale(1)" },
      ],
      { duration: 850, easing: "ease-out" },
    );
  }
};
