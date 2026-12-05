// The homepage flock in 3D (three.js): the same flight as flock.js (route, timing, turns,
// GPS tracks), drawn on a WebGL overlay as lit Calidris sandpipers that beat, sweep and
// fold their wings. Banking turns them to the viewer: the pale bellies flash or the dark
// backs show, as the light falls. Where the globe is on screen, an invisible sphere hides
// the birds that fly behind it.
//
// Same API as flock.js (startFlockIntro, pinFlockTrace, FLOCK_CONFIG).

import {
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  DynamicDrawUsage,
  EqualDepth,
  Float32BufferAttribute,
  HemisphereLight,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  LessEqualDepth,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  OrthographicCamera,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  WebGLRenderer
} from "./vendor/globe.gl.js?v=ece50bd2f5";
import {
  FLOCK_CONFIG,
  createCanvasRenderer,
  forEachTracePoint,
  pinFlockTrace,
  startFlockIntro as startFlock
} from "./flock.js?v=2026-12-05f";

export { FLOCK_CONFIG, pinFlockTrace };

const FLOCK3D_CONFIG = Object.freeze({
  // How the birds face the viewer in level flight: 0 shows the bellies square on, PI/2
  // the birds' sides, PI their backs. A turn rolls them up to turnRoll (radians) either
  // way: towards the bellies (the flock flashes pale) or the backs (it darkens).
  viewRoll: 0.95,
  turnRoll: 0.95,
  // Multiplies flock.js's per-bird opacity and flock alpha.
  birdAlpha: 2.2,
  // Birds sit a little in front of or behind the route by depth band (px), so the
  // nearer, larger birds pass in front.
  depthSpread: 24,
  // Upper wing: dark primaries and the white bar along the flight feathers.
  primaryColor: "#3b3c3a",
  wingBarColor: "#efefe8",
  underwingColor: "#e2e5de",
  // Lighter than a real (black) bill, which would vanish against the dark page.
  billColor: "#55554f",
  // A soft key light from the upper left, in front of the page, over a sky/ground fill.
  lightDirection: [-0.45, 0.75, 0.85],
  lightIntensity: 2.4,
  skyColor: "#ffffff",
  groundColor: "#5d625c",
  fillIntensity: 1.7
});

/**
 * Starts the flock (as flock.js's startFlockIntro) with the three.js renderer, or the
 * canvas one where WebGL is unavailable.
 */
export function startFlockIntro(options = {}) {
  return startFlock({
    ...options,
    config: { ...FLOCK3D_CONFIG, ...options.config },
    renderer: settings => {
      try {
        return createWebGLRenderer(settings);
      } catch {
        return createCanvasRenderer(settings);
      }
    }
  });
}

// ---------------------------------------------------------------------------------------
// The sandpiper. Bird space: x forward (bill at +x), y up (the back), z to the right
// wing; one unit is about a fifth of the bird's length, as in flock.js's drawing.

const PART_BODY = 0;
const PART_WING = 1;
const PART_TAIL = 2;
const PART_BILL = 3;

// Wing root: height on the body and distance out from the centre line. The wrist (where
// the hand bends) is at WRIST_X, WRIST_U.
const SHOULDER_Y = 0.1;
const ROOT_U = 0.12;
const WRIST_X = 0.15;
const WRIST_U = 1.16;
// The white wing bar, as shares of the chord from the leading edge.
const WING_BAR = [0.45, 0.72];

function cubic(p0, p1, p2, p3, t) {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
}

