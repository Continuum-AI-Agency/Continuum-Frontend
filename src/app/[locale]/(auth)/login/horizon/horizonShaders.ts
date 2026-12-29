// Two passes. LIGHT_WGSL works out the light once per halftone dot, so the storm's noise costs tens
// of thousands of evaluations a frame and not millions. DOTS_WGSL prints it: round dots of solid ink
// on a 45 degree screen, where the size of a dot is the only thing that carries tone.

const SCENE = `
struct Scene {
  view: vec4f,    // width, height, screen pitch px, storm clock
  hole: vec4f,    // centre x, centre y, rim radius, unit
  state: vec4f,   // pull 0..1, right edge px, stage width px
  pointer: vec4f, // x, y, strength 0..1
  quietA: vec4f,  // left, top, right, bottom
  quietB: vec4f,
  strike: vec4f,  // arc, age 0..1 or -1 for none, life s
}
@group(0) @binding(0) var<uniform> scene: Scene;
const INNER: f32 = 1.262;
const OUTER: f32 = 1.42;
const RING: f32 = 1.03;
const ARC: f32 = 984.0;
const DEPTH: f32 = 780.0;
// A 45 degree screen is rows half a step apart, every other one shifted by half a step.
const STEP: f32 = 1.41421356;
`;

export const LIGHT_WGSL = `${SCENE}
fn hash3(p: vec3f) -> f32 {
  var q = fract(p * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.x + q.y) * q.z);
}
fn noise3(p: vec3f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let near = mix(
    mix(hash3(i), hash3(i + vec3f(1.0, 0.0, 0.0)), u.x),
    mix(hash3(i + vec3f(0.0, 1.0, 0.0)), hash3(i + vec3f(1.0, 1.0, 0.0)), u.x), u.y);
  let far = mix(
    mix(hash3(i + vec3f(0.0, 0.0, 1.0)), hash3(i + vec3f(1.0, 0.0, 1.0)), u.x),
    mix(hash3(i + vec3f(0.0, 1.0, 1.0)), hash3(i + vec3f(1.0, 1.0, 1.0)), u.x), u.y);
  return mix(near, far, u.z);
}
fn fbm(p: vec3f) -> f32 {
  return noise3(p) * 0.54 + noise3(p * 2.13 + 4.1) * 0.29 + noise3(p * 4.31 + 9.7) * 0.17;
}
// Shear that never winds up: two copies of the flow, each reset while the other is on screen.
fn sheared(arc: f32, rel: f32, t: f32, scale: vec2f, speed: f32) -> f32 {
  let period = 2.6;
  let w = speed / pow(max(rel, 0.4), 1.5);
  let p0 = fract(t / period);
  let p1 = fract(t / period + 0.5);
  let k0 = floor(t / period);
  let k1 = floor(t / period + 0.5);
  let n0 = fbm(vec3f((arc - (p0 - 0.5) * period * w) * scale.x, rel * scale.y, k0 * 5.7 + t * 0.35));
  let n1 = fbm(vec3f((arc - (p1 - 0.5) * period * w) * scale.x, rel * scale.y, k1 * 5.7 + 31.0 + t * 0.35));
  return mix(n0, n1, abs(p0 * 2.0 - 1.0));
}

// Where a press landed: a hot spot the rotation carries off, with its tail strung out behind.
fn struck(arc: f32) -> f32 {
  let age = scene.strike.y;
  if (age < 0.0) { return 0.0; }
  let ahead = arc - (scene.strike.x + age * scene.strike.z * 0.67);
  let tail = 0.05 + 0.32 * age;
  let shape = select(exp(ahead / tail), exp(-pow(ahead / 0.03, 2.0)), ahead > 0.0);
  return shape * smoothstep(0.0, 0.05, age) * (1.0 - smoothstep(0.45, 1.0, age));
}

fn inside(c: vec2f, r: vec4f) -> f32 {
  let x = smoothstep(r.x - 70.0, r.x, c.x) * (1.0 - smoothstep(r.z, r.z + 90.0, c.x));
  let y = smoothstep(r.y - 70.0, r.y, c.y) * (1.0 - smoothstep(r.w, r.w + 50.0, c.y));
  return x * y;
}

@fragment fn fs_main(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let id = floor(position.xy);
  let c = vec2f(id.x + 0.5 * (id.y % 2.0), id.y * 0.5) * scene.view.z * STEP;
  if (c.x > scene.state.y) { return vec4f(0.0, 1.0, 0.0, 1.0); }
  let t = scene.view.w;
  let rim = scene.hole.z;
  let unit = scene.hole.w;
  let h = c - scene.hole.xy;
  // A pending sign-in draws the whole rim in toward the hole.
  let radius = length(h) + scene.state.x * 44.0 * unit;
  let arc = atan2(h.x, -h.y) * rim / (unit * ARC);
  let rel = INNER + (radius - rim) / (unit * DEPTH);

  var light = 0.0;
  if (rel > RING - 0.03 && rel < OUTER + 0.42) {
    // Everything here travels along the orbit. Nothing may rise, fall or bob in place.
    let loose = smoothstep(INNER - 0.01, OUTER, rel);
    let coarse = sheared(arc, rel, t, vec2f(9.0, 5.0), 0.62) - 0.5;
    let fine = sheared(arc, rel, t * 1.4 + 3.0, vec2f(34.0, 14.0), 0.5) - 0.5;
    let torn = rel * (1.0 + coarse * (0.012 + 0.08 * loose) + fine * (0.008 + 0.04 * loose));

    // The disk behind the rim, cut into bright threads and dark lanes.
    let out = torn - INNER;
    let disk = smoothstep(-0.004, 0.006, out) * exp(-pow(max(out, 0.0) / 0.125, 2.0)) * 0.92;
    let thread = smoothstep(0.36, 0.68, sheared(arc, rel, t * 1.25, vec2f(19.0, 105.0), 0.95));
    let clump = smoothstep(0.32, 0.62, sheared(arc, rel, t * 0.9 + 9.0, vec2f(5.5, 9.0), 0.8));
    light = disk * (0.16 + 1.25 * thread) * (0.62 + 1.1 * clump);

    // Long filaments further out, on the same orbit.
    let wisp = smoothstep(0.50, 0.70, sheared(arc, rel, t * 1.1 + 17.0, vec2f(6.0, 62.0), 0.95));
    light = max(light, wisp * smoothstep(0.0, 0.05, out) * exp(-max(out, 0.0) * 5.5) * 0.95);

    // The rim: a searing line that surges as clumps pass.
    let rimAt = INNER + 0.012 + (sheared(arc, 1.0, t * 1.6, vec2f(26.0, 1.0), 0.7) - 0.5) * 0.006;
    let surge = smoothstep(0.30, 0.70, sheared(arc, 1.0, t * 1.3 + 5.0, vec2f(8.0, 1.0), 1.0));
    let off = rel - rimAt;
    light = max(light, select(exp(off / 0.005), exp(-off / 0.030), off > 0.0) * (0.74 + 0.62 * surge));

    // The photon ring, thin and restless.
    let ring = noise3(vec3f(arc * 22.0 - t * 2.6, t * 0.9, 2.0));
    light = max(light, exp(-pow((rel - RING) / 0.0052, 2.0)) * (0.16 + 0.62 * ring));

    // Sparks streaming round outside the disk.
    let clear = rel - OUTER;
    if (clear > -0.10) {
      let ember = noise3(vec3f((arc - t * 0.52) * 26.0, rel * 130.0, 5.0));
      let gust = smoothstep(0.42, 0.66, fbm(vec3f((arc - t * 0.52) * 5.0, rel * 6.0, 8.0)));
      light = max(light, smoothstep(0.72, 0.90, ember) * exp(-max(clear, 0.0) * 9.0) * gust);
    }
    light = saturate(light * (1.0 + 1.6 * struck(arc)));
    // Short of solid: even the hottest ink still shows its screen.
    light *= 0.76 + 0.12 * light;
  }

  light *= (1.0 - 0.96 * inside(c, scene.quietA)) * (1.0 - 0.96 * inside(c, scene.quietB));

  let side = clamp(c.x / scene.state.z * 2.0 - 1.0, -1.0, 1.0);
  return vec4f(light, side * 0.5 + 0.5, 0.0, 1.0);
}
`;

