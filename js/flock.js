const TAU = Math.PI * 2;

export const FLOCK_CONFIG = Object.freeze({
  birdCount: 150,
  smallViewportBirdCount: 36,
  smallViewportMax: 760,
  duration: 8000,
  entryStagger: 0.06,
  travelDurationRatioRange: [0.75, 1],
  progressVariation: 0.075,
  clusterProgressVariation: 0.045,
  clusterLateralVariation: 0.45,
  lateralVariation: 0.9,
  // Birds shift across the flock during the flight (0 = keep their place, 1 = move to
  // a fresh random place by the time they reach the globe), so their tracks cross.
  lateralShuffle: 2,
  lateralAmplitudeRange: [5, 18],
  lateralFrequencyRange: [0.65, 1.15],
  formationSpread: 0.045,
  alpha: 0.35,
  // The flock starts faint and eases up to full alpha over fadeInDuration (ms).
  fadeInStartRatio: 0.04,
  fadeInDuration: 3200,
  layoutRefreshInterval: 200,
  // The globe starts rotating once this share of the flock has disappeared behind it
  // (or, without a visible globe, at rotationTriggerProgress of the duration).
  rotationTriggerHidden: 0.25,
  rotationTriggerProgress: 0.9,
  // Flight around the globe: the route arcs over the page, swoops down in front of the
  // globe and joins a tilted orbit, sweeping across its face in the direction the Earth
  // turns (west to east), then wraps around the right limb and carries on behind it.
  // Angles are measured around the globe's vertical axis: 0 = facing the viewer,
  // +PI/2 = right limb. orbitRadius is in globe radii; orbitTilt lifts the far side.
  orbitRadius: 1.12,
  orbitTilt: 0.35,
  orbitEntryAngle: -1,
  orbitExitAngle: Math.PI / 2 + 1.1,
  // Birds grow on the near side of the orbit and shrink on the far side.
  orbitDepthScale: 0.35,
  // Share of the lateral spread the flock closes up by the end of the orbit.
  globeConverge: 0.6,
  // Banking follows the route's curvature. Full bank at turnRateForFullBank rad per unit
  // of route.
  turnBank: 0.9,
  turnRateForFullBank: 9,
  // On top of the route's turns the flock rolls side to side as one (share of full
  // bank), which keeps it blinking between pale and dark on the straighter stretches.
  rollAmplitude: 0.65,
  rollPeriod: 2300,
  // Turns sweep through the flock as one wave, faster than the birds fly: the leading
  // birds bank first and the rest follow within turnWaveDelay ms.
  turnWaveDelay: 280,
  // Two-tone birds, as in wheeling Calidris flocks: banking one way shows the pale
  // bellies (the flock flashes), the other way the dark backs (it almost vanishes into
  // the page). Level flight sits in between. Alphas multiply the bird's base opacity.
  bellyPalette: ["#f3f1e6", "#edf0e4", "#e2e9dc", "#f6f4ea"],
  backPalette: ["#5b6066", "#60645f", "#565e64", "#63675f"],
  bellyAlpha: 2.6,
  backAlpha: 1.1,
  // How far the tone swings from level flight towards the full back/belly colours (0-1).
  toneContrast: 0.5,
  // GPS-style tracks: tagged birds each log a fix every traceInterval ms
  // (each on its own schedule, with a little positional noise, traceJitter px). A bird's
  // fixes are joined by a thin line with a node at each. When the flight ends the tracks
  // stay on the page (see pinFlockTrace), anchored to the globe. They never cover it.
  // Share of the flock that carries a tag (chosen at random).
  traceShare: 1,
  traceInterval: 200,
  traceJitter: 2.5,
  // A bird stops logging for good once it comes within this gap of the globe's edge
  // (in globe radii), so the tracks end short of the globe.
  traceStopGap: 0.3,
  traceColor: "#dbe5d8",
  // Per track (the many overlapping tracks add up to a soft band); each track fades in
  // over its first traceFadeShare and out over its last.
  traceFadeShare: 0.35,
  // The tracks appear only after the birds: they fade in like the flock, traceRevealDelay
  // ms later.
  traceRevealDelay: 1400,
  traceLineAlpha: 0.12,
  traceNodeAlpha: 0.22,
  traceNodeRadius: 2,
  // The tracks are drawn as a few hundred batched paths, not one stroke per segment and
  // one fill per node (thousands a frame, which made the page stutter). Segments and
  // nodes are batched by alpha, in traceAlphaLevels steps (finer than the canvas can
  // show), and by track: tracks in different groups still add up where they overlap
  // (the soft band); within one batch an overlap is drawn once.
  traceAlphaLevels: 24,
  traceBatchGroups: 8,
  // The nomad: one bird of the flock that does not stop behind the globe. It flies on
  // round the far side, comes back into view at the left limb (emergeAngle) on an orbit
  // tilted the other way (orbitTilt; the tilt changes while it is out of sight), so it
  // crosses the globe's face above where the flock did. At leaveAngle it breaks away and
  // wanders off the page, logging a track of its own. It keeps the flock's speed;
  // progressOffset places it in the flock.
  // Each flight picks its own route within the *Range settings: the tilt, where it leaves
  // the orbit, the bearing it heads off on (degrees from the globe's centre, clockwise
  // from east, so -90 is straight up) and how it wanders: wanderWaves sine waves across
  // its course, each wanderAmplitudeRange globe radii and wanderCyclesRange cycles over
  // the way off the page.
  nomad: Object.freeze({
    enabled: true,
    progressOffset: -0.03,
    depth: 0.85,
    // In the flock it is a bird like the others; behind the globe, alone, it grows to
    // sizeScale times the largest birds of the flock.
    sizeScale: 1.5,
    meanderAmplitude: 8,
    orbitTiltRange: [-0.45, -0.15],
    emergeAngle: Math.PI * 1.5,
    leaveAngleRange: [Math.PI * 2 + 0.25, Math.PI * 2 + 0.85],
    exitBearingRange: [-80, -10],
    wanderWaves: 2,
    wanderAmplitudeRange: [0.06, 0.2],
    wanderCyclesRange: [0.8, 2.2]
  }),
  sizeRange: [2.4, 4.6],
  wingbeatRange: [4, 7],
  rotationRampDuration: 100,
  maxDevicePixelRatio: 2
});

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const lerp = (from, to, amount) => from + (to - from) * amount;
const randomBetween = (min, max) => min + Math.random() * (max - min);
const hexToRgb = hex => {
  const value = parseInt(hex.replace("#", ""), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
};

const smoothstep = value => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};

