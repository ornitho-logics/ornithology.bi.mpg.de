// https://threejs.org/docs/#examples/en/controls/OrbitControls
// https://github.com/vasturiano/globe.gl/issues/8

import { Globe } from "./vendor/globe.gl.js?v=ece50bd2f5";
import { FLOCK_CONFIG, pinFlockTrace, startFlockIntro } from "./flock3d.js?v=2026-12-04e";

// Both made by R/globe_tracks.R.
const globe_path = "./CONTENT/main/basemap.webp";
const bump_path = "./CONTENT/main/bump.webp";
// Relief on top of the shading baked into the texture; it catches the light as the globe turns.
const BUMP_SCALE = 15;
const sites_path = "./CONTENT/data/study_sites.csv";

const map_center = { lat: 40, lng: -65, altitude: 1.75 };
// Globe radius on screen as a share of half its box (.globe-wrap). The canvas overhangs
// the box (--globe-bleed in styles.scss) so the atmosphere has room around the sphere.
const GLOBE_FILL = 0.95;

const study_sites = ([site, species, lat, lng, url, size, color]) => ({
  site,
  species,
  lat: +lat,
  lng: +lng,
  url,
  size: +size,
  color
});

const events = ["click", "touchstart", "mousedown", "wheel"];

const ringsCols = [
  "rgba(179, 140, 180, 0.55)",
  "rgba(183, 145, 140, 0.45)",
  "rgba(197, 164, 138, 0.35)"
];

const dotColor = "rgba(230, 97, 25, 0.9)";
const earthEl = document.getElementById("Earth");

const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
const initialReducedMotion = motionQuery.matches;
let reducedMotion = initialReducedMotion;
let globeReady = false;
let flockPassed = initialReducedMotion;
let flockCancelled = false;
let hasUserInteracted = false;
let rotationSuppressed = initialReducedMotion;
let rotationStarted = false;
let rotationRampFrame = null;
let flockHandle = null;
let pageLoaded = document.readyState === "complete";
let sitesReady = false;
let flockScheduled = false;

function stopAutomaticRotation() {
  if (rotationRampFrame !== null) {
    cancelAnimationFrame(rotationRampFrame);
    rotationRampFrame = null;
  }

  world.controls().autoRotate = false;
}

function handleUserInteraction() {
  if (!hasUserInteracted) {
    hasUserInteracted = true;
    flockHandle?.cancel();
  }

  stopAutomaticRotation();
}

function maybeStartAutomaticRotation() {
  if (
    rotationStarted ||
    !globeReady ||
    !flockPassed ||
    flockCancelled ||
    reducedMotion ||
    rotationSuppressed ||
    hasUserInteracted
  ) {
    return;
  }

  rotationStarted = true;
  const controls = world.controls();
  const rampStart = performance.now();
  const targetSpeed = 0.45;

  controls.autoRotateSpeed = 0;
  controls.autoRotate = true;

  const ramp = timestamp => {
    if (reducedMotion || rotationSuppressed || hasUserInteracted) {
      controls.autoRotate = false;
      rotationRampFrame = null;
      return;
    }

    const progress = Math.min(
      1,
      (timestamp - rampStart) / FLOCK_CONFIG.rotationRampDuration
    );
    const easedProgress = 1 - Math.pow(1 - progress, 3);
    controls.autoRotateSpeed = targetSpeed * easedProgress;

    if (progress < 1) {
      rotationRampFrame = requestAnimationFrame(ramp);
    } else {
      controls.autoRotateSpeed = targetSpeed;
      rotationRampFrame = null;
    }
  };

  rotationRampFrame = requestAnimationFrame(ramp);
}

function handleGlobeReady() {
  globeReady = true;
  maybeStartFlockIntro();
  maybeStartAutomaticRotation();
}

function handleMotionPreferenceChange(event) {
  reducedMotion = event.matches;

  if (reducedMotion) {
    rotationSuppressed = true;
    flockHandle?.cancel();
    stopAutomaticRotation();
  }
}

const world = Globe({
  rendererConfig: {
    alpha: true,
    antialias: true,
    powerPreference: "high-performance"
  },
  animateIn: false,
  waitForGlobeReady: true
})(earthEl)
  .globeImageUrl(globe_path)
  .bumpImageUrl(bump_path)
  .backgroundColor("rgba(0, 0, 0, 0)")

  // cleaner, less technical look
  .showGraticules(false)

  // softer atmosphere
  .showAtmosphere(true)
  .atmosphereColor("#9cc0b7")
  .atmosphereAltitude(0.18)
  .onGlobeReady(handleGlobeReady);

world.globeMaterial().bumpScale = BUMP_SCALE;

function resizeGlobe() {
  const { width, height } = earthEl.getBoundingClientRect();

  if (width <= 0 || height <= 0) return;

  world.width(Math.round(width));
  world.height(Math.round(height));
}

resizeGlobe();

