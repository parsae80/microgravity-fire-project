/** The flame plane is always this tall relative to its width. */
export const FLAME_PLANE_ASPECT = 2.5

export const FLAME_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

// uBuoyancy 0 = illustrative microgravity sphere, 1 = Earth teardrop.
// uWind is a transient mouse-airflow disturbance, NOT physical CFD data.
export const FLAME_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uBuoyancy;
  uniform float uAspect;
  uniform float uOpacity;
  uniform vec2 uWind;
  uniform float uTurbulence;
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

    vec2 p = vUv * 2.0 - 1.0;
    p.y *= uAspect;
    p.y += b * (uAspect - 1.0);

    // Shrink towards the flame's base (p.y = 0 at Earth gravity) while
    // extinguishing, and grow back from the same base when reigniting.
    float flameScale = mix(0.06, 1.0, smoothstep(0.0, 1.0, life));
    p /= flameScale;

    // Apply inverse displacement so the visible flame bends WITH the gust.
    // Its base is anchored; the upper flame is easier to displace.
    float upper = smoothstep(-0.2, 2.1, p.y);
    float bend = upper * (0.10 + 0.48 * upper);
    p.x -= uWind.x * bend;
    p.y -= uWind.y * upper * 0.30;

    // Strong airflow creates transient ripples and additional noisy edges.
    float ripple = sin(p.y * 10.0 - uTime * 12.0 + p.x * 3.0);
    p.x -= gust * upper * 0.075 * ripple;

    float above = max(p.y, 0.0);
    vec2 q = vec2(
      p.x * (1.0 + b * above * 0.9),
      p.y / (1.0 + b * 1.8 * step(0.0, p.y))
    );

    float n = fbm(vec2(q.x * 3.0, q.y * 2.5 - uTime * (0.35 + 2.4 * b)));
    float r = length(q) + (n - 0.5) * (0.12 + 0.4 * b + gust * upper * 0.20);

    float shell = exp(-pow((r - 0.62) / 0.07, 2.0)) + 0.18 * smoothstep(0.62, 0.0, r);
    float body = smoothstep(0.78, 0.12, r);
    float core = smoothstep(0.35, 0.0, r);

    float flicker = 1.0 - 0.20 * gust * (0.5 + 0.5 * sin(uTime * 19.0 + p.y * 5.0));
    float visible = smoothstep(0.02, 0.25, life) * life;
    float intensity = mix(shell, body + 0.6 * core, b) * uOpacity * visible * flicker;

    vec3 inner = mix(uMicroInner, uEarthInner, b);
    vec3 outer = mix(uMicroOuter, uEarthOuter, b);
    vec3 color = mix(outer, inner, clamp(intensity * intensity + core * b, 0.0, 1.0));
    color = mix(color, vec3(0.25, 0.45, 1.0), b * smoothstep(-0.2, -0.9, p.y) * 0.8);

    gl_FragColor = vec4(color * intensity * 1.8, clamp(intensity, 0.0, 1.0));
  }
`
