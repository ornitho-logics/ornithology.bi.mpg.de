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
    wingPhaseOffset: randomBetween(0.25, 1.15),
    wingFrequency: randomBetween(settings.wingbeatRange[0], settings.wingbeatRange[1]),
    bankPhase: randomBetween(0, TAU),
    size: lerp(settings.sizeRange[0], settings.sizeRange[1], 0.25 + depth * 0.75),
    opacity: lerp(0.46, 0.9, depth),
    bellyRgb: hexToRgb(settings.bellyPalette[index % settings.bellyPalette.length]),
    backRgb: hexToRgb(settings.backPalette[index % settings.backPalette.length])
  };
}

function traceCalidrisWing(context, side, flap, fold, bank) {
  const a = flap + side * bank;
  const projection = side * Math.cos(a) * 0.9 - Math.sin(a) * 0.436;
  const tipX = -0.7 - 0.18 * fold;
  const tipY = 2.65 - 0.48 * fold;

  context.save();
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
  context.restore();
}

// tone: 0 = dark back towards the viewer, 1 = pale belly, 0.5 = level flight.
function drawBird(context, bird, x, y, scale, angle, seconds, wingBank, flockAlpha, devicePixelRatio, tone, settings) {
  const cycle = (seconds * bird.wingFrequency + bird.wingPhase / TAU) % 1;

  const downstroke = cycle < 0.44;
  const stroke = downstroke
    ? cycle / 0.44
    : (cycle - 0.44) / 0.56;

  const flap = (downstroke ? 1 : -1)
    * 0.78
    * Math.cos(Math.PI * stroke);

  const fold = downstroke
  ? 0
  : Math.sin(Math.PI * stroke) ** 2;

  const bank = wingBank
    + 0.04 * Math.sin(bird.bankPhase + seconds * 0.8);

  const billTip = 1.02 + (bird.billLength ?? 0.7);
  const billDrop = bird.billDrop ?? 0.1;

  const pixelScale = scale * devicePixelRatio;
  const cos = Math.cos(angle) * pixelScale;
  const sin = Math.sin(angle) * pixelScale;
  context.setTransform(cos, sin, -sin, cos, x * devicePixelRatio, y * devicePixelRatio);
  const [backR, backG, backB] = bird.backRgb;
  const [bellyR, bellyG, bellyB] = bird.bellyRgb;
  context.globalAlpha = Math.min(1, bird.opacity * flockAlpha * lerp(settings.backAlpha, settings.bellyAlpha, tone));
  context.fillStyle = `rgb(${Math.round(lerp(backR, bellyR, tone))}, ${Math.round(lerp(backG, bellyG, tone))}, ${Math.round(lerp(backB, bellyB, tone))})`;
  context.beginPath();

  traceCalidrisWing(context, -1, flap, fold, bank);
  traceCalidrisWing(context, 1, flap, fold, bank);

  // Short, gently rounded tail.
  context.moveTo(-0.65, -0.18);
  context.lineTo(-0.65, 0.18);
  context.lineTo(-1.24, 0.24);
  context.quadraticCurveTo(-1.38, 0, -1.24, -0.24);
  context.closePath();

  // Continuous body, short neck, and head.
  context.moveTo(-1, 0);
  context.bezierCurveTo(-0.78, -0.28, -0.15, -0.36, 0.23, -0.28);
  context.quadraticCurveTo(0.4, -0.23, 0.56, -0.18);
  context.bezierCurveTo(0.67, -0.34, 0.99, -0.29, 1.03, -0.1);
  context.quadraticCurveTo(1.14, 0.02, 1, 0.16);
  context.bezierCurveTo(0.86, 0.3, 0.62, 0.23, 0.54, 0.14);
  context.bezierCurveTo(0.18, 0.4, -0.6, 0.31, -1, 0);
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
// depth is +1 nearest the viewer, -1 directly behind the globe.
function orbitAt(angle, path, route) {
  const { globe, radius, tilt } = path;
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  route.x = globe.x + radius * sin;
  route.y = globe.y + radius * tilt * cos;
  route.dx = radius * cos;
  route.dy = -radius * tilt * sin;
  route.depth = cos;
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
  return path;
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

// Fills route with position, tangent, depth (-1..1, 0 = neutral) and orbit share
// (0 before the orbit, rising to 1 at its end).
function routeAt(progress, path, route) {
  const t = clamp(progress, 0, 1);
  route.depth = 0;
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
  const from = clamp(progress, 0, 1 - step);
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

// The birds' tracks: a line and nodes each, transparent at both ends. tracks holds
// { fixes, head } (head: live position the line runs on to, or null). offset shifts
// viewport px into the canvas's space; with clipGlobe the globe's disc is left clear.
function drawTrace(context, tracks, globe, anchor, settings, { offsetX = 0, offsetY = 0, clipGlobe = false, width, height, alpha: reveal = 1 }) {
  if (reveal <= 0.002) return;
  context.save();
  if (clipGlobe && globe) {
    context.beginPath();
    context.rect(0, 0, width, height);
    context.arc(globe.x + offsetX, globe.y + offsetY, globe.r, 0, TAU);
    context.clip("evenodd");
  }
  context.strokeStyle = settings.traceColor;
  context.fillStyle = settings.traceColor;
  context.lineWidth = 1;
  context.lineCap = "round";

  const edge = Math.max(1e-6, settings.traceFadeShare);
  const points = [];
  const point = {};
  for (const { fixes, head } of tracks) {
    points.length = 0;
    for (const fix of fixes) {
      fixPoint(fix, anchor, point);
      points.push({ x: point.x + offsetX, y: point.y + offsetY, node: true });
    }
    if (head) points.push({ x: head.x + offsetX, y: head.y + offsetY, node: false });
    if (points.length < 2) continue;

    const last = points.length - 1;
    for (let index = 0; index <= last; index += 1) {
      const t = index / last;
      points[index].weight = smoothstep(t / edge) * smoothstep((1 - t) / edge);
    }

    for (let index = 1; index <= last; index += 1) {
      const from = points[index - 1];
      const to = points[index];
      const alpha = ((from.weight + to.weight) / 2) * settings.traceLineAlpha * reveal;
      if (alpha < 0.002) continue;
      context.globalAlpha = alpha;
      context.beginPath();
      context.moveTo(from.x, from.y);
      context.lineTo(to.x, to.y);
      context.stroke();
    }

    for (const p of points) {
      const alpha = p.weight * settings.traceNodeAlpha * reveal;
      if (!p.node || alpha < 0.002) continue;
      context.globalAlpha = alpha;
      context.beginPath();
      context.arc(p.x, p.y, settings.traceNodeRadius, 0, TAU);
      context.fill();
    }
  }
  context.restore();
}

// Draws one frame; returns how many birds were drawn and how many are hidden by the globe.
function drawFlock(context, birds, width, height, elapsed, path, globe, settings, flockAlpha, devicePixelRatio, trace) {
  const { formationSpread } = settings;
  context.clearRect(0, 0, width, height);
  context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  drawTrace(
    context,
    trace.tracks.map(track => ({ fixes: track.fixes, head: track.tracking ? track.bird : null })),
    globe,
    trace.anchor,
    settings,
    {
      clipGlobe: true,
      width,
      height,
      alpha: elapsed < settings.traceRevealDelay
        ? 0
        : fadeInFactor(elapsed - settings.traceRevealDelay, settings)
    }
  );

  const flockSpread = Math.min(width, height) * formationSpread;
  const visibilityMargin = 90;
  const seconds = elapsed * 0.001;
  const route = { x: 0, y: 0, dx: 0, dy: 0, depth: 0, orbit: 0, entry: 0 };
  const probe = { ...route };
  const front = [];
  let drawn = 0;
  let hidden = 0;

  // The turn wave starts at the leading bird and reaches the last within turnWaveDelay.
  let leadProgress = -Infinity;
  let tailProgress = Infinity;
  for (const bird of birds) {
    const progress = (elapsed - bird.delay) / bird.travelDuration + bird.progressOffset;
    bird.progress = progress;
    if (progress > leadProgress) leadProgress = progress;
    if (progress < tailProgress) tailProgress = progress;
  }
  const flockLength = Math.max(1e-6, leadProgress - tailProgress);
  const waveLag = settings.turnWaveDelay / settings.duration;

  // Birds on the far side of the orbit are drawn first, with the globe's disc cut out;
  // birds on the near side are drawn afterwards, over the globe.
  if (globe) {
    context.save();
    context.beginPath();
    context.rect(0, 0, width, height);
    context.arc(globe.x, globe.y, globe.r, 0, TAU);
    context.clip("evenodd");
  }

  for (const bird of birds) {
    const { progress } = bird;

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
    const size = bird.size * (1 + settings.orbitDepthScale * route.depth);
    const behind = Boolean(globe) && route.depth < 0;
    bird.x = x;
    bird.y = y;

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
    const waveShare = (leadProgress - progress) / flockLength;
    const waveProgress = leadProgress - waveLag * waveShare;
    const waveTime = elapsed - settings.turnWaveDelay * waveShare;
    const roll = settings.rollAmplitude * Math.sin((TAU * waveTime) / settings.rollPeriod);
    const turn = clamp(turnRateAt(waveProgress, path, probe) / settings.turnRateForFullBank + roll, -1, 1);
    const wingBank = settings.turnBank * turn;
    // Rolling anticlockwise on screen shows the bellies, clockwise the backs.
    const tone = 0.5 + settings.toneContrast * (smoothstep(0.5 - 0.5 * turn) - 0.5);
    const bank = Math.sin(bird.bankPhase + seconds * bird.lateralFrequency) * 0.055;
    const args = [
      context,
      bird,
      x,
      y,
      size,
      Math.atan2(route.dy, route.dx) + bank,
      seconds,
      wingBank,
      flockAlpha,
      devicePixelRatio,
      tone,
      settings
    ];
    if (globe && !behind) front.push(args);
    else drawBird(...args);
    drawn += 1;
  }

  if (globe) {
    context.restore();
    for (const args of front) drawBird(...args);
  }
  context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  context.globalAlpha = 1;
  return { drawn, hidden };
}

/**
 * Start one flock intro. The promise always settles with a status object so
 * cancellation and rendering failures can be handled without rejecting page setup.
 */
export function startFlockIntro({ signal, config = {}, onPass, getGlobe, getAnchor } = {}) {
  const settings = { ...FLOCK_CONFIG, ...config };
  settings.bellyPalette = config.bellyPalette || FLOCK_CONFIG.bellyPalette;
  settings.backPalette = config.backPalette || FLOCK_CONFIG.backPalette;
  settings.sizeRange = config.sizeRange || FLOCK_CONFIG.sizeRange;
  settings.wingbeatRange = config.wingbeatRange || FLOCK_CONFIG.wingbeatRange;
  settings.alpha = clamp(settings.alpha, 0, 1);
  settings.rotationTriggerProgress = clamp(settings.rotationTriggerProgress, 0, 1);
  settings.fadeInStartRatio = clamp(settings.fadeInStartRatio, 0, 1);

  let resolveOutcome;
  let canvas = null;
  let context = null;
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

  // The globe counts only while its centre is on screen; otherwise use the default route.
  const updateLayout = () => {
    const circle = getGlobe?.();
    globe = circle && circle.r > 30 &&
      circle.x > 0 && circle.x < width && circle.y > 0 && circle.y < height
      ? circle
      : null;
    path = globe ? globePath(width, height, globe, settings) : screenPath(width, height);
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

    canvas = null;
    context = null;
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
    if (!canvas || !context) return;

    width = window.innerWidth;
    height = window.innerHeight;
    devicePixelRatio = Math.min(settings.maxDevicePixelRatio, window.devicePixelRatio || 1);

    const pixelWidth = Math.max(1, Math.round(width * devicePixelRatio));
    const pixelHeight = Math.max(1, Math.round(height * devicePixelRatio));
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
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

    const { drawn, hidden } = drawFlock(
      context,
      birds,
      width,
      height,
      elapsed,
      path,
      globe,
      settings,
      settings.alpha * fadeInFactor(elapsed, settings),
      devicePixelRatio,
      trace
    );

    // Log GPS fixes for each bird while it is on its route, until it nears the globe.
    for (const track of trace.tracks) {
      const { bird } = track;
      if (globe && Math.hypot(bird.x - globe.x, bird.y - globe.y) < globe.r * (1 + settings.traceStopGap)) {
        track.stopped = true;
      }
      track.tracking = !track.stopped && bird.progress > 0 && bird.progress < 1;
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

    // Done once every bird has gone (behind the globe or off screen), with a hard stop.
    if ((elapsed >= settings.duration * 0.5 && drawn === 0) || elapsed >= settings.duration * 1.6) {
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

    canvas = document.createElement("canvas");
    canvas.className = "homepage-flock-canvas";
    canvas.setAttribute("aria-hidden", "true");
    canvas.tabIndex = -1;

    context = canvas.getContext("2d", { alpha: true, desynchronized: true });
    if (!context) throw new Error("Canvas 2D is unavailable");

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

    // One tag per tagged bird, each logging on its own schedule so the nodes don't line up.
    trace.tracks = birds.filter(() => Math.random() < settings.traceShare).map(bird => ({
      bird,
      fixes: [],
      nextFixAt: randomBetween(0, settings.traceInterval),
      tracking: false,
      stopped: false
    }));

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
    drawTrace(context, items, null, getAnchor?.() || null, settings, {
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