function fadeInFactor(elapsed, settings) {
  if (settings.fadeInDuration <= 0) return 1;
  return lerp(settings.fadeInStartRatio, 1, smoothstep(elapsed / settings.fadeInDuration));
}

function makeBird(index, clusterCount, clusterOffsets, clusterLateral, settings) {
  const depthBand = Math.floor(Math.random() * 3);
  const depth = [0.2, 0.55, 0.88][depthBand] + randomBetween(-0.06, 0.06);
  const cluster = index % clusterCount;
  const lateralOffset = randomBetween(-settings.lateralVariation, settings.lateralVariation) + clusterLateral[cluster];
  const shuffledOffset =
    randomBetween(-settings.lateralVariation, settings.lateralVariation) +
    clusterLateral[Math.floor(Math.random() * clusterLateral.length)];

  return {
    delay: randomBetween(0, settings.duration * settings.entryStagger),
    travelDuration: randomBetween(
      settings.duration * settings.travelDurationRatioRange[0],
      settings.duration * settings.travelDurationRatioRange[1]
    ),
    progressOffset: randomBetween(-settings.progressVariation, settings.progressVariation) + clusterOffsets[cluster],
    lateralOffset,
    lateralOffsetEnd: lerp(lateralOffset, shuffledOffset, settings.lateralShuffle),
    lateralAmplitude: randomBetween(settings.lateralAmplitudeRange[0], settings.lateralAmplitudeRange[1]),
    lateralFrequency: randomBetween(settings.lateralFrequencyRange[0], settings.lateralFrequencyRange[1]),
    phase: randomBetween(0, TAU),
    wingPhase: randomBetween(0, TAU),
    wingFrequency: randomBetween(settings.wingbeatRange[0], settings.wingbeatRange[1]),
    bankPhase: randomBetween(0, TAU),
    size: lerp(settings.sizeRange[0], settings.sizeRange[1], 0.25 + depth * 0.75),
    depth,
    opacity: lerp(0.46, 0.9, depth),
    bellyRgb: hexToRgb(settings.bellyPalette[index % settings.bellyPalette.length]),
    backRgb: hexToRgb(settings.backPalette[index % settings.backPalette.length]),
    // The pose, set by updateFlock every frame (see there).
    progress: 0,
    visible: false,
    front: false,
    x: 0,
    y: 0,
    z: 0,
    scale: 0,
    angle: 0,
    pitch: 0,
    turn: 0,
    wingBank: 0,
    wobble: 0,
    tone: 0.5,
    flap: 0,
    fold: 0
  };
}

// The nomad starts as one of the flock, near the middle of it (see nomad in FLOCK_CONFIG).
function makeNomad(settings) {
  const { nomad, duration, travelDurationRatioRange: [shortest, longest] } = settings;
  return Object.assign(makeBird(0, 1, [0], [0], settings), {
    nomad: true,
    delay: duration * settings.entryStagger * 0.5,
    travelDuration: duration * (shortest + longest) / 2,
    progressOffset: nomad.progressOffset,
    lateralOffset: 0,
    lateralOffsetEnd: 0,
    lateralAmplitude: nomad.meanderAmplitude,
    depth: nomad.depth,
    size: lerp(settings.sizeRange[0], settings.sizeRange[1], 0.25 + nomad.depth * 0.75),
    aloneSize: settings.sizeRange[1] * nomad.sizeScale,
    opacity: lerp(0.46, 0.9, nomad.depth)
  });
}

// Adds a wing to the current path. It changes the transform: reset it afterwards.
function traceCalidrisWing(context, side, flap, fold, bank) {
  const a = flap + side * bank;
  const projection = side * Math.cos(a) * 0.9 - Math.sin(a) * 0.436;
  const tipX = -0.7 - 0.18 * fold;
  const tipY = 2.65 - 0.48 * fold;

  context.transform(1, 0, -0.1 * Math.sin(a), projection, 0, 0);

  // Preserve path winding so overlapping parts form one silhouette.
  if (projection > 0) {
    context.moveTo(0.22, 0.12);
    context.bezierCurveTo(0.5, 0.44, 0.4, 0.9, 0.22, 1.16);
    context.bezierCurveTo(0, 1.72, -0.38, tipY - 0.28, tipX, tipY);
    context.bezierCurveTo(-0.64, tipY - 0.78, -0.78, 1.1, -0.7, 0.52);
    context.quadraticCurveTo(-0.58, 0.2, -0.35, 0.1);
  } else {
    context.moveTo(0.22, 0.12);
    context.lineTo(-0.35, 0.1);
    context.quadraticCurveTo(-0.58, 0.2, -0.7, 0.52);
    context.bezierCurveTo(-0.78, 1.1, -0.64, tipY - 0.78, tipX, tipY);
    context.bezierCurveTo(-0.38, tipY - 0.28, 0, 1.72, 0.22, 1.16);
    context.bezierCurveTo(0.4, 0.9, 0.5, 0.44, 0.22, 0.12);
  }

  context.closePath();
}

// Fill colours by packed rgb, so a frame does not build a colour string per bird.
const colorCache = new Map();
function rgbString(r, g, b) {
  const key = (r << 16) | (g << 8) | b;
  let color = colorCache.get(key);
  if (color === undefined) {
    color = `rgb(${r}, ${g}, ${b})`;
    colorCache.set(key, color);
  }
  return color;
}

// The wingbeat at a time: flap (wing angle, +0.78 raised to -0.78 lowered) and fold
// (0 spread, 1 folded at mid-upstroke). The downstroke takes 44% of the cycle.
function updateWingbeat(bird, seconds) {
  const cycle = (seconds * bird.wingFrequency + bird.wingPhase / TAU) % 1;

  const downstroke = cycle < 0.44;
  const stroke = downstroke
    ? cycle / 0.44
    : (cycle - 0.44) / 0.56;

  bird.flap = (downstroke ? 1 : -1)
    * 0.78
    * Math.cos(Math.PI * stroke);

  bird.fold = downstroke
  ? 0
  : Math.sin(Math.PI * stroke) ** 2;

  bird.wobble = 0.04 * Math.sin(bird.bankPhase + seconds * 0.8);
}