// The wing's outline (flock.js's silhouette, spread): x of the leading and trailing
// edges as functions of the distance out along the wing.
function wingEdges() {
  const sample = (points, curve) => {
    for (let step = 0; step <= 48; step += 1) {
      const t = step / 48;
      points.push(curve(t));
    }
  };
  const leading = [];
  sample(leading, t => [cubic(0.22, 0.5, 0.4, 0.22, t), cubic(0.12, 0.44, 0.9, 1.16, t)]);
  sample(leading, t => [cubic(0.22, 0, -0.38, -0.7, t), cubic(1.16, 1.72, 2.37, 2.65, t)]);
  const trailing = [];
  sample(trailing, t => [cubic(-0.7, -0.64, -0.78, -0.7, t), cubic(2.65, 1.87, 1.1, 0.52, t)]);
  sample(trailing, t => {
    const u = 1 - t;
    return [u * u * -0.7 + 2 * u * t * -0.58 + t * t * -0.35, u * u * 0.52 + 2 * u * t * 0.2 + t * t * 0.1];
  });
  const byReach = points => points.sort((a, b) => a[1] - b[1]);
  const xAt = (points, reach) => {
    if (reach <= points[0][1]) return points[0][0];
    for (let index = 1; index < points.length; index += 1) {
      const [x1, y1] = points[index];
      if (reach <= y1) {
        const [x0, y0] = points[index - 1];
        return x0 + ((x1 - x0) * (reach - y0)) / Math.max(1e-9, y1 - y0);
      }
    }
    return points[points.length - 1][0];
  };
  byReach(leading);
  byReach(trailing);
  return { leadingAt: reach => xAt(leading, reach), trailingAt: reach => xAt(trailing, reach) };
}

// Collects parts (each indexed, normals computed) into one geometry with the bird's
// attributes: aWing (side -1/1 or 0, share of the span from root to tip, share of the
// chord from leading to trailing edge) and aPart (part, share of the back's colour).
function partsBuilder() {
  const positions = [];
  const normals = [];
  const wing = [];
  const part = [];
  const indices = [];
  return {
    add(vertices, triangles, { kind, side = 0 }) {
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new Float32BufferAttribute(vertices.flatMap(v => v.p), 3));
      geometry.setIndex(triangles);
      geometry.computeVertexNormals();
      const offset = positions.length / 3;
      const normal = geometry.getAttribute("normal");
      vertices.forEach((vertex, index) => {
        positions.push(...vertex.p);
        if (kind === PART_WING || kind === PART_TAIL) normals.push(0, 1, 0);
        else normals.push(normal.getX(index), normal.getY(index), normal.getZ(index));
        wing.push(side, vertex.span ?? 0, vertex.chord ?? 0);
        part.push(kind, vertex.back ?? 0);
      });
      indices.push(...triangles.map(index => index + offset));
      geometry.dispose();
    },
    build() {
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
      geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
      geometry.setAttribute("aWing", new Float32BufferAttribute(wing, 3));
      geometry.setAttribute("aPart", new Float32BufferAttribute(part, 2));
      geometry.setIndex(indices);
      geometry.computeBoundingSphere();
      return geometry;
    }
  };
}

// A tube around the x axis through rings [x, radius, centre height], squashed in height.
function tube(rings, segments, squash, shade) {
  const vertices = [];
  const triangles = [];
  rings.forEach(([x, radius, centre]) => {
    for (let index = 0; index < segments; index += 1) {
      const angle = (index / segments) * Math.PI * 2;
      const up = Math.sin(angle);
      vertices.push({
        p: [x, centre + radius * squash * up, radius * Math.cos(angle)],
        back: shade(up)
      });
    }
  });
  for (let ring = 0; ring < rings.length - 1; ring += 1) {
    for (let index = 0; index < segments; index += 1) {
      const a = ring * segments + index;
      const b = ring * segments + ((index + 1) % segments);
      const c = a + segments;
      const d = b + segments;
      triangles.push(a, c, b, b, c, d);
    }
  }
  return { vertices, triangles };
}