export const DOTS_WGSL = `${SCENE}
@group(0) @binding(1) var lights: texture_2d<f32>;

const CREAM = vec3f(0.953, 0.937, 0.902);
const CYAN = vec3f(0.42, 0.86, 0.90);
const VIOLET = vec3f(0.60, 0.49, 1.0);
const NIGHT = vec3f(0.0392, 0.0392, 0.0471);
// Bare night still carries the screen, as the faintest dot it can print.
const PAPER: f32 = 0.006;

// One dot of the screen: how much of this pixel it inks, and its place between cyan and violet.
fn printed(q: vec2f, centre: vec2f, id: vec2f, pixel: f32) -> vec3f {
  let last = vec2f(textureDimensions(lights)) - 1.0;
  let lit = textureLoad(lights, vec2i(clamp(id, vec2f(0.0), last)), 0);
  let tone = max(lit.r, PAPER);
  // Area carries tone, so the radius goes with its root. Past half the pitch, dots join.
  let radius = scene.view.z * (0.55 * sqrt(tone) + 0.07 * pow(tone, 4.0));
  // A dot smaller than a pixel keeps its area by fading.
  let shown = max(radius, 0.6 * pixel);
  let faint = (radius / shown) * (radius / shown);
  let ink = (1.0 - smoothstep(shown - 0.6 * pixel, shown + 0.6 * pixel, length(q - centre))) * faint;
  return vec3f(ink, lit.g * 2.0 - 1.0, tone);
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let p = uv * scene.view.xy;
  let pixel = fwidth(p.x);

  // The pointer is a small mass: an image at distance d shows the screen at d - E * E / d.
  let d = p - scene.pointer.xy;
  let mass = 34.0 * scene.pointer.z;
  let q = p - d * (mass * mass) / (dot(d, d) + 900.0);

  // The nearest dot of each of the two interleaved grids: between them they cover any overlap.
  let gap = scene.view.z * STEP;
  let a = round(q / gap);
  let b = floor(q / gap);
  let one = printed(q, a * gap, vec2f(a.x, a.y * 2.0), pixel);
  let two = printed(q, (b + 0.5) * gap, vec2f(b.x, b.y * 2.0 + 1.0), pixel);
  let mark = select(two, one, one.x > two.x);

  // Its core is black, like the thing it imitates.
  let ink = mark.x * (1.0 - scene.pointer.z * (1.0 - smoothstep(17.0, 25.0, length(d))));
  let tint = 0.80 * smoothstep(0.1, 0.9, abs(mark.y)) * (1.0 - mark.z * 0.55);
  let color = mix(CREAM, select(VIOLET, CYAN, mark.y < 0.0), tint);
  return vec4f(mix(NIGHT, color, ink), 1.0);
}
`;