// Draws a bird at the pose updateFlock left on it.
// tone: 0 = dark back towards the viewer, 1 = pale belly, 0.5 = level flight.
function drawBird(context, bird, flockAlpha, devicePixelRatio, settings) {
  const { x, y, scale, angle, tone, flap, fold } = bird;
  const bank = bird.wingBank + bird.wobble;

  const billTip = 1.72;
  const billDrop = 0.1;

  const pixelScale = scale * devicePixelRatio;
  const cos = Math.cos(angle) * pixelScale;
  const sin = Math.sin(angle) * pixelScale;
  const offsetX = x * devicePixelRatio;
  const offsetY = y * devicePixelRatio;
  context.setTransform(cos, sin, -sin, cos, offsetX, offsetY);
  const { backRgb, bellyRgb } = bird;
  context.globalAlpha = Math.min(1, bird.opacity * flockAlpha * lerp(settings.backAlpha, settings.bellyAlpha, tone));
  context.fillStyle = rgbString(
    Math.round(lerp(backRgb[0], bellyRgb[0], tone)),
    Math.round(lerp(backRgb[1], bellyRgb[1], tone)),
    Math.round(lerp(backRgb[2], bellyRgb[2], tone))
  );
  context.beginPath();

  traceCalidrisWing(context, -1, flap, fold, bank);
  context.setTransform(cos, sin, -sin, cos, offsetX, offsetY);
  traceCalidrisWing(context, 1, flap, fold, bank);
  context.setTransform(cos, sin, -sin, cos, offsetX, offsetY);

  // Short, gently rounded tail.
  context.moveTo(-0.65, -0.18);
  context.lineTo(-0.65, 0.18);
  context.lineTo(-1.24, 0.24);
  context.quadraticCurveTo(-1.38, 0, -1.24, -0.24);
  context.closePath();

  // Stocky Calidris body, the neck drawn in, and head.
  context.moveTo(-1, 0);
  context.bezierCurveTo(-0.78, -0.44, -0.15, -0.54, 0.23, -0.4);
  context.quadraticCurveTo(0.42, -0.3, 0.56, -0.22);
  context.bezierCurveTo(0.67, -0.36, 0.99, -0.31, 1.04, -0.1);
  context.quadraticCurveTo(1.15, 0.02, 1, 0.17);
  context.bezierCurveTo(0.86, 0.32, 0.62, 0.27, 0.54, 0.2);
  context.bezierCurveTo(0.18, 0.56, -0.6, 0.46, -1, 0);
  context.closePath();

  // Fine bill with a slight terminal droop.
  context.moveTo(0.98, -0.055);
  context.bezierCurveTo(
    1.24, -0.05,
    billTip - 0.16, billDrop * 0.3,
    billTip, billDrop
  );
  context.bezierCurveTo(
    billTip - 0.12, billDrop + 0.01,
    1.27, 0.08,
    0.98, 0.05
  );
  context.closePath();

  context.fill();
}

// Default route (no globe in view): bottom-left to top-right, scaled to the viewport.
function screenPath(width, height) {
  return {
    kind: "screen",
    curve: [
      { x: -0.18 * width, y: 1.16 * height },
      { x: 0.1 * width, y: 0.98 * height },
      { x: 0.65 * width, y: 0.2 * height },
      { x: 1.18 * width, y: -0.18 * height }
    ]
  };
}

// Point and (per-radian) screen tangent on the tilted orbit around the globe.
// depth is +1 nearest the viewer, -1 directly behind the globe; z (and its rate dz) is
// the same in px towards the viewer, for an orbit tilted by asin(tilt).
function orbitAt(angle, path, route, tilt = path.tilt) {
  const { globe, radius } = path;
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  route.x = globe.x + radius * sin;
  route.y = globe.y + radius * tilt * cos;
  route.dx = radius * cos;
  route.dy = -radius * tilt * sin;
  route.depth = cos;
  route.z = radius * path.depthScale * cos;
  route.dz = -radius * path.depthScale * sin;
}

// Route around the globe: rise from the lower left, arc across the top of the page, then
// swoop down onto the orbit in front of the globe (see the orbit* settings).
function globePath(width, height, globe, settings) {
  const from = settings.orbitEntryAngle;
  const to = settings.orbitExitAngle;
  const path = {
    kind: "globe",
    globe,
    radius: globe.r * settings.orbitRadius,
    tilt: settings.orbitTilt,
    depthScale: Math.sqrt(Math.max(0, 1 - settings.orbitTilt ** 2)),
    from,
    to
  };

  const join = {};
  orbitAt(from, path, join);
  const p0 = { x: -0.06 * width, y: 0.92 * height };
  const p1 = { x: 0.22 * width, y: -0.05 * height };
  const orbitLength = path.radius * (to - from);
  const point = {};
  // Share progress by length so the flock keeps one speed; the entry curve's end handle
  // matches its end velocity to the orbit's (and depends on the share), so refine twice.
  path.split = 0.5;
  for (let pass = 0; pass < 2; pass += 1) {
    const handle = (path.split * (to - from)) / (3 * (1 - path.split));
    path.curve = [
      p0,
      p1,
      { x: join.x - handle * join.dx, y: join.y - handle * join.dy },
      { x: join.x, y: join.y }
    ];
    let entryLength = 0;
    let previousX = p0.x;
    let previousY = p0.y;
    for (let step = 1; step <= 32; step += 1) {
      bezierAt(step / 32, path.curve, point);
      entryLength += Math.hypot(point.x - previousX, point.y - previousY);
      previousX = point.x;
      previousY = point.y;
    }
    path.split = entryLength / (entryLength + orbitLength);
  }
  path.joinDepth = join.depth;
  path.joinZ = join.z;
  return path;
}