function createSandpiperGeometry() {
  const parts = partsBuilder();
  const backShare = up => Math.min(1, Math.max(0, (up + 0.3) / 0.6));

  // Stocky Calidris body (deep breast, full belly), the neck drawn in, round head.
  const body = tube([
    [-1.05, 0.0, 0.03],
    [-0.97, 0.11, 0.03],
    [-0.84, 0.21, 0.02],
    [-0.62, 0.32, 0.0],
    [-0.34, 0.4, -0.01],
    [-0.04, 0.43, -0.02],
    [0.22, 0.4, -0.01],
    [0.42, 0.33, 0.02],
    [0.56, 0.26, 0.06],
    [0.68, 0.225, 0.09],
    [0.83, 0.215, 0.1],
    [0.96, 0.17, 0.09],
    [1.05, 0.09, 0.07],
    [1.09, 0.0, 0.06]
  ], 16, 0.92, backShare);
  parts.add(body.vertices, body.triangles, { kind: PART_BODY });

  // Fine bill, a little longer than the head, drooping at the tip.
  const billRings = [];
  for (let step = 0; step <= 5; step += 1) {
    const t = step / 5;
    billRings.push([1.02 + 0.72 * t, 0.04 + (0.006 - 0.04) * t, 0.05 - 0.085 * t * t]);
  }
  const bill = tube(billRings, 6, 0.9, () => 0);
  parts.add(bill.vertices, bill.triangles, { kind: PART_BILL });

  // Short, gently rounded tail.
  parts.add([
    { p: [-0.85, 0.04, -0.19] },
    { p: [-0.85, 0.04, 0.19] },
    { p: [-1.25, 0.04, -0.26] },
    { p: [-1.38, 0.04, 0] },
    { p: [-1.25, 0.04, 0.26] }
  ], [0, 2, 3, 0, 3, 1, 1, 3, 4], { kind: PART_TAIL });

  // Long, narrow, pointed wings: a mesh from root to tip between the two edges, with
  // rows along the wing bar's edges (WING_BAR) so they stay straight.
  const { leadingAt, trailingAt } = wingEdges();
  const stations = [0, 0.08, 0.17, 0.27, 0.37, 0.45, 0.55, 0.65, 0.75, 0.84, 0.92, 1];
  const rows = [0, WING_BAR[0], WING_BAR[1], 1];
  for (const side of [-1, 1]) {
    const vertices = [];
    const triangles = [];
    stations.forEach(span => {
      const reach = ROOT_U + (2.65 - ROOT_U) * span;
      const leading = leadingAt(reach);
      const trailing = trailingAt(reach);
      for (const chord of rows) {
        vertices.push({ p: [leading + (trailing - leading) * chord, SHOULDER_Y, side * reach], span, chord });
      }
    });
    for (let station = 0; station < stations.length - 1; station += 1) {
      for (let row = 0; row < rows.length - 1; row += 1) {
        const front = station * rows.length + row;
        const back = front + 1;
        const nextFront = front + rows.length;
        const nextBack = nextFront + 1;
        // Counter-clockwise seen from above on both wings, so the upper side is the front.
        if (side > 0) triangles.push(front, back, nextFront, nextFront, back, nextBack);
        else triangles.push(front, nextFront, back, nextFront, nextBack, back);
      }
    }
    parts.add(vertices, triangles, { kind: PART_WING, side });
  }

  return parts.build();
}

