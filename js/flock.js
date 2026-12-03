const TAU = Math.PI * 2;

export const FLOCK_CONFIG = Object.freeze({
  birdCount: 200,
  smallViewportBirdCount: 36,
  smallViewportMax: 760,
  duration: 8000,
  entryStagger: 0.06,
  travelDurationRatioRange: [0.75, 1],
  progressVariation: 0.075,
  clusterProgressVariation: 0.045,
  clusterLateralVariation: 0.45,
  lateralVariation: 0.9,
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
  rotationTriggerHidden: 0.5,
  rotationTriggerProgress: 0.9,
  // Flight into the globe: the route arcs over the page and dives behind the globe,
  // the birds shrinking (flying away) and closing ranks on the final approach.
  globeApproachStart: 0.5,
  globeShrink: 0.5,
  globeConverge: 0.75,
  // Banking follows the route's curvature: birds roll into the turn and flash as their
  // pale bellies catch the light. Full bank at turnRateForFullBank rad per unit of route.
  turnBank: 0.9,
  turnRateForFullBank: 5,
  turnFlashAlpha: 2.4,
  turnFlashMix: 0.65,
  turnFlashColor: "#ffffff",
  palette: ["#edf0e4", "#dbe5d8", "#b9d0c3", "#f3f1e3"],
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

  return {
    delay: randomBetween(0, settings.duration * settings.entryStagger),
    travelDuration: randomBetween(
      settings.duration * settings.travelDurationRatioRange[0],
      settings.duration * settings.travelDurationRatioRange[1]
    ),
    progressOffset: randomBetween(-settings.progressVariation, settings.progressVariation) + clusterOffsets[cluster],
    lateralOffset,
    lateralAmplitude: randomBetween(settings.lateralAmplitudeRange[0], settings.lateralAmplitudeRange[1]),
    lateralFrequency: randomBetween(settings.lateralFrequencyRange[0], settings.lateralFrequencyRange[1]),
    phase: randomBetween(0, TAU),
    wingPhase: randomBetween(0, TAU),
    wingPhaseOffset: randomBetween(0.25, 1.15),
    wingFrequency: randomBetween(settings.wingbeatRange[0], settings.wingbeatRange[1]),
    bankPhase: randomBetween(0, TAU),
    size: lerp(settings.sizeRange[0], settings.sizeRange[1], 0.25 + depth * 0.75),
    opacity: lerp(0.46, 0.9, depth),
    color: settings.palette[index % settings.palette.length],
    rgb: hexToRgb(settings.palette[index % settings.palette.length])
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

function drawBird(context, bird, x, y, scale, angle, seconds, sharedBank, flockAlpha, devicePixelRatio, flash, flashRgb, settings) {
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

  const bank = sharedBank
    + 0.04 * Math.sin(bird.bankPhase + seconds * 0.8);

  const billTip = 1.02 + (bird.billLength ?? 0.7);
  const billDrop = bird.billDrop ?? 0.1;

  const pixelScale = scale * devicePixelRatio;
  const cos = Math.cos(angle) * pixelScale;
  const sin = Math.sin(angle) * pixelScale;
  context.setTransform(cos, sin, -sin, cos, x * devicePixelRatio, y * devicePixelRatio);
  if (flash > 0.01) {
    const mix = flash * settings.turnFlashMix;
    const [r, g, b] = bird.rgb;
    context.globalAlpha = Math.min(1, bird.opacity * flockAlpha * lerp(1, settings.turnFlashAlpha, flash));
    context.fillStyle = `rgb(${Math.round(lerp(r, flashRgb[0], mix))}, ${Math.round(lerp(g, flashRgb[1], mix))}, ${Math.round(lerp(b, flashRgb[2], mix))})`;
  } else {
    context.globalAlpha = bird.opacity * flockAlpha;
    context.fillStyle = bird.color;
  }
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
  return [
    { x: -0.18 * width, y: 1.16 * height },
    { x: 0.1 * width, y: 0.98 * height },
    { x: 0.65 * width, y: 0.2 * height },
    { x: 1.18 * width, y: -0.18 * height }
  ];
}

// Route into the globe: rise from the lower left, arc across the top of the page,
// then turn and drop behind the globe, ending at its centre.
function globePath(width, height, globe) {
  return [
    { x: -0.06 * width, y: 0.92 * height },
    { x: 0.22 * width, y: -0.05 * height },
    { x: Math.min(globe.x + 1.7 * globe.r, 1.1 * width), y: globe.y - 1.55 * globe.r },
    { x: globe.x, y: globe.y }
  ];
}

function routeAt(progress, path, route) {
  const t = clamp(progress, 0, 1);
  const u = 1 - t;
  const [p0, p1, p2, p3] = path;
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

// Draws one frame; returns how many birds were drawn and how many are hidden by the globe.
function drawFlock(context, birds, width, height, elapsed, path, globe, settings, flockAlpha, devicePixelRatio) {
  const { formationSpread } = settings;
  context.clearRect(0, 0, width, height);

  const flockSpread = Math.min(width, height) * formationSpread;
  const visibilityMargin = 90;
  const seconds = elapsed * 0.001;
  const sharedBank = 0.12 * Math.sin(seconds * 1.3);
  const route = { x: 0, y: 0, dx: 0, dy: 0 };
  const probe = { x: 0, y: 0, dx: 0, dy: 0 };
  let drawn = 0;
  let hidden = 0;

  // Birds are further away than the globe: cut its disc out of the drawing area.
  if (globe) {
    context.save();
    context.beginPath();
    context.rect(0, 0, width, height);
    context.arc(globe.x, globe.y, globe.r, 0, TAU);
    context.clip("evenodd");
  }

  for (const bird of birds) {
    const progress =
      (elapsed - bird.delay) / bird.travelDuration + bird.progressOffset;

    routeAt(progress, path, route);

    const approach = globe
      ? smoothstep((progress - settings.globeApproachStart) / (1 - settings.globeApproachStart))
      : 0;
    const tangentLength = Math.hypot(route.dx, route.dy) || 1;
    const tangentX = route.dx / tangentLength;
    const tangentY = route.dy / tangentLength;
    const lateral = (1 - settings.globeConverge * approach) * (
      bird.lateralOffset * flockSpread +
      Math.sin(bird.phase + seconds * bird.lateralFrequency) * bird.lateralAmplitude
    );
    const x = route.x - tangentY * lateral;
    const y = route.y + tangentX * lateral;
    const size = bird.size * lerp(1, settings.globeShrink, approach);

    if (globe && Math.hypot(x - globe.x, y - globe.y) < globe.r - size * 1.5) {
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

    const turn = clamp(turnRateAt(progress, path, probe) / settings.turnRateForFullBank, -1, 1);
    const bank = Math.sin(bird.bankPhase + seconds * bird.lateralFrequency) * 0.055;
    drawBird(
      context,
      bird,
      x,
      y,
      size,
      Math.atan2(route.dy, route.dx) + bank,
      seconds,
      sharedBank + settings.turnBank * turn,
      flockAlpha,
      devicePixelRatio,
      turn * turn,
      settings.turnFlashRgb,
      settings
    );
    drawn += 1;
  }

  if (globe) context.restore();
  context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  context.globalAlpha = 1;
  return { drawn, hidden };
}

/**
 * Start one flock intro. The promise always settles with a status object so
 * cancellation and rendering failures can be handled without rejecting page setup.
 */
export function startFlockIntro({ signal, config = {}, onPass, getGlobe } = {}) {
  const settings = { ...FLOCK_CONFIG, ...config };
  settings.palette = config.palette || FLOCK_CONFIG.palette;
  settings.sizeRange = config.sizeRange || FLOCK_CONFIG.sizeRange;
  settings.wingbeatRange = config.wingbeatRange || FLOCK_CONFIG.wingbeatRange;
  settings.alpha = clamp(settings.alpha, 0, 1);
  settings.rotationTriggerProgress = clamp(settings.rotationTriggerProgress, 0, 1);
  settings.fadeInStartRatio = clamp(settings.fadeInStartRatio, 0, 1);
  settings.turnFlashMix = clamp(settings.turnFlashMix, 0, 1);
  settings.turnFlashRgb = hexToRgb(settings.turnFlashColor);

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
  let layoutUpdatedAt = -Infinity;
  let globe = null;
  let path = null;

  // The globe counts only while its centre is on screen; otherwise use the default route.
  const updateLayout = () => {
    const circle = getGlobe?.();
    globe = circle && circle.r > 30 &&
      circle.x > 0 && circle.x < width && circle.y > 0 && circle.y < height
      ? circle
      : null;
    path = globe ? globePath(width, height, globe) : screenPath(width, height);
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
    resolveOutcome({ status: nextStatus, error });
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
      devicePixelRatio
    );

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