// The nomad's route for one flight, picked within the nomad settings' ranges.
function makeNomadPlan(nomad) {
  const pick = ([min, max]) => randomBetween(min, max);
  return {
    orbitTilt: pick(nomad.orbitTiltRange),
    emergeAngle: nomad.emergeAngle,
    leaveAngle: pick(nomad.leaveAngleRange),
    exitBearing: (pick(nomad.exitBearingRange) * Math.PI) / 180,
    wander: Array.from({ length: nomad.wanderWaves }, () => ({
      amplitude: pick(nomad.wanderAmplitudeRange) * (Math.random() < 0.5 ? -1 : 1),
      cycles: pick(nomad.wanderCyclesRange),
      phase: randomBetween(0, TAU)
    }))
  };
}

// The nomad's route: the flock's (base) for progress 0-1, then on round the orbit (lap:
// from the flock's exit to leaveAngle, the tilt easing to the nomad's by emergeAngle) up
// to lapEnd, then a wandering curve off the page up to end. Progress keeps the flock's px
// per unit. Without the globe it is the flock's route. nomad: the plan (makeNomadPlan).
function nomadPath(base, width, height, nomad) {
  const path = { kind: "nomad", base, lap: null, end: 1 };
  if (base.kind !== "globe") return path;
  const lap = {
    globe: base.globe,
    radius: base.radius,
    depthScale: base.depthScale,
    from: base.to,
    to: nomad.leaveAngle,
    emerge: nomad.emergeAngle,
    tiltFrom: base.tilt,
    tiltTo: nomad.orbitTilt
  };
  const baseLength = (base.radius * (base.to - base.from)) / (1 - base.split);
  const lapLength = lap.radius * (lap.to - lap.from);

  const leave = {};
  orbitAt(lap.to, lap, leave, lap.tiltTo);
  // Exit where the bearing from the globe's centre leaves the page (with a margin).
  const { globe } = base;
  const bearingX = Math.cos(nomad.exitBearing);
  const bearingY = Math.sin(nomad.exitBearing);
  const margin = 0.12 * Math.max(width, height);
  const reach = Math.min(
    bearingX > 1e-3 ? (width + margin - globe.x) / bearingX : bearingX < -1e-3 ? (-margin - globe.x) / bearingX : Infinity,
    bearingY > 1e-3 ? (height + margin - globe.y) / bearingY : bearingY < -1e-3 ? (-margin - globe.y) / bearingY : Infinity
  );
  const exit = { x: globe.x + bearingX * reach, y: globe.y + bearingY * reach };
  const distance = Math.hypot(exit.x - leave.x, exit.y - leave.y);
  const speed = Math.hypot(leave.dx, leave.dy) || 1;
  path.curve = [
    { x: leave.x, y: leave.y },
    { x: leave.x + (leave.dx / speed) * distance * 0.35, y: leave.y + (leave.dy / speed) * distance * 0.35 },
    { x: lerp(leave.x, exit.x, 0.7), y: lerp(leave.y, exit.y, 0.7) },
    exit
  ];
  path.wander = nomad.wander.map(wave => ({ ...wave, amplitude: wave.amplitude * globe.r }));
  let departLength = 0;
  const point = {};
  let previousX = leave.x;
  let previousY = leave.y;
  for (let step = 1; step <= 64; step += 1) {
    departureAt(step / 64, path, point);
    departLength += Math.hypot(point.x - previousX, point.y - previousY);
    previousX = point.x;
    previousY = point.y;
  }

  path.lap = lap;
  path.lapEnd = 1 + lapLength / baseLength;
  // Where it comes back into view (it grows to its own size before then).
  path.emergeProgress = 1 + ((path.lapEnd - 1) * (lap.emerge - lap.from)) / (lap.to - lap.from);
  path.end = path.lapEnd + departLength / baseLength;
  path.leaveDepth = leave.depth;
  path.leaveZ = leave.z;
  return path;
}

function nomadRouteAt(progress, path, route) {
  const { lap } = path;
  if (!lap || progress <= 1) {
    routeAt(progress, path.base, route);
    return;
  }
  route.entry = 1;
  route.orbit = 1;
  if (progress < path.lapEnd) {
    const angle = lerp(lap.from, lap.to, (progress - 1) / (path.lapEnd - 1));
    const tilt = lerp(lap.tiltFrom, lap.tiltTo, smoothstep((angle - lap.from) / (lap.emerge - lap.from)));
    orbitAt(angle, lap, route, tilt);
    return;
  }
  // Off the orbit: the depth (and size) eases back to neutral.
  const s = clamp((progress - path.lapEnd) / (path.end - path.lapEnd), 0, 1);
  departureAt(s, path, route);
  route.depth = path.leaveDepth * (1 - s) ** 2;
  route.z = path.leaveZ * (1 - s) ** 2;
  route.dz = -2 * path.leaveZ * (1 - s);
}

// The nomad's way off the page at s (0-1): the curve, with the wander across it growing
// over the first WANDER_RAMP of the way (so it leaves the orbit smoothly).
const WANDER_RAMP = 0.35;
function departureAt(s, path, route) {
  bezierAt(s, path.curve, route);
  let offset = 0;
  let rate = 0;
  for (const { amplitude, cycles, phase } of path.wander) {
    const angle = TAU * cycles * s + phase;
    offset += amplitude * (Math.sin(angle) - Math.sin(phase));
    rate += amplitude * TAU * cycles * Math.cos(angle);
  }
  const ramp = smoothstep(s / WANDER_RAMP);
  const rampRate = s < WANDER_RAMP ? (6 * (s / WANDER_RAMP) * (1 - s / WANDER_RAMP)) / WANDER_RAMP : 0;
  const length = Math.hypot(route.dx, route.dy) || 1;
  const normalX = -route.dy / length;
  const normalY = route.dx / length;
  const shift = ramp * offset;
  const shiftRate = rampRate * offset + ramp * rate;
  route.x += normalX * shift;
  route.y += normalY * shift;
  route.dx += normalX * shiftRate;
  route.dy += normalY * shiftRate;
}