// Bird shader, on top of three's Lambert material: per-bird pose and colours, the
// wingbeat applied to the wings, and the plumage pattern.
const BIRD_VERTEX_HEAD = /* glsl */ `
attribute vec3 aWing;
attribute vec2 aPart;
attribute vec2 iPose;
attribute vec3 iBack;
attribute vec3 iBelly;
attribute float iAlpha;
varying vec4 vPart;
varying vec3 vBack;
varying vec3 vBelly;
varying float vAlpha;

vec2 rotate2(vec2 v, float angle) {
  float c = cos(angle);
  float s = sin(angle);
  return vec2(c * v.x - s * v.y, s * v.x + c * v.y);
}

// The wingbeat: the hand sweeps back and droops as it folds on the upstroke, then the
// whole wing turns about the shoulder (flap: + raised, - lowered).
void beatWing(inout vec3 wingPosition, inout vec3 wingNormal) {
  float side = aWing.x;
  if (side == 0.0) return;
  // Wing frame: x forward, y up from the shoulder, z out along the wing.
  vec3 p = vec3(wingPosition.x, wingPosition.y - ${SHOULDER_Y.toFixed(3)}, side * wingPosition.z);
  vec3 n = vec3(wingNormal.x, wingNormal.y, side * wingNormal.z);
  float flap = iPose.x;
  float fold = iPose.y;
  float hand = smoothstep(0.30, 0.50, aWing.y);

  vec2 wrist = vec2(${WRIST_X.toFixed(3)}, ${WRIST_U.toFixed(3)});
  float sweep = 0.6 * fold * hand;
  p.xz = wrist + rotate2(p.xz - wrist, sweep);
  n.xz = rotate2(n.xz, sweep);
  float droop = -(0.55 * fold + 0.12 * flap) * hand;
  vec2 hinge = vec2(${WRIST_U.toFixed(3)}, 0.0);
  p.zy = hinge + rotate2(p.zy - hinge, droop);
  n.zy = rotate2(n.zy, droop);

  vec2 shoulder = vec2(${ROOT_U.toFixed(3)}, 0.0);
  p.zy = shoulder + rotate2(p.zy - shoulder, flap);
  n.zy = rotate2(n.zy, flap);

  wingPosition = vec3(p.x, p.y + ${SHOULDER_Y.toFixed(3)}, side * p.z);
  wingNormal = vec3(n.x, n.y, side * n.z);
}
`;

const BIRD_FRAGMENT_HEAD = /* glsl */ `
uniform vec3 uPrimary;
uniform vec3 uWingBar;
uniform vec3 uUnderwing;
uniform vec3 uBill;
varying vec4 vPart;
varying vec3 vBack;
varying vec3 vBelly;
varying float vAlpha;

vec3 plumage() {
  float part = vPart.x;
  if (part > 2.5) return uBill;
  if (part < 0.5) return mix(vBelly, vBack, vPart.y);
  // Wings and tail are thin: the upper side is the front face.
  if (!gl_FrontFacing) return part < 1.5 ? uUnderwing : vBelly;
  if (part > 1.5) return mix(vBack, uPrimary, 0.45);
  float span = vPart.z;
  float chord = vPart.w;
  vec3 colour = mix(vBack, uPrimary, smoothstep(0.5, 0.78, span) * 0.85);
  float bar = smoothstep(${(WING_BAR[0] - 0.02).toFixed(3)}, ${(WING_BAR[0] + 0.02).toFixed(3)}, chord)
    * (1.0 - smoothstep(${(WING_BAR[1] - 0.02).toFixed(3)}, ${(WING_BAR[1] + 0.02).toFixed(3)}, chord))
    * smoothstep(0.08, 0.2, span) * (1.0 - smoothstep(0.62, 0.78, span));
  return mix(colour, uWingBar, 0.85 * bar);
}
`;

function createBirdMaterial(settings) {
  // One pass for both sides (three would otherwise draw see-through two-sided things twice).
  const material = new MeshLambertMaterial({ side: DoubleSide, transparent: true, forceSinglePass: true });
  material.onBeforeCompile = shader => {
    // Color converts the sRGB hex to the working (linear) space.
    shader.uniforms.uPrimary = { value: new Color(settings.primaryColor) };
    shader.uniforms.uWingBar = { value: new Color(settings.wingBarColor) };
    shader.uniforms.uUnderwing = { value: new Color(settings.underwingColor) };
    shader.uniforms.uBill = { value: new Color(settings.billColor) };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${BIRD_VERTEX_HEAD}`)
      .replace(
        "#include <beginnormal_vertex>",
        `#include <beginnormal_vertex>
        vec3 birdPosition = position;
        beatWing(birdPosition, objectNormal);
        vPart = vec4(aPart, aWing.yz);
        vBack = iBack;
        vBelly = iBelly;
        vAlpha = iAlpha;`
      )
      .replace("#include <begin_vertex>", "vec3 transformed = birdPosition;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${BIRD_FRAGMENT_HEAD}`)
      .replace("vec4 diffuseColor = vec4( diffuse, opacity );", "vec4 diffuseColor = vec4( plumage(), vAlpha );");
  };
  return material;
}

