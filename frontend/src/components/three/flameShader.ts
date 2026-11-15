/** Shared plane geometry for the hero and the scroll-driven gravity illustration. */
export const FLAME_PLANE_ASPECT = 2.5

export const FLAME_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

/**
 * Original microgravity/earth palette is intentionally unchanged.
 * The radiance compression prevents an overexposed WHITE region after Bloom;
 * the airflow deforms coordinates rather than replacing the flame colors.
 *
 * Buoyancy=0: blue, rounded diffusion flame (illustrative).
 * Buoyancy=1: orange/gold buoyant teardrop (illustrative).
 */
export const FLAME_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uBuoyancy;
  uniform float uAspect;
  uniform float uOpacity;
  uniform vec2 uWind;
  uniform float uTurbulence;
  uniform float uStrain;
  uniform float uIgnition;
  uniform vec3 uMicroInner;
  uniform vec3 uMicroOuter;
  uniform vec3 uEarthInner;
  uniform vec3 uEarthOuter;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p *= 2.02;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    float b = clamp(uBuoyancy, 0.0, 1.0);
    float life = clamp(uIgnition, 0.0, 1.0);
    float gust = clamp(uTurbulence, 0.0, 1.0);
    float stress = clamp(uStrain, 0.0, 1.0);

    vec2 p = vUv * 2.0 - 1.0;
    p.y *= uAspect;
    p.y += b * (uAspect - 1.0);

    // Keep a fixed base, while the visibly burning region contracts on blowout.
    float flameScale = mix(0.075, 1.0, pow(life, 0.8));
    p /= flameScale;

    float upper = smoothstep(-0.25, 2.0, p.y);
    float bend = upper * (0.10 + 0.52 * upper);
    // Inverse texture sampling means the bright flame bends WITH airflow.
    p.x -= uWind.x * bend;
    p.y -= uWind.y * upper * 0.28;

    // Disturb the shape, not its chemistry/palette.
    float ripple = sin(p.y * (8.0 + 3.0 * stress) - uTime * (10.0 + 7.0 * stress) + p.x * 3.0);
    p.x -= upper * (0.06 * gust + 0.11 * stress) * ripple;

    float above = max(p.y, 0.0);
    vec2 q = vec2(
      p.x * (1.0 + b * above * 0.9),
      p.y / (1.0 + b * 1.8 * step(0.0, p.y))
    );

    float n = fbm(vec2(q.x * 3.0, q.y * 2.5 - uTime * (0.35 + 2.4 * b)));
    float r = length(q) + (n - 0.5) * (0.12 + 0.4 * b + upper * (0.15 * gust + 0.25 * stress));

    float shell = exp(-pow((r - 0.62) / 0.07, 2.0)) + 0.18 * (1.0 - smoothstep(0.0, 0.62, r));
    float body = 1.0 - smoothstep(0.12, 0.78, r);
    float core = 1.0 - smoothstep(0.0, 0.35, r);

    float flicker = 1.0 - (0.13 * gust + 0.24 * stress)
      * (0.5 + 0.5 * sin(uTime * (15.0 + 8.0 * stress) + p.y * 5.0));
    float visible = life * smoothstep(0.005, 0.14, life);
    float intensity = mix(shell, body + 0.6 * core, b) * uOpacity * visible * flicker;

    // Retain the ORIGINAL palette passed from FlameBillboard. Compared with
    // v2, keep the pale-hot core small so the orange mantle doesn't wash out.
    vec3 inner = mix(uMicroInner, uEarthInner, b);
    vec3 outer = mix(uMicroOuter, uEarthOuter, b);
    float originalCore = clamp(intensity * intensity + core * b, 0.0, 1.0);
    float smallGoldenCore = clamp(
      0.10 + 0.68 * core + 0.10 * smoothstep(0.65, 1.2, intensity),
      0.0, 0.88
    );
    vec3 color = mix(outer, inner, mix(originalCore, smallGoldenCore, b));
    float blueBase = b * (1.0 - smoothstep(-0.9, -0.2, p.y)) * 0.8;
    color = mix(color, vec3(0.25, 0.45, 1.0), blueBase);

    // Old "color * intensity * 1.8" created HDR-white clipping,
    // especially in Bloom. A soft-knee curve keeps highlights warm.
    float radiance = (1.65 * max(intensity, 0.0)) / (1.35 + 1.25 * max(intensity, 0.0));
    gl_FragColor = vec4(color * radiance, clamp(intensity, 0.0, 1.0));
  }