function bezierAt(t, curve, route) {
  const u = 1 - t;
  const [p0, p1, p2, p3] = curve;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  route.x = a * p0.x + b * p1.x + c * p2.x + d * p3.x;
  route.y = a * p0.y + b * p1.y + c * p2.y + d * p3.y;
  const da = 3 * u * u;
  const db = 6 * u * t;
  const dc = 3 * t * t;
  route.dx = da * (p1.x - p0.x) + db * (p2.x - p1.x) + dc * (p3.x - p2.x);
  route.dy = da * (p1.y - p0.y) + db * (p2.y - p1.y) + dc * (p3.y - p2.y);
}

// Fills route with position, tangent, depth (-1..1, 0 = neutral; z and dz in px) and
// orbit share (0 before the orbit, rising to 1 at its end).
function routeAt(progress, path, route) {
  if (path.kind === "nomad") {
    nomadRouteAt(progress, path, route);
    return;
  }
  const t = clamp(progress, 0, 1);
  route.depth = 0;
  route.z = 0;
  route.dz = 0;
  route.entry = 0;
  route.orbit = 0;

  if (path.kind === "screen") {
    bezierAt(t, path.curve, route);
    return;
  }

  if (t < path.split) {
    const s = t / path.split;
    bezierAt(s, path.curve, route);
    route.depth = path.joinDepth * s * s;
    route.z = path.joinZ * s * s;
    route.dz = 2 * path.joinZ * s;
    route.entry = s;
    return;
  }

  route.orbit = (t - path.split) / (1 - path.split);
  route.entry = 1;
  orbitAt(lerp(path.from, path.to, route.orbit), path, route);
}

// Signed turn rate of the route (radians of heading per unit of progress).
function turnRateAt(progress, path, probe) {
  const step = 0.015;
  const from = clamp(progress, 0, (path.end ?? 1) - step);
  routeAt(from, path, probe);
  const heading = Math.atan2(probe.dy, probe.dx);
  routeAt(from + step, path, probe);
  let delta = Math.atan2(probe.dy, probe.dx) - heading;
  if (delta > Math.PI) delta -= TAU;
  if (delta < -Math.PI) delta += TAU;
  return delta / step;
}

// A fix's position in viewport px. Fixes are stored relative to the anchor ({ x, y, r }:
// a fixed frame such as the globe's box, so zooming the globe does not move them) when
// there is one, otherwise in page px.
function fixPoint(fix, anchor, point) {
  if (anchor && fix.gx !== undefined) {
    point.x = anchor.x + fix.gx * anchor.r;
    point.y = anchor.y + fix.gy * anchor.r;
  } else {
    point.x = fix.px - window.scrollX;
    point.y = fix.py - window.scrollY;
  }
  return point;
}

function makeFix(x, y, anchor) {
  const fix = { px: x + window.scrollX, py: y + window.scrollY };
  if (anchor) {
    fix.gx = (x - anchor.x) / anchor.r;
    fix.gy = (y - anchor.y) / anchor.r;
  }
  return fix;
}

/**
 * Walks the birds' tracks (each { fixes, head }; head: the live position the line runs
 * on to, or null), calling visit(trackIndex, index, x, y, weight, isFix) for each point
 * in order. weight (0-1) fades each track in and out at its ends (traceFadeShare). offset
 * shifts viewport px into the caller's space. A track's line joins consecutive points;
 * its nodes sit at the fixes.
 */
export function forEachTracePoint(tracks, anchor, settings, offsetX, offsetY, visit) {
  const edge = Math.max(1e-6, settings.traceFadeShare);
  const point = { x: 0, y: 0 };
  for (let trackIndex = 0; trackIndex < tracks.length; trackIndex += 1) {
    const { fixes, head } = tracks[trackIndex];
    const last = fixes.length + (head ? 1 : 0) - 1;
    if (last < 1) continue;

    for (let index = 0; index <= last; index += 1) {
      const isFix = index < fixes.length;
      if (isFix) fixPoint(fixes[index], anchor, point);
      const x = (isFix ? point.x : head.x) + offsetX;
      const y = (isFix ? point.y : head.y) + offsetY;
      const t = index / last;
      visit(trackIndex, index, x, y, smoothstep(t / edge) * smoothstep((1 - t) / edge), isFix);
    }
  }
}

// The birds' tracks: a line and nodes each, transparent at both ends. offset shifts
// viewport px into the canvas's space. Draws in batches (see traceAlphaLevels).
function drawTrace(context, tracks, anchor, settings, { offsetX = 0, offsetY = 0, alpha: reveal = 1 }) {
  if (reveal <= 0.002) return;
  const levels = Math.max(1, Math.round(settings.traceAlphaLevels));
  const groups = Math.max(1, Math.round(settings.traceBatchGroups));
  const lineAlpha = settings.traceLineAlpha * reveal;
  const nodeAlpha = settings.traceNodeAlpha * reveal;
  const radius = settings.traceNodeRadius;
  // One path per group and alpha level: batch index = group * (levels + 1) + level.
  const lines = new Array(groups * (levels + 1));
  const nodes = new Array(groups * (levels + 1));

  let group = 0;
  let previousX = 0;
  let previousY = 0;
  let previousWeight = 0;
  // Level of the line run in progress (-1: none): a run continues in one path.
  let runLevel = -1;
  forEachTracePoint(tracks, anchor, settings, offsetX, offsetY, (trackIndex, index, x, y, weight, isFix) => {
    if (index === 0) {
      group = (trackIndex % groups) * (levels + 1);
      runLevel = -1;
    } else {
      const segmentWeight = (previousWeight + weight) / 2;
      const level = Math.round(segmentWeight * levels);
      if (segmentWeight * lineAlpha < 0.002 || level === 0) {
        runLevel = -1;
      } else {
        const path = (lines[group + level] ??= new Path2D());
        if (level !== runLevel) {
          path.moveTo(previousX, previousY);
          runLevel = level;
        }
        path.lineTo(x, y);
      }
    }

    const level = Math.round(weight * levels);
    if (isFix && weight * nodeAlpha >= 0.002 && level > 0) {
      const path = (nodes[group + level] ??= new Path2D());
      path.moveTo(x + radius, y);
      path.arc(x, y, radius, 0, TAU);
    }

    previousX = x;
    previousY = y;
    previousWeight = weight;
  });

  context.strokeStyle = settings.traceColor;
  context.fillStyle = settings.traceColor;
  context.lineWidth = 1;
  context.lineCap = "round";
  context.lineJoin = "round";
  for (let index = 0; index < lines.length; index += 1) {
    const level = index % (levels + 1);
    if (lines[index]) {
      context.globalAlpha = (level / levels) * lineAlpha;
      context.stroke(lines[index]);
    }
    if (nodes[index]) {
      context.globalAlpha = (level / levels) * nodeAlpha;
      context.fill(nodes[index]);
    }
  }
  context.globalAlpha = 1;
}