// ---------------------------------------------------------------------------------------
// The tracks: every segment and node is one instanced quad, shaded as a round-capped
// line (a capsule) or a disc, so they draw in one call and add up where they overlap,
// as on the canvas.

const TRACE_VERTEX = /* glsl */ `
attribute vec4 iEnds;
attribute vec3 iStyle;
uniform float uPixel;
uniform float uDepth;
varying vec2 vPoint;
varying vec4 vEnds;
varying vec3 vStyle;

void main() {
  vec2 a = iEnds.xy;
  vec2 b = iEnds.zw;
  float length_ = length(b - a);
  vec2 along = length_ > 1e-4 ? (b - a) / length_ : vec2(1.0, 0.0);
  vec2 across = vec2(-along.y, along.x);
  float reach = iStyle.x + uPixel;
  vec2 point = mix(a, b, position.x * 0.5 + 0.5) + along * position.x * reach + across * position.y * reach;
  vPoint = point;
  vEnds = iEnds;
  vStyle = iStyle;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(point.x, -point.y, uDepth, 1.0);
}
`;

const TRACE_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uPixel;
varying vec2 vPoint;
varying vec4 vEnds;
varying vec3 vStyle;

void main() {
  vec2 a = vEnds.xy;
  vec2 ba = vEnds.zw - a;
  vec2 pa = vPoint - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  float distance_ = length(pa - ba * h);
  float alpha = mix(vStyle.y, vStyle.z, h) * clamp((vStyle.x - distance_) / uPixel + 0.5, 0.0, 1.0);
  if (alpha <= 0.0) discard;
  gl_FragColor = vec4(uColor, alpha);
}
`;

function srgbTriplet(hex) {
  const value = parseInt(hex.replace("#", ""), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

function createTraceLayer(settings) {
  const material = new ShaderMaterial({
    vertexShader: TRACE_VERTEX,
    fragmentShader: TRACE_FRAGMENT,
    uniforms: {
      // The canvas blends in sRGB, so the colour goes out as given.
      uColor: { value: srgbTriplet(settings.traceColor) },
      uPixel: { value: 1 },
      // Just behind the globe's centre plane, so the globe's sphere hides the tracks.
      uDepth: { value: -1 }
    },
    // The quads are laid out in screen px (y down), mirrored into the world (y up).
    side: DoubleSide,
    transparent: true,
    depthWrite: false
  });
  let geometry = null;
  let ends = null;
  let style = null;
  let capacity = 0;
  const mesh = new Mesh(new InstancedBufferGeometry(), material);
  mesh.frustumCulled = false;

  const ensureCapacity = needed => {
    if (needed <= capacity) return;
    capacity = Math.max(1024, 2 ** Math.ceil(Math.log2(needed)));
    geometry?.dispose();
    geometry = new InstancedBufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    ends = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    style = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    ends.setUsage(DynamicDrawUsage);
    style.setUsage(DynamicDrawUsage);
    geometry.setAttribute("iEnds", ends);
    geometry.setAttribute("iStyle", style);
    mesh.geometry = geometry;
  };

  return {
    mesh,
    // Fills the instances from the tracks; returns how many there are.
    update(tracks, anchor, reveal, devicePixelRatio) {
      material.uniforms.uPixel.value = 1 / devicePixelRatio;
      let needed = 0;
      for (const { fixes } of tracks) needed += 2 * fixes.length + 2;
      ensureCapacity(needed);
      const lineAlpha = settings.traceLineAlpha * reveal;
      const nodeAlpha = settings.traceNodeAlpha * reveal;
      const nodeRadius = settings.traceNodeRadius;
      const endArray = ends.array;
      const styleArray = style.array;
      let count = 0;
      let previousX = 0;
      let previousY = 0;
      let previousWeight = 0;
      const push = (ax, ay, bx, by, radius, alphaA, alphaB) => {
        endArray[count * 4] = ax;
        endArray[count * 4 + 1] = ay;
        endArray[count * 4 + 2] = bx;
        endArray[count * 4 + 3] = by;
        styleArray[count * 3] = radius;
        styleArray[count * 3 + 1] = alphaA;
        styleArray[count * 3 + 2] = alphaB;
        count += 1;
      };
      forEachTracePoint(tracks, anchor, settings, 0, 0, (_track, index, x, y, weight, isFix) => {
        if (index > 0 && ((previousWeight + weight) / 2) * lineAlpha >= 0.002) {
          push(previousX, previousY, x, y, 0.5, previousWeight * lineAlpha, weight * lineAlpha);
        }
        if (isFix && weight * nodeAlpha >= 0.002) {
          push(x, y, x, y, nodeRadius, weight * nodeAlpha, weight * nodeAlpha);
        }
        previousX = x;
        previousY = y;
        previousWeight = weight;
      });
      if (count) {
        ends.clearUpdateRanges();
        style.clearUpdateRanges();
        ends.addUpdateRange(0, count * 4);
        style.addUpdateRange(0, count * 3);
        ends.needsUpdate = true;
        style.needsUpdate = true;
      }
      if (geometry) geometry.instanceCount = count;
      return count;
    },
    dispose() {
      geometry?.dispose();
      mesh.geometry.dispose();
      material.dispose();
    }
  };
}

// ---------------------------------------------------------------------------------------

/**
 * The three.js renderer (see createCanvasRenderer in flock.js for the interface).
 * Throws if WebGL is unavailable.
 */
function createWebGLRenderer(settings) {
  const renderer = new WebGLRenderer({ alpha: true, antialias: true, premultipliedAlpha: true });
  renderer.setClearColor(0x000000, 0);
  renderer.autoClear = false;
  const canvas = renderer.domElement;

  // Viewport px, y up (world y = -screen y), the viewer looking down -z.
  const camera = new OrthographicCamera(0, 1, 0, -1, 1, 10000);
  camera.position.set(0, 0, 5000);

  const occluder = new Mesh(new SphereGeometry(1, 64, 32), new MeshBasicMaterial({ colorWrite: false }));
  const occluderScene = new Scene().add(occluder);

  const trace = createTraceLayer(settings);
  const traceScene = new Scene().add(trace.mesh);

  const maxBirds = Math.max(settings.birdCount, settings.smallViewportBirdCount) + 1;
  const geometry = createSandpiperGeometry();
  const pose = new InstancedBufferAttribute(new Float32Array(maxBirds * 2), 2);
  const back = new InstancedBufferAttribute(new Float32Array(maxBirds * 3), 3);
  const belly = new InstancedBufferAttribute(new Float32Array(maxBirds * 3), 3);
  const alpha = new InstancedBufferAttribute(new Float32Array(maxBirds), 1);
  for (const attribute of [pose, back, belly, alpha]) attribute.setUsage(DynamicDrawUsage);
  geometry.setAttribute("iPose", pose);
  geometry.setAttribute("iBack", back);
  geometry.setAttribute("iBelly", belly);
  geometry.setAttribute("iAlpha", alpha);
  const material = createBirdMaterial(settings);
  const flock = new InstancedMesh(geometry, material, maxBirds);
  flock.instanceMatrix.setUsage(DynamicDrawUsage);
  flock.frustumCulled = false;
  const light = new DirectionalLight(0xffffff, settings.lightIntensity);
  light.position.set(...settings.lightDirection);
  const birdScene = new Scene().add(
    flock,
    light,
    new HemisphereLight(settings.skyColor, settings.groundColor, settings.fillIntensity)
  );

  let devicePixelRatio = 1;
  const matrix = new Matrix4();
  const forward = new Vector3();
  const towardsViewer = new Vector3();
  const across = new Vector3();
  const up = new Vector3();
  const right = new Vector3();
  const size = new Vector3();
  const linear = new Color();
  const toLinear = rgb => {
    linear.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, SRGBColorSpace);
    return [linear.r, linear.g, linear.b];
  };

  return {
    canvas,
    resize(width, height, ratio) {
      devicePixelRatio = ratio;
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      camera.right = width;
      camera.bottom = -height;
      camera.updateProjectionMatrix();
    },
    draw({ birds, trace: { tracks, anchor }, globe, flockAlpha, traceAlpha }) {
      renderer.clear(true, true, false);

      // The globe's sphere, depth only: it hides what passes behind it.
      if (globe) {
        occluder.position.set(globe.x, -globe.y, 0);
        occluder.scale.setScalar(globe.r);
        renderer.render(occluderScene, camera);
      }

      if (traceAlpha > 0.002 && trace.update(tracks, anchor, traceAlpha, devicePixelRatio)) {
        renderer.render(traceScene, camera);
      }

      let count = 0;
      for (const bird of birds) {
        if (!bird.visible) continue;
        bird.backLinear ??= toLinear(bird.backRgb);
        bird.bellyLinear ??= toLinear(bird.bellyRgb);

        // Heading and climb on screen, in world axes (y up).
        const level = Math.cos(bird.pitch);
        forward.set(Math.cos(bird.angle) * level, -Math.sin(bird.angle) * level, Math.sin(bird.pitch));
        // Roll about the heading from bellies-to-the-viewer (towardsViewer) by the view
        // roll plus the turn; the back points away from the belly.
        towardsViewer.set(0, 0, 1).addScaledVector(forward, -forward.z);
        if (towardsViewer.lengthSq() < 1e-6) towardsViewer.set(0, 1, 0);
        towardsViewer.normalize();
        across.crossVectors(forward, towardsViewer);
        const roll = settings.viewRoll + settings.turnRoll * bird.turn + bird.wobble;
        up.copy(towardsViewer).multiplyScalar(-Math.cos(roll)).addScaledVector(across, -Math.sin(roll));
        right.crossVectors(forward, up);
        matrix.makeBasis(forward, up, right).scale(size.setScalar(bird.scale));
        matrix.setPosition(bird.x, -bird.y, bird.z + (bird.depth - 0.55) * settings.depthSpread);
        flock.setMatrixAt(count, matrix);

        pose.array[count * 2] = bird.flap;
        pose.array[count * 2 + 1] = bird.fold;
        back.array.set(bird.backLinear, count * 3);
        belly.array.set(bird.bellyLinear, count * 3);
        alpha.array[count] = Math.min(1, bird.opacity * flockAlpha * settings.birdAlpha);
        count += 1;
      }
      flock.count = count;
      if (!count) return;
      for (const attribute of [flock.instanceMatrix, pose, back, belly, alpha]) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, count * attribute.itemSize);
        attribute.needsUpdate = true;
      }

      // Each bird is see-through as a whole (as on the canvas): first its depth, then its
      // colour only where it is the nearest surface, so it never shows its own far side.
      material.colorWrite = false;
      material.depthWrite = true;
      material.depthFunc = LessEqualDepth;
      renderer.render(birdScene, camera);
      material.colorWrite = true;
      material.depthWrite = false;
      material.depthFunc = EqualDepth;
      renderer.render(birdScene, camera);
    },
    dispose() {
      trace.dispose();
      geometry.dispose();
      material.dispose();
      occluder.geometry.dispose();
      occluder.material.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    }
  };
}