// Camera altitude (in globe radii) at which the sphere fills GLOBE_FILL of its box.
function fittedAltitude() {
  const box = earthEl.parentElement.getBoundingClientRect();
  const canvas = earthEl.getBoundingClientRect();
  if (!box.height || !canvas.height) return map_center.altitude;

  const share = GLOBE_FILL * (box.height / canvas.height);
  const tanHalfFov = Math.tan((world.camera().fov * Math.PI) / 360);
  return Math.sqrt(1 + 1 / (share * tanHalfFov) ** 2) - 1;
}

requestAnimationFrame(() => {
  resizeGlobe();
  world.pointOfView({ ...map_center, altitude: fittedAltitude() }, 0);
});

new ResizeObserver(() => {
  resizeGlobe();
}).observe(earthEl);

window.addEventListener("resize", resizeGlobe);

world.controls().autoRotate = false;
world.controls().autoRotateSpeed = 0.45;
world.controls().maxDistance = 450;
world.controls().minDistance = 90;

world.controls().enableDamping = true;
world.controls().dampingFactor = 0.06;
world.controls().rotateSpeed = 0.45;
world.controls().zoomSpeed = 0.55;

for (const event of events) {
  window.addEventListener(event, handleUserInteraction, { passive: true });
}

if (typeof motionQuery.addEventListener === "function") {
  motionQuery.addEventListener("change", handleMotionPreferenceChange);
} else {
  motionQuery.addListener(handleMotionPreferenceChange);
}

// The globe's box on screen (viewport px): centre and half-size. Unlike globeCircle it
// ignores zoom, so it anchors the flock's tracks.
function globeBox() {
  const rect = earthEl.parentElement.getBoundingClientRect();
  if (!rect.height) return null;
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, r: rect.height / 2 };
}

// The globe's outline on screen (viewport px), so the flock can fly behind it.
function globeCircle() {
  const rect = earthEl.getBoundingClientRect();
  const camera = world.camera();
  const radius = world.getGlobeRadius();
  const distance = camera.position.length();
  if (!rect.height || distance <= radius) return null;

  const halfFov = (camera.fov * Math.PI) / 360;
  const r = (rect.height / 2) * (radius / Math.sqrt(distance * distance - radius * radius)) / Math.tan(halfFov);
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, r };
}

function maybeStartFlockIntro() {
  if (flockScheduled || reducedMotion || hasUserInteracted || !pageLoaded || !globeReady || !sitesReady) {
    return;
  }

  flockScheduled = true;
  // Let the globe render its texture and labels before starting the overlay.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (reducedMotion || hasUserInteracted) return;

    flockHandle = startFlockIntro({
      getGlobe: globeCircle,
      getAnchor: globeBox,
      onPass: () => {
        flockPassed = true;
        maybeStartAutomaticRotation();
      }
    });

    flockHandle.promise.then(outcome => {
      flockCancelled = outcome.status === "cancelled";
      if (outcome.status === "failed") {
        flockPassed = true;
      }
      flockHandle = null;
      pinTrace(outcome.trace);
      maybeStartAutomaticRotation();
    });
  }));
}

// Keep the flock's GPS-style tracks on the page. They are anchored to the globe's box,
// so they follow the layout but stay put when the globe is zoomed.
function pinTrace(fixes) {
  pinFlockTrace(fixes, { getAnchor: globeBox });
}

if (!pageLoaded) {
  window.addEventListener("load", () => {
    pageLoaded = true;
    maybeStartFlockIntro();
  }, { once: true });
}

Promise.all([
  fetch(sites_path)
    .then(res => res.text())
    .then(d => d3.csvParseRows(d, study_sites))
]).then(([study_sites]) => {
  world
    .ringsData(study_sites)
    .ringMaxRadius(1.8)
    .ringRepeatPeriod(1200)
    .ringPropagationSpeed(0.45)
    .ringColor(() => ringsCols)

    .labelsData(study_sites)
    .labelColor(() => dotColor)
    .labelText(d => d.site)
    .labelLabel(d => `<strong>${d.site}</strong><br>${d.species}`)
    .labelResolution(4)
    .labelSize(0.15)
    .labelDotRadius(d => d.size ? Math.max(+d.size, 1.1) : 1.1)
    .labelAltitude(0.012)
    .labelRotation(0)
    .labelsTransitionDuration(250)

    .onLabelHover(d => {
      // Clear the inline cursor so the stylesheet's grab/grabbing cursor applies again.
      earthEl.style.cursor = d ? "pointer" : "";
    })

    .onLabelClick(d => {
      $.get(d.url + "about.md", about_text => {
        bootbox.confirm({
          animate: true,
          size: "large",
          centerVertical: true,
          message: marked.parse(about_text),
          backdrop: true,
          closeButton: false,

          onShow: function() {
            $(".homepage-copy").css("opacity", "0.15");
            $("#Earth").css("opacity", "0.05");
          },

          onHide: function() {
            $(".homepage-copy").css("opacity", "1");
            $("#Earth").css("opacity", "1");
          },

          buttons: {
            confirm: {
              label: "More about this ...",
              className: "btn btn-primary btn-sm"
            },
            cancel: {
              label: "Back",
              className: "btn btn-secondary btn-sm"
            }
          },

          callback: function(result) {
            if (result) {
              window.location.href = d.url;
            }
          }
        });
      });
    });

  sitesReady = true;
  maybeStartFlockIntro();
});