// Scratch for updateFlock, reused every frame so the animation allocates (almost) nothing.
const route = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, depth: 0, orbit: 0, entry: 0 };
const probe = { ...route };

/**
 * Moves the flock to elapsed ms and leaves each bird's pose on it, for the renderer:
 * visible (on screen and not hidden behind the globe); front (on the near side of the
 * globe's orbit, so drawn over the globe); x, y (viewport px) and z (px towards the
 * viewer, 0 off the orbit); scale (size); angle (heading on screen, radians) and pitch
 * (towards the viewer); turn (-1..1, how hard the flock banks; negative shows the
 * bellies); wingBank and tone (the canvas renderer's bank and colour); flap, fold and
 * wobble (the wingbeat, see updateWingbeat). Returns how many birds are visible and how
 * many are hidden by the globe.
 */
function updateFlock(birds, width, height, elapsed, flockPath, nomadRoute, globe, settings) {
  const { formationSpread } = settings;
  const flockSpread = Math.min(width, height) * formationSpread;
  const visibilityMargin = 90;
  const seconds = elapsed * 0.001;
  let drawn = 0;
  let hidden = 0;

  // The turn wave starts at the leading bird and reaches the last within turnWaveDelay.
  let leadProgress = -Infinity;
  let tailProgress = Infinity;
  for (const bird of birds) {
    const progress = (elapsed - bird.delay) / bird.travelDuration + bird.progressOffset;
    bird.progress = progress;
    if (bird.nomad) continue;
    if (progress > leadProgress) leadProgress = progress;
    if (progress < tailProgress) tailProgress = progress;
  }
  const flockLength = Math.max(1e-6, leadProgress - tailProgress);
  const waveLag = settings.turnWaveDelay / settings.duration;

  for (const bird of birds) {
    const { progress } = bird;
    // The nomad flies with the flock until it carries on round the globe alone.
    const alone = Boolean(bird.nomad) && progress > 1;
    const path = bird.nomad ? nomadRoute : flockPath;
    bird.visible = false;

    routeAt(progress, path, route);

    const tangentLength = Math.hypot(route.dx, route.dy) || 1;
    const tangentX = route.dx / tangentLength;
    const tangentY = route.dy / tangentLength;
    // Spread across the route. On the orbit the screen tangent swings round at the limb,
    // so the spread eases onto the vertical (across the orbit plane) before joining it.
    const toVertical = path.kind === "globe" ? smoothstep((route.entry - 0.6) / 0.4) : 0;
    let normalX = lerp(-tangentY, 0, toVertical);
    let normalY = lerp(tangentX, 1, toVertical);
    const normalLength = Math.hypot(normalX, normalY) || 1;
    normalX /= normalLength;
    normalY /= normalLength;
    const lateral = (1 - settings.globeConverge * smoothstep(route.orbit)) * (
      lerp(bird.lateralOffset, bird.lateralOffsetEnd, smoothstep(progress * 2)) * flockSpread +
      Math.sin(bird.phase + seconds * bird.lateralFrequency) * bird.lateralAmplitude
    );
    const x = route.x + normalX * lateral;
    const y = route.y + normalY * lateral;
    const ownSize = alone && path.lap
      ? lerp(bird.size, bird.aloneSize, smoothstep((progress - 1) / (path.emergeProgress - 1)))
      : bird.size;
    const size = ownSize * (1 + settings.orbitDepthScale * route.depth);
    const behind = Boolean(globe) && route.depth < 0;
    bird.x = x;
    bird.y = y;
    bird.z = route.z;

    if (behind && Math.hypot(x - globe.x, y - globe.y) < globe.r - size * 1.5) {
      hidden += 1;
      continue;
    }

    if (
      x < -visibilityMargin ||
      x > width + visibilityMargin ||
      y < -visibilityMargin ||
      y > height + visibilityMargin
    ) {
      continue;
    }

    // Bank with the wave: from where the leader was when the wave reached this bird,
    // so the whole flock rolls (and flashes) almost together.
    const waveShare = alone ? 0 : clamp((leadProgress - progress) / flockLength, 0, 1);
    const waveProgress = alone ? progress : leadProgress - waveLag * waveShare;
    const waveTime = elapsed - settings.turnWaveDelay * waveShare;
    const roll = settings.rollAmplitude * Math.sin((TAU * waveTime) / settings.rollPeriod);
    const turn = clamp(turnRateAt(waveProgress, alone ? nomadRoute : flockPath, probe) / settings.turnRateForFullBank + roll, -1, 1);
    const wingBank = settings.turnBank * turn;
    // Rolling anticlockwise on screen shows the bellies, clockwise the backs.
    const tone = 0.5 + settings.toneContrast * (smoothstep(0.5 - 0.5 * turn) - 0.5);
    const bank = Math.sin(bird.bankPhase + seconds * bird.lateralFrequency) * 0.055;
    bird.scale = size;
    bird.angle = Math.atan2(route.dy, route.dx) + bank;
    bird.pitch = Math.atan2(route.dz, tangentLength);
    bird.turn = turn;
    bird.wingBank = wingBank;
    bird.tone = tone;
    updateWingbeat(bird, seconds);
    bird.front = Boolean(globe) && !behind;
    bird.visible = true;
    drawn += 1;
  }

  return { drawn, hidden };
}

/**
 * The default renderer: Canvas 2D. A renderer is { canvas, resize(width, height,
 * devicePixelRatio), draw(frame), dispose() }; startFlockIntro styles and places the
 * canvas and calls draw once a frame with { birds (posed by updateFlock), trace
 * ({ tracks, anchor }), globe (screen circle or null), width, height, flockAlpha,
 * traceAlpha, settings }. Throws if it cannot render.
 */