`

/**
 * Post-extinction *illustrative Earth-gravity* aerosol plume.
 * Rendered on a separate NORMAL-blend plane (not additive!), otherwise
 * smoke would glow like flame. Its source lasts only briefly after blowout;
 * older whorls are advected upwards, spread out, and fade.
 * The host only enables it after the hero interaction extinguishes the flame.
 */
export const SMOKE_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uAspect;
  uniform float uBuoyancy;
  uniform float uSmokeAge;
  uniform vec2 uSmokeWind;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p *= 2.05;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    // Don't draw a permanent column, or smoke when no flame was extinguished.
    if (uSmokeAge < 0.55 || uSmokeAge > 8.5) discard;

    float b = clamp(uBuoyancy, 0.0, 1.0);
    vec2 p = vUv * 2.0 - 1.0;
    p.y *= uAspect;
    p.y += b * (uAspect - 1.0);

    float h = p.y;
    if (h < -0.10 || h > 3.95) discard;

    // Air current carries the smoke initially; on Earth buoyancy makes it rise.
    // A new parcel is emitted for only ~3 seconds after the flame goes out.
    float riseSpeed = max(0.27, mix(0.32, 0.94, b) + 0.25 * clamp(uSmokeWind.y, -1.0, 1.0));
    float parcelAgeAtSource = (uSmokeAge - 0.55) - max(h, 0.0) / riseSpeed;
    float pulse = smoothstep(0.0, 0.30, parcelAgeAtSource)
      * (1.0 - smoothstep(1.55, 3.25, parcelAgeAtSource));

    // Smoke's lower edge vacates the extinguished wick, rather than lingering.
    float baseFade = smoothstep(-0.08, 0.13, h);
    float topFade = 1.0 - smoothstep(3.10, 3.95, h);

    // Evolving eddies and narrow filaments. Their patterns travel upwards.
    float sway = (0.06 * sin(h * 3.8 - uTime * 0.95)
                  + 0.04 * sin(h * 7.3 + uTime * 0.48)) * smoothstep(0.0, 1.4, h);
    float driftingCenter = uSmokeWind.x * (0.11 + 0.18 * h)
      + sway;
    float width = 0.105 + 0.062 * max(h, 0.0) + 0.014 * h * h;
    float jitter = (fbm(vec2(p.x * 5.0, h * 2.7 - uTime * 0.65)) - 0.48)
      * (0.055 + 0.038 * max(h, 0.0));
    float crossSection = (p.x - driftingCenter - jitter) / max(width, 0.01);
    float veil = exp(-2.1 * crossSection * crossSection);

    float filament = fbm(vec2(p.x * 9.0 + 1.7, h * 4.0 - uTime * 0.82));
    float detail = mix(0.34, 1.0, smoothstep(0.24, 0.71, filament));
    float alpha = clamp(veil * pulse * baseFade * topFade * detail * 0.48, 0.0, 0.38);

    // Grey-blue unburned-vapour aerosol; NOT a glowing/emissive surface.
    vec3 smokeColor = mix(vec3(0.36, 0.37, 0.39), vec3(0.22, 0.25, 0.30), clamp(h / 3.7, 0.0, 1.0));
    gl_FragColor = vec4(smokeColor, alpha);
  }
`