export function createCanvasRenderer() {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { alpha: true });
  if (!context) throw new Error("Canvas 2D is unavailable");
  let devicePixelRatio = 1;

  return {
    canvas,
    resize(width, height, ratio) {
      devicePixelRatio = ratio;
      const pixelWidth = Math.max(1, Math.round(width * ratio));
      const pixelHeight = Math.max(1, Math.round(height * ratio));
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    },
    // The tracks and the birds on the far side of the orbit are drawn first, then the
    // globe's disc is cut out of them; birds on the near side are drawn last, over it.
    draw({ birds, trace, globe, width, height, flockAlpha, traceAlpha, settings }) {
      context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
      context.clearRect(0, 0, width, height);
      drawTrace(context, trace.tracks, trace.anchor, settings, { alpha: traceAlpha });

      for (const bird of birds) {
        if (bird.visible && !bird.front) drawBird(context, bird, flockAlpha, devicePixelRatio, settings);
      }
      if (globe) {
        // One cut-out instead of clipping every draw to the outside of the disc.
        context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
        context.globalAlpha = 1;
        context.globalCompositeOperation = "destination-out";
        context.beginPath();
        context.arc(globe.x, globe.y, globe.r, 0, TAU);
        context.fill();
        context.globalCompositeOperation = "source-over";
        for (const bird of birds) {
          if (bird.visible && bird.front) drawBird(context, bird, flockAlpha, devicePixelRatio, settings);
        }
      }
      context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
      context.globalAlpha = 1;
    },
    dispose() {}
  };
}

/**
 * Start one flock intro. The promise always settles with a status object so
 * cancellation and rendering failures can be handled without rejecting page setup.
 * renderer: a function of the settings that returns a renderer (see
 * createCanvasRenderer, the default).
 */
export function startFlockIntro({ signal, config = {}, onPass, getGlobe, getAnchor, renderer: createRenderer = createCanvasRenderer } = {}) {
  const settings = { ...FLOCK_CONFIG, ...config };
  settings.bellyPalette = config.bellyPalette || FLOCK_CONFIG.bellyPalette;
  settings.backPalette = config.backPalette || FLOCK_CONFIG.backPalette;
  settings.sizeRange = config.sizeRange || FLOCK_CONFIG.sizeRange;
  settings.wingbeatRange = config.wingbeatRange || FLOCK_CONFIG.wingbeatRange;
  settings.nomad = { ...FLOCK_CONFIG.nomad, ...config.nomad };
  settings.alpha = clamp(settings.alpha, 0, 1);
  settings.rotationTriggerProgress = clamp(settings.rotationTriggerProgress, 0, 1);
  settings.fadeInStartRatio = clamp(settings.fadeInStartRatio, 0, 1);

  let resolveOutcome;
  let canvas = null;
  let view = null;
  let frameId = null;
  let status = "running";
  let lastFrameTime = 0;
  let elapsed = 0;
  let width = 0;
  let height = 0;
  let devicePixelRatio = 1;
  let passReported = false;
  let birds = [];
  const trace = { tracks: [], anchor: null };
  let layoutUpdatedAt = -Infinity;
  let globe = null;
  let anchor = null;
  let path = null;
  let nomadRoute = null;
  let nomad = null;
  // One route for the nomad per flight; nomadPath fits it to the layout.
  const nomadPlan = makeNomadPlan(settings.nomad);

  // The globe counts only while its centre is on screen; otherwise use the default route.
  const updateLayout = () => {
    const circle = getGlobe?.();
    globe = circle && circle.r > 30 &&
      circle.x > 0 && circle.x < width && circle.y > 0 && circle.y < height
      ? circle
      : null;
    path = globe ? globePath(width, height, globe, settings) : screenPath(width, height);
    nomadRoute = nomadPath(path, width, height, nomadPlan);
    // Tracks are anchored to a frame that ignores zoom (the globe's box) if given.
    anchor = globe ? (getAnchor?.() || globe) : null;
    trace.anchor = anchor;
  };

  const promise = new Promise(resolve => {
    resolveOutcome = resolve;
  });

  const cleanup = () => {
    if (frameId !== null) {
      cancelAnimationFrame(frameId);
      frameId = null;
    }

    window.removeEventListener("resize", resizeCanvas);
    window.removeEventListener("orientationchange", resizeCanvas);
    window.visualViewport?.removeEventListener("resize", resizeCanvas);
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    signal?.removeEventListener("abort", handleAbort);

    if (canvas?.parentNode) {
      canvas.parentNode.removeChild(canvas);
    }
    view?.dispose();

    canvas = null;
    view = null;
    birds = [];
  };

  const finish = (nextStatus, error) => {
    if (status !== "running") return;

    status = nextStatus;
    cleanup();
    // The track logged so far, for pinFlockTrace.
    resolveOutcome({
      status: nextStatus,
      error,
      trace: trace.tracks.map(track => track.fixes).filter(fixes => fixes.length > 1)
    });
  };

  const resizeCanvas = () => {
    if (!canvas || !view) return;

    width = window.innerWidth;
    height = window.innerHeight;
    devicePixelRatio = Math.min(settings.maxDevicePixelRatio, window.devicePixelRatio || 1);

    view.resize(width, height, devicePixelRatio);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    if (path) updateLayout();
  };

  const handleVisibilityChange = () => {
    // Accumulate only visible time, so returning to the tab cannot jump the flock ahead.
    lastFrameTime = 0;
  };

  const handleAbort = () => finish("cancelled");

  const frame = timestamp => {
    if (status !== "running") return;

    if (document.hidden) {
      lastFrameTime = 0;
      frameId = requestAnimationFrame(frame);
      return;
    }

    if (!lastFrameTime) lastFrameTime = timestamp;
    elapsed += Math.min(50, Math.max(0, timestamp - lastFrameTime));
    lastFrameTime = timestamp;

    // The globe can move (scrolling, resizing, late layout): re-measure periodically.
    if (elapsed - layoutUpdatedAt >= settings.layoutRefreshInterval) {
      updateLayout();
      layoutUpdatedAt = elapsed;
    }

    const { drawn, hidden } = updateFlock(birds, width, height, elapsed, path, nomadRoute, globe, settings);
    view.draw({
      birds,
      trace,
      globe,
      width,
      height,
      flockAlpha: settings.alpha * fadeInFactor(elapsed, settings),
      traceAlpha: elapsed < settings.traceRevealDelay
        ? 0
        : fadeInFactor(elapsed - settings.traceRevealDelay, settings),
      settings
    });

    // Log GPS fixes for each bird while it is on its route, until it nears the globe. The
    // nomad's departure is a track of its own, logged once it is clear of the globe.
    for (const track of trace.tracks) {
      const { bird } = track;
      const near = Boolean(globe) &&
        Math.hypot(bird.x - globe.x, bird.y - globe.y) < globe.r * (1 + settings.traceStopGap);
      if (track.departure) {
        track.tracking = !near && Boolean(nomadRoute.lap) &&
          bird.progress > nomadRoute.lapEnd && bird.progress < nomadRoute.end;
      } else {
        if (near) track.stopped = true;
        track.tracking = !track.stopped && bird.progress > 0 && bird.progress < 1;
      }
      track.head = track.tracking ? bird : null;
      if (track.tracking && elapsed >= track.nextFixAt) {
        track.nextFixAt = elapsed + settings.traceInterval;
        track.fixes.push(makeFix(
          bird.x + randomBetween(-settings.traceJitter, settings.traceJitter),
          bird.y + randomBetween(-settings.traceJitter, settings.traceJitter),
          anchor
        ));
      }
    }

    const passed = globe
      ? hidden >= birds.length * settings.rotationTriggerHidden
      : elapsed / settings.duration >= settings.rotationTriggerProgress;
    if (!passReported && passed) {
      passReported = true;
      onPass?.();
    }

    // Done once every bird has gone (behind the globe or off screen) and the nomad has
    // left, with a hard stop.
    const nomadFlying = Boolean(nomad) && nomad.progress < nomadRoute.end;
    const hardStop = settings.duration * 1.6 + (nomad ? (nomadRoute.end - 1) * nomad.travelDuration : 0);
    if ((elapsed >= settings.duration * 0.5 && drawn === 0 && !nomadFlying) || elapsed >= hardStop) {
      finish("completed");
      return;
    }

    frameId = requestAnimationFrame(frame);
  };

  try {
    if (signal?.aborted) {
      finish("cancelled");
      return { promise, cancel: handleAbort };
    }

    view = createRenderer(settings);
    canvas = view.canvas;
    canvas.className = "homepage-flock-canvas";
    canvas.setAttribute("aria-hidden", "true");
    canvas.tabIndex = -1;

    (document.body || document.documentElement).appendChild(canvas);
    resizeCanvas();

    const count = width <= settings.smallViewportMax
      ? settings.smallViewportBirdCount
      : settings.birdCount;
    const clusterCount = Math.max(5, Math.round(count / 10));
    const clusterOffsets = [];
    const clusterLateral = [];

    for (let index = 0; index < clusterCount; index += 1) {
      clusterOffsets.push(randomBetween(-settings.clusterProgressVariation, settings.clusterProgressVariation));
      clusterLateral.push(randomBetween(-settings.clusterLateralVariation, settings.clusterLateralVariation));
    }

    birds = new Array(count);
    for (let index = 0; index < count; index += 1) {
      birds[index] = makeBird(index, clusterCount, clusterOffsets, clusterLateral, settings);
    }
    if (settings.nomad.enabled) {
      nomad = makeNomad(settings);
      birds.push(nomad);
    }

    // One tag per tagged bird, each logging on its own schedule so the nodes don't line up.
    const makeTrack = (bird, departure = false) => ({
      bird,
      departure,
      fixes: [],
      head: null,
      nextFixAt: randomBetween(0, settings.traceInterval),
      tracking: false,
      stopped: false
    });
    trace.tracks = birds.filter(bird => bird.nomad || Math.random() < settings.traceShare).map(bird => makeTrack(bird));
    if (nomad) trace.tracks.push(makeTrack(nomad, true));

    window.addEventListener("resize", resizeCanvas, { passive: true });
    window.addEventListener("orientationchange", resizeCanvas, { passive: true });
    window.visualViewport?.addEventListener("resize", resizeCanvas, { passive: true });
    document.addEventListener("visibilitychange", handleVisibilityChange);
    signal?.addEventListener("abort", handleAbort, { once: true });

    frameId = requestAnimationFrame(frame);
  } catch (error) {
    finish("failed", error);
  }

  return {
    promise,
    cancel: handleAbort
  };
}

/**
 * Keep a finished flight's tracks on the page: a canvas in the document, under the page
 * content (and so under the globe), drawn exactly as during the flight. Fixes anchored
 * to the globe's box (getAnchor, as passed to startFlockIntro) follow it when the layout
 * changes, but not when the globe is zoomed. Returns null if there is nothing to draw.
 */
export function pinFlockTrace(tracks, { getAnchor, config = {} } = {}) {
  if (!tracks?.length) return null;
  const settings = { ...FLOCK_CONFIG, ...config };
  const canvas = document.createElement("canvas");
  canvas.className = "homepage-flock-trace";
  canvas.setAttribute("aria-hidden", "true");
  const context = canvas.getContext("2d");
  if (!context) return null;
  document.body.appendChild(canvas);

  const items = tracks.map(fixes => ({ fixes, head: null }));
  const layout = () => {
    // Page-sized, without letting the canvas itself keep the page larger than its content.
    canvas.style.width = "0px";
    canvas.style.height = "0px";
    const root = document.documentElement;
    const width = root.clientWidth;
    const height = root.scrollHeight;
    const ratio = Math.min(settings.maxDevicePixelRatio, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    drawTrace(context, items, getAnchor?.() || null, settings, {
      offsetX: window.scrollX,
      offsetY: window.scrollY
    });
  };

  let frame = null;
  const scheduleLayout = () => {
    if (frame === null) frame = requestAnimationFrame(() => { frame = null; layout(); });
  };
  window.addEventListener("resize", scheduleLayout, { passive: true });
  layout();

  return {
    layout: scheduleLayout,
    remove() {
      window.removeEventListener("resize", scheduleLayout);
      if (frame !== null) cancelAnimationFrame(frame);
      canvas.remove();
    }
  };
}
