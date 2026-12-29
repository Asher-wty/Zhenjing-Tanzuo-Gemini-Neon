import * as THREE from 'three';
import type { AtmospherePalette, SimulationState } from '../../types';

// ---------------------------------------------------------------------------
// Shared GLSL 3D Simplex Noise + FBM Library (WebGL2-safe, zero implicit casts)
// ---------------------------------------------------------------------------
const GLSL_NOISE_3D = /* glsl */ `
vec3 mod289v3(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289v4(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute4(vec4 x) { return mod289v4(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt4(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise3(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);

  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);

  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);

  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;

  i = mod289v3(i);
  vec4 p = permute4(
    permute4(
      permute4(i.z + vec4(0.0, i1.z, i2.z, 1.0))
      + i.y + vec4(0.0, i1.y, i2.y, 1.0)
    )
    + i.x + vec4(0.0, i1.x, i2.x, 1.0)
  );

  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;

  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);

  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);

  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);

  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));

  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;

  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);

  vec4 norm = taylorInvSqrt4(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;

  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

float fbm3(vec3 p) {
  float value = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    value += amp * snoise3(p);
    p = p * 2.04 + vec3(13.7, -9.2, 5.4);
    amp *= 0.5;
  }
  return value;
}

float ridgedFbm3(vec3 p) {
  float value = 0.0;
  float amp = 0.52;
  for (int i = 0; i < 4; i++) {
    float n = 1.0 - abs(snoise3(p));
    value += amp * (n * n);
    p = p * 2.08 + vec3(-7.3, 11.1, -4.6);
    amp *= 0.48;
  }
  return value;
}
`;

// ---------------------------------------------------------------------------
// 1. Photosphere Shaders (Boiling Convection, Eclipse Singularity, Implosion)
// ---------------------------------------------------------------------------
const PHOTOSPHERE_VERT = /* glsl */ `
uniform float uTime;
uniform float uSolarPower;
uniform float uImplosion;
uniform float uPulseWave;

varying vec3 vNormalDir;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vDisplace;

${GLSL_NOISE_3D}

void main() {
  vec3 dir = normalize(position);
  vNormalDir = dir;

  float t = uTime * 0.24;
  float boilLow = snoise3(dir * 2.6 + vec3(t, -t * 0.7, t * 0.5));
  float boilHigh = snoise3(dir * 6.2 - vec3(t * 1.4, t * 1.1, -t * 0.8));
  float boil = boilLow * 0.65 + boilHigh * 0.35;

  // Implosion pinches radius inward ~28% with high-frequency tension quiver
  float implosionEase = uImplosion * uImplosion * (3.0 - 2.0 * uImplosion);
  float quiver = sin(uTime * 34.0 + dir.y * 12.0 + boilLow * 5.0) * 0.035 * implosionEase;
  float scaleFactor = 1.0 - 0.28 * implosionEase + 0.075 * uPulseWave;

  float dispAmp = (0.045 + 0.075 * clamp(uSolarPower, 0.0, 1.4) + 0.07 * uPulseWave) * (1.0 - 0.45 * implosionEase);
  float disp = boil * dispAmp + quiver;
  vDisplace = boil;

  vec3 displaced = position * scaleFactor + dir * disp;
  vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
  vWorldPos = worldPosition.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normalize(normal + dir * (boilHigh * 0.08)));

  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

const PHOTOSPHERE_FRAG = /* glsl */ `
uniform float uTime;
uniform float uSolarPower;
uniform float uImplosion;
uniform float uPulseWave;
uniform vec3 uColorHot;
uniform vec3 uColorMid;
uniform vec3 uColorCorona;
uniform vec3 uRimLight;

varying vec3 vNormalDir;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vDisplace;

${GLSL_NOISE_3D}

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float ndotv = clamp(dot(N, V), 0.0001, 1.0);
  float oneMinusNdotV = clamp(1.0 - ndotv, 0.0001, 1.0);

  // Double domain-warped 3D plasma convection
  vec3 p = normalize(vNormalDir);
  float flow = uTime * 0.16;

  vec3 q = vec3(
    fbm3(p * 2.8 + vec3(flow, -flow * 0.6, 0.0)),
    fbm3(p * 2.8 + vec3(5.2, flow * 0.8, -flow * 0.5)),
    fbm3(p * 2.8 + vec3(-3.7, 2.4, flow * 0.7))
  );

  float plasma = fbm3(p * 3.6 + 1.45 * q + vec3(0.0, flow * 0.9, -flow * 0.4));
  float fineCells = snoise3(p * 11.5 + 1.8 * q - vec3(flow * 1.6));
  float ridgeCracks = ridgedFbm3(p * 4.2 + 0.9 * q - vec3(flow * 0.55));

  float convection = clamp(0.5 + 0.52 * plasma + 0.18 * fineCells + 0.12 * vDisplace, 0.0, 1.0);
  float cracks = pow(clamp(ridgeCracks * 0.85, 0.0001, 1.0), 3.6);

  // Power state blending: 0.0 = Eclipse Singularity, 0.5 = Smoldering Furnace, 1.0..1.5 = Blazing Star
  float power = clamp(uSolarPower, 0.0, 1.6);
  float furnacePhase = smoothstep(0.06, 0.52, power);
  float ignitionPhase = smoothstep(0.42, 1.05, power);
  float superCharge = smoothstep(0.95, 1.45, power);

  // --- ECLIPSE STATE (obsidian-indigo singularity + diamond-ring blazing Fresnel rim) ---
  vec3 obsidianCore = mix(vec3(0.008, 0.014, 0.032), uRimLight * 0.09, smoothstep(0.25, 0.85, convection));
  // Faint ember tectonic cracks shimmering inside the eclipsed crust
  float eclipseCrackMask = smoothstep(0.42, 0.82, cracks) * (0.35 + 0.65 * furnacePhase);
  vec3 eclipseEmbers = mix(uColorCorona, uColorMid, cracks) * eclipseCrackMask * (0.28 + 0.9 * furnacePhase);

  // Razor-thin diamond-ring Fresnel corona rim
  float razorRim = pow(oneMinusNdotV, 5.4);
  float broadRim = pow(oneMinusNdotV, 2.5);
  // Iconic total-eclipse diamond-ring hotspot blending view-upper-right & 3D world anchor
  vec3 camRight = normalize(cross(vec3(0.0, 1.0, 0.0), V) + vec3(0.0001, 0.0, 0.0));
  vec3 camUp = normalize(cross(V, camRight));
  vec3 viewDiamond = normalize(camRight * 0.72 + camUp * 0.69);
  vec3 worldDiamond = normalize(vec3(0.68, 0.56, 0.48));
  vec3 diamondDir = normalize(mix(worldDiamond, viewDiamond, 0.62));
  float diamondSpot = pow(clamp(dot(N, diamondDir) * 0.5 + 0.5, 0.0001, 1.0), 6.0);
  float rimNoise = 0.72 + 0.28 * snoise3(p * 7.5 + vec3(flow * 2.2));
  vec3 eclipseRimColor = mix(uColorCorona, uColorHot, oneMinusNdotV * oneMinusNdotV);
  vec3 eclipseRim = eclipseRimColor * (razorRim * (2.6 + 2.8 * diamondSpot) + broadRim * 0.42) * rimNoise;

  vec3 eclipseFinal = obsidianCore + eclipseEmbers + eclipseRim;

  // --- SMOLDERING FURNACE STATE (dark cooled slag crust + molten plasma fissures) ---
  vec3 cooledCrust = mix(vec3(0.04, 0.018, 0.014), uColorCorona * 0.42, convection);
  float fissureGlow = smoothstep(0.28, 0.78, cracks + convection * 0.35);
  vec3 furnacePlasma = mix(uColorCorona * 1.1, uColorMid * 1.85, fissureGlow);
  furnacePlasma = mix(furnacePlasma, uColorHot * 2.4, smoothstep(0.68, 0.96, cracks * (0.6 + 0.5 * convection)));
  vec3 furnaceFinal = mix(cooledCrust, furnacePlasma, smoothstep(0.18, 0.85, fissureGlow));
  furnaceFinal += mix(uColorCorona, uColorHot, 0.55) * pow(oneMinusNdotV, 3.2) * (1.25 + 0.6 * rimNoise);

  // --- FULL INCANDESCENT STAR STATE (high-contrast boiling granules + dark sunspot lanes + golden limb) ---
  // Keep dark intergranular pockets & sunspots deep burnt-amber/crimson so granulation NEVER washes to flat white!
  float limbDark = pow(ndotv, 0.48);
  float hotCore = smoothstep(0.24, 0.86, convection);
  float filamentHot = smoothstep(0.56, 0.94, cracks * 0.72 + convection * 0.45);
  float deepLane = smoothstep(0.42, 0.12, convection);
  float sunspots = smoothstep(0.24, 0.06, convection * (1.0 - cracks * 0.4));

  // Rich high-contrast molten palette: deep dark umbrae -> vibrant uColorMid granules -> crisp uColorHot veins
  // Keeps complementary palettes (e.g. Eclipse blue core + gold corona) vibrant without muddy grey-brown mixing!
  vec3 deepBase = uColorCorona * 0.20 + uColorMid * 0.16;
  vec3 midPlasma = mix(uColorCorona * 0.52 + uColorMid * 0.48, uColorMid * 1.42, smoothstep(0.18, 0.84, hotCore));
  vec3 starSurface = mix(deepBase, midPlasma, smoothstep(0.14, 0.76, convection));
  // Crisp white-hot incandescent convection bridges & solar flares (selective HDR peaks)
  starSurface = mix(starSurface, uColorHot * 2.12, filamentHot * (0.48 + 0.52 * limbDark));
  // Carve dark magnetic sunspot umbrae & cool intergranular lanes for razor-crisp texture even at peak power
  starSurface = mix(starSurface, deepBase * 0.65, deepLane * 0.55);
  starSurface = mix(starSurface, vec3(0.03, 0.015, 0.018) + deepBase * 0.35, sunspots * 0.78);
  // Physical solar limb darkening across disc, contrasted with thin scorching chromosphere rim
  starSurface *= mix(0.64, 1.12, limbDark);
  starSurface += mix(uColorCorona, uColorMid, 0.45) * pow(oneMinusNdotV, 3.0) * (0.95 + 0.45 * rimNoise);
  // Restrained overdrive at solarPower > 1.0 that boosts bright filaments more than dark lanes (preserves contrast!)
  starSurface *= (1.0 + superCharge * (0.06 + 0.34 * filamentHot));

  // Combine states seamlessly
  vec3 color = mix(eclipseFinal, furnaceFinal, furnacePhase);
  color = mix(color, starSurface, ignitionPhase);

  // --- VACUUM IMPLOSION TENSION (pinches to compressed obsidian-blue core + intense white-blue rim) ---
  float imp = clamp(uImplosion, 0.0, 1.0);
  if (imp > 0.001) {
    vec3 collapsedCore = vec3(0.012, 0.024, 0.065) + uRimLight * (cracks * 0.35);
    vec3 tensionRim = mix(uRimLight * 1.5, vec3(0.88, 0.95, 1.0) * 3.0, pow(oneMinusNdotV, 3.0));
    vec3 implosionCol = collapsedCore + tensionRim * (pow(oneMinusNdotV, 2.2) * 2.1 + pow(oneMinusNdotV, 6.0) * 2.6) * rimNoise;
    color = mix(color, implosionCol, imp * 0.92);
  }

  // --- IGNITION PULSE WAVE SURGE (sculpted fiery filament eruption, NEVER flat white sheet!) ---
  float pulse = clamp(uPulseWave, 0.0, 1.2);
  if (pulse > 0.001) {
    float surgeVeins = clamp(filamentHot * 0.85 + pow(oneMinusNdotV, 2.4) * 0.75, 0.0, 1.2);
    vec3 surgeColor = mix(uColorCorona * 0.9, mix(uColorMid, uColorHot, filamentHot), 0.65);
    color += surgeColor * pulse * (0.18 + 0.95 * surgeVeins);
  }

  // Soft shoulder cap in photosphere to protect ACES color richness at extreme detonation
  color = min(color, vec3(3.4));
  gl_FragColor = vec4(max(color, vec3(0.0)), 1.0);
}
`;

// ---------------------------------------------------------------------------
// 2. Volumetric Corona Shells (BackSide: Zero Hard Circular Edges!)
// ---------------------------------------------------------------------------
const CORONA_SHELL_VERT = /* glsl */ `
uniform float uImplosion;
uniform float uPulseWave;

varying vec3 vLocalDir;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

void main() {
  vLocalDir = normalize(position);
  float impEase = uImplosion * uImplosion * (3.0 - 2.0 * uImplosion);
  float scale = 1.0 - 0.24 * impEase + 0.14 * uPulseWave;
  vec3 pos = position * scale;
  vec4 worldPosition = modelMatrix * vec4(pos, 1.0);
  vWorldPos = worldPosition.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

const CORONA_SHELL_FRAG = /* glsl */ `
uniform float uTime;
uniform float uSolarPower;
uniform float uImplosion;
uniform float uPulseWave;
uniform float uFalloffPower;
uniform float uNoiseScale;
uniform float uFlowSpeed;
uniform float uIntensity;
uniform vec3 uColorHot;
uniform vec3 uColorMid;
uniform vec3 uColorCorona;
uniform vec3 uRimLight;

varying vec3 vLocalDir;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

${GLSL_NOISE_3D}

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);

  // BackSide rendering: dot(-N, V) is EXACTLY 0.0 at the outer sphere silhouette
  // and smoothly increases inward toward the star limb (occluded cleanly behind photosphere!).
  float edgeDot = clamp(dot(-N, V), 0.0, 1.0);
  float safeEdge = max(edgeDot, 0.0001);
  float radialFade = pow(safeEdge, uFalloffPower);
  // Extra smooth safety feather at the very outer rim to guarantee zero hard contour
  radialFade *= smoothstep(0.0, 0.18, edgeDot);

  vec3 dir = normalize(vLocalDir);
  float t = uTime * uFlowSpeed;

  // Billowing outward solar streamers & turbulent corona plasma
  vec3 warp = vec3(
    snoise3(dir * (uNoiseScale * 0.7) + vec3(t, -t * 0.5, t * 0.3)),
    snoise3(dir * (uNoiseScale * 0.7) + vec3(-t * 0.6, t * 0.8, 2.7)),
    snoise3(dir * (uNoiseScale * 0.7) + vec3(4.1, -t * 0.4, -t * 0.7))
  );
  float streamers = fbm3(dir * uNoiseScale + warp * 0.85 - vec3(0.0, t * 0.7, 0.0));
  float fineRays = snoise3(dir * (uNoiseScale * 2.4) + warp * 1.2 + vec3(t * 1.1));
  float plume = clamp(0.55 + 0.42 * streamers + 0.22 * fineRays, 0.05, 1.25);

  // Power & dramatic eclipse corona preservation (disciplined HDR so corona stays fiery amber-gold, never whiteout!)
  float power = clamp(uSolarPower, 0.0, 1.5);
  float activeGain = mix(0.24, 0.88, smoothstep(0.05, 1.05, power)) + 0.16 * smoothstep(1.0, 1.45, power);
  activeGain += 0.34 * clamp(uPulseWave, 0.0, 1.1);

  // Color shifts from silver-gold eclipse corona -> fiery deep amber-orange -> selective warm golden inner edge
  vec3 eclipseCoronaCol = mix(uColorCorona * 0.85, mix(uRimLight, uColorHot, 0.55), pow(safeEdge, 1.4));
  vec3 ignitedCoronaCol = mix(uColorCorona * 0.92, uColorMid * 1.08, clamp(edgeDot * 1.15, 0.0, 1.0));
  ignitedCoronaCol = mix(ignitedCoronaCol, uColorHot * 1.15, pow(safeEdge, 2.8) * (0.35 + 0.4 * clamp(plume, 0.0, 1.0)));

  vec3 col = mix(eclipseCoronaCol, ignitedCoronaCol, smoothstep(0.08, 0.65, power));

  // Implosion concentrates corona into tense white-blue magnetic aura
  float imp = clamp(uImplosion, 0.0, 1.0);
  col = mix(col, mix(uRimLight, vec3(0.86, 0.94, 1.0), edgeDot) * 1.15, imp * 0.85);

  vec3 finalColor = min(col * radialFade * plume * activeGain * uIntensity, vec3(2.2));
  gl_FragColor = vec4(max(finalColor, vec3(0.0)), 1.0);
}
`;

// ---------------------------------------------------------------------------
// 3. Magnetic Solar Prominence Arch Loops Shader
// ---------------------------------------------------------------------------
const PROMINENCE_VERT = /* glsl */ `
uniform float uTime;
uniform float uImplosion;
uniform float uPulseWave;
uniform float uLoopPhase;

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

void main() {
  vUv = uv;
  // Taper tube slightly at apex and thicken gently near footpoints
  float archProfile = sin(uv.x * 3.14159265);
  float impEase = uImplosion * uImplosion * (3.0 - 2.0 * uImplosion);
  float scale = 1.0 - 0.27 * impEase + 0.11 * uPulseWave;

  // Subtle living magnetic sway along the arch
  float sway = sin(uTime * 1.35 + uLoopPhase + uv.x * 5.0) * 0.12 * archProfile;
  vec3 pos = position * scale + normal * (sway * 0.35 + 0.04 * sin(uTime * 3.2 + uv.x * 12.0));

  vec4 worldPosition = modelMatrix * vec4(pos, 1.0);
  vWorldPos = worldPosition.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

const PROMINENCE_FRAG = /* glsl */ `
uniform float uTime;
uniform float uSolarPower;
uniform float uImplosion;
uniform float uPulseWave;
uniform float uLoopPhase;
uniform vec3 uColorHot;
uniform vec3 uColorMid;
uniform vec3 uColorCorona;
uniform vec3 uRimLight;

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

${GLSL_NOISE_3D}

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);

  // Soft volumetric tube profile (bright core, vanishing soft edges)
  float coreSoft = pow(max(abs(dot(N, V)), 0.0001), 1.55);

  // Fade smoothly into photosphere at both arch footpoints
  float footFade = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);

  // Bidirectional plasma flow surging from both footpoints toward the apex
  float speed = 0.55 + 0.45 * clamp(uSolarPower, 0.0, 1.4);
  float flowA = snoise3(vec3(vUv.x * 7.5 - uTime * speed + uLoopPhase, vUv.y * 3.0, uTime * 0.3));
  float flowB = snoise3(vec3(vUv.x * 11.0 + uTime * speed * 0.85 - uLoopPhase, vUv.y * 4.5, -uTime * 0.25));
  float filaments = smoothstep(-0.25, 0.72, 0.55 * flowA + 0.45 * flowB);
  float hotCoreThread = pow(max(filaments, 0.0001), 2.4);

  // Visibility surges dramatically as solarPower climbs; ghostly wisps during Eclipse
  float power = clamp(uSolarPower, 0.0, 1.5);
  float visibility = mix(0.14, 0.92, smoothstep(0.12, 0.95, power)) + 0.38 * clamp(uPulseWave, 0.0, 1.1);
  visibility *= (1.0 - 0.35 * uImplosion);

  vec3 col = mix(uColorCorona, uColorMid, filaments);
  col = mix(col, uColorHot * 1.45, hotCoreThread * (0.35 + 0.5 * smoothstep(0.3, 1.0, power)));
  col = mix(col, mix(uRimLight, vec3(0.9, 0.96, 1.0), 0.65), uImplosion * 0.75);

  vec3 finalCol = min(col * coreSoft * footFade * (0.26 + 0.85 * filaments) * visibility * 0.78, vec3(2.4));
  gl_FragColor = vec4(max(finalCol, vec3(0.0)), 1.0);
}
`;

// ---------------------------------------------------------------------------
// 4. Gravitational Lens / Equatorial Accretion Halo Disc Shader
// ---------------------------------------------------------------------------
const ACCRETION_VERT = /* glsl */ `
uniform float uImplosion;
uniform float uPulseWave;

varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldTangent;

void main() {
  float impEase = uImplosion * uImplosion * (3.0 - 2.0 * uImplosion);
  float scale = 1.0 - 0.22 * impEase + 0.09 * uPulseWave;
  vec3 pos = position * scale;
  vLocalPos = position;
  vec4 worldPosition = modelMatrix * vec4(pos, 1.0);
  vWorldPos = worldPosition.xyz;
  vWorldTangent = normalize(mat3(modelMatrix) * normalize(vec3(-position.y, position.x, 0.0) + vec3(0.0001, 0.0, 0.0)));
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

const ACCRETION_FRAG = /* glsl */ `
uniform float uTime;
uniform float uSolarPower;
uniform float uImplosion;
uniform float uPulseWave;
uniform vec3 uColorHot;
uniform vec3 uColorMid;
uniform vec3 uColorCorona;
uniform vec3 uRimLight;

varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldTangent;

${GLSL_NOISE_3D}

void main() {
  float r = length(vLocalPos.xy);
  float innerR = 4.45;
  float outerR = 8.85;
  float u = clamp((r - innerR) / (outerR - innerR), 0.0, 1.0);

  // Silky feather at both inner & outer boundaries -> zero hard ring edges
  float innerFade = smoothstep(0.0, 0.14, u);
  float outerFade = pow(max(1.0 - u, 0.0001), 2.35) * smoothstep(1.0, 0.82, u);
  float radialMask = innerFade * outerFade;

  float angle = atan(vLocalPos.y, vLocalPos.x);
  // Differential Keplerian rotation (inner edge orbits faster)
  float orbitalRate = mix(0.55, 0.18, u);
  float rotAngle = angle + uTime * orbitalRate;

  // Seamless 3D periodic coordinates around the ring
  vec3 ringCoord = vec3(cos(rotAngle) * (1.8 + u * 2.2), sin(rotAngle) * (1.8 + u * 2.2), u * 5.2 - uTime * 0.12);
  float swirlA = fbm3(ringCoord * 1.45);
  float swirlB = snoise3(ringCoord * 3.8 + vec3(0.0, 0.0, uTime * 0.25));

  // Fine concentric photon-ring & gravitational-shimmer bands
  float concentricBands = 0.55 + 0.45 * sin(u * 38.0 + swirlA * 4.5);
  float photonDelta = (u - 0.08) * 14.0;
  float photonRing = exp(-(photonDelta * photonDelta)) * 1.45;
  float density = clamp((0.42 + 0.58 * (0.5 + 0.5 * swirlA)) * (0.68 + 0.32 * concentricBands) + 0.18 * swirlB, 0.0, 1.4);

  // Subtle relativistic Doppler-like azimuthal brightness asymmetry
  vec3 V = normalize(cameraPosition - vWorldPos);
  float doppler = 0.78 + 0.32 * clamp(dot(normalize(vWorldTangent), V) * 0.5 + 0.5, 0.0, 1.0);

  // View angle softness so edge-on doesn't create harsh aliasing
  float power = clamp(uSolarPower, 0.0, 1.6);
  vec3 eclipseHue = mix(uRimLight * 0.9, uColorHot * 0.95, photonRing * 0.55 + (1.0 - u) * 0.45);
  vec3 ignitedHue = mix(uColorCorona, uColorMid, 1.0 - u);
  ignitedHue = mix(ignitedHue, uColorHot * 1.45, clamp(photonRing * 0.65 + (1.0 - u) * 0.35, 0.0, 1.0));

  vec3 col = mix(eclipseHue, ignitedHue, smoothstep(0.1, 0.75, power));
  col = mix(col, mix(uRimLight, vec3(0.9, 0.96, 1.0), 0.7), uImplosion * 0.8);

  float energy = mix(0.20, 0.46, smoothstep(0.0, 1.1, power)) + 0.24 * clamp(uPulseWave, 0.0, 1.1) + 0.22 * uImplosion;
  vec3 finalCol = min(col * (radialMask * density + photonRing * innerFade * 0.52) * doppler * energy, vec3(1.8));

  gl_FragColor = vec4(max(finalCol, vec3(0.0)), 1.0);
}
`;

interface ProminenceEntry {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  geometry: THREE.BufferGeometry;
  baseRotationSpeed: THREE.Vector3;
}

export class StarCore {
  readonly group: THREE.Group;

  private readonly photosphereMesh: THREE.Mesh;
  private readonly photosphereMat: THREE.ShaderMaterial;

  private readonly innerCoronaMesh: THREE.Mesh;
  private readonly innerCoronaMat: THREE.ShaderMaterial;

  private readonly outerCoronaMesh: THREE.Mesh;
  private readonly outerCoronaMat: THREE.ShaderMaterial;

  private readonly accretionMesh: THREE.Mesh;
  private readonly accretionMat: THREE.ShaderMaterial;

  private readonly prominences: ProminenceEntry[] = [];
  private readonly prominenceGroup: THREE.Group;

  // Scratch colors for zero-GC smooth mood interpolation
  private readonly curHot = new THREE.Color('#FFF7E4');
  private readonly curMid = new THREE.Color('#FF9B3D');
  private readonly curCorona = new THREE.Color('#E46A24');
  private readonly curRim = new THREE.Color('#4B86C4');

  private readonly tgtHot = new THREE.Color();
  private readonly tgtMid = new THREE.Color();
  private readonly tgtCorona = new THREE.Color();
  private readonly tgtRim = new THREE.Color();

  private simTime = 0;
  private paletteInitialized = false;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'StarCore';

    // 1. High-subdivision Icosahedron Photosphere (radius = 4.2, zero UV pole pinch)
    const photoGeo = new THREE.IcosahedronGeometry(4.2, 6);
    this.photosphereMat = new THREE.ShaderMaterial({
      vertexShader: PHOTOSPHERE_VERT,
      fragmentShader: PHOTOSPHERE_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uSolarPower: { value: 0.78 },
        uImplosion: { value: 0 },
        uPulseWave: { value: 0 },
        uColorHot: { value: this.curHot.clone() },
        uColorMid: { value: this.curMid.clone() },
        uColorCorona: { value: this.curCorona.clone() },
        uRimLight: { value: this.curRim.clone() },
      },
      depthWrite: true,
      depthTest: true,
    });
    this.photosphereMesh = new THREE.Mesh(photoGeo, this.photosphereMat);
    this.photosphereMesh.name = 'StarPhotosphere';
    this.photosphereMesh.renderOrder = 1;
    this.group.add(this.photosphereMesh);

    // 2. Inner Volumetric Corona Shell (r = 5.4, BackSide additive, zero hard circular edge)
    const innerCoronaGeo = new THREE.IcosahedronGeometry(5.45, 5);
    this.innerCoronaMat = new THREE.ShaderMaterial({
      vertexShader: CORONA_SHELL_VERT,
      fragmentShader: CORONA_SHELL_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uSolarPower: { value: 0.78 },
        uImplosion: { value: 0 },
        uPulseWave: { value: 0 },
        uFalloffPower: { value: 3.15 },
        uNoiseScale: { value: 3.4 },
        uFlowSpeed: { value: 0.28 },
        uIntensity: { value: 0.76 },
        uColorHot: { value: this.curHot.clone() },
        uColorMid: { value: this.curMid.clone() },
        uColorCorona: { value: this.curCorona.clone() },
        uRimLight: { value: this.curRim.clone() },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
    });
    this.innerCoronaMesh = new THREE.Mesh(innerCoronaGeo, this.innerCoronaMat);
    this.innerCoronaMesh.name = 'StarInnerCorona';
    this.innerCoronaMesh.renderOrder = 2;
    this.group.add(this.innerCoronaMesh);

    // 3. Outer Volumetric Streamer Corona Shell (r = 7.6, BackSide additive)
    const outerCoronaGeo = new THREE.IcosahedronGeometry(7.65, 5);
    this.outerCoronaMat = new THREE.ShaderMaterial({
      vertexShader: CORONA_SHELL_VERT,
      fragmentShader: CORONA_SHELL_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uSolarPower: { value: 0.78 },
        uImplosion: { value: 0 },
        uPulseWave: { value: 0 },
        uFalloffPower: { value: 4.35 },
        uNoiseScale: { value: 2.2 },
        uFlowSpeed: { value: 0.19 },
        uIntensity: { value: 0.44 },
        uColorHot: { value: this.curHot.clone() },
        uColorMid: { value: this.curMid.clone() },
        uColorCorona: { value: this.curCorona.clone() },
        uRimLight: { value: this.curRim.clone() },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
    });
    this.outerCoronaMesh = new THREE.Mesh(outerCoronaGeo, this.outerCoronaMat);
    this.outerCoronaMesh.name = 'StarOuterCorona';
    this.outerCoronaMesh.renderOrder = 3;
    this.group.add(this.outerCoronaMesh);

    // 4. Six Erupting Magnetic Solar Prominence Loops (r = 4.1 -> 6.9)
    this.prominenceGroup = new THREE.Group();
    this.prominenceGroup.name = 'SolarProminences';
    this.buildProminences();
    this.group.add(this.prominenceGroup);

    // 5. Subtle Gravitational Lens / Equatorial Accretion Halo (r = 4.45 -> 8.85)
    const accretionGeo = new THREE.RingGeometry(4.45, 8.85, 144, 16);
    this.accretionMat = new THREE.ShaderMaterial({
      vertexShader: ACCRETION_VERT,
      fragmentShader: ACCRETION_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uSolarPower: { value: 0.78 },
        uImplosion: { value: 0 },
        uPulseWave: { value: 0 },
        uColorHot: { value: this.curHot.clone() },
        uColorMid: { value: this.curMid.clone() },
        uColorCorona: { value: this.curCorona.clone() },
        uRimLight: { value: this.curRim.clone() },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.accretionMesh = new THREE.Mesh(accretionGeo, this.accretionMat);
    this.accretionMesh.name = 'GravitationalAccretionHalo';
    // Orient near-equatorial with graceful Interstellar-like oblique tilt
    this.accretionMesh.rotation.set(Math.PI * 0.5 + 0.19, 0.14, 0.08);
    this.accretionMesh.renderOrder = 4;
    this.group.add(this.accretionMesh);
  }

  private buildProminences(): void {
    const loopConfigs = [
      { az: 0.25, el: 0.28, span: 0.58, peakR: 6.85, tubeR: 0.17, tilt: 0.35, phase: 0.0 },
      { az: 1.32, el: -0.22, span: 0.52, peakR: 6.35, tubeR: 0.15, tilt: -0.45, phase: 1.4 },
      { az: 2.38, el: 0.42, span: 0.62, peakR: 6.72, tubeR: 0.18, tilt: 0.55, phase: 2.7 },
      { az: 3.45, el: -0.35, span: 0.50, peakR: 6.15, tubeR: 0.14, tilt: -0.30, phase: 4.1 },
      { az: 4.52, el: 0.16, span: 0.60, peakR: 6.88, tubeR: 0.16, tilt: 0.65, phase: 5.3 },
      { az: 5.55, el: -0.14, span: 0.55, peakR: 6.45, tubeR: 0.15, tilt: -0.52, phase: 6.8 },
    ];

    for (let i = 0; i < loopConfigs.length; i++) {
      const cfg = loopConfigs[i];
      // Build local magnetic arch in XY plane spanning angle -span/2 .. +span/2, then orient in 3D
      const pts: THREE.Vector3[] = [];
      const segments = 12;
      const baseR = 4.02;
      for (let s = 0; s <= segments; s++) {
        const t = s / segments;
        const theta = (t - 0.5) * cfg.span;
        const archSin = Math.sin(t * Math.PI);
        const radius = baseR + (cfg.peakR - baseR) * Math.pow(archSin, 0.78);
        // Subtle S-twist for organic magnetic field lines
        const twistZ = Math.sin(t * Math.PI * 2.0) * 0.42 * archSin;
        pts.push(new THREE.Vector3(Math.cos(theta) * radius, Math.sin(theta) * radius, twistZ));
      }

      const curve = new THREE.CatmullRomCurve3(pts);
      const geometry = new THREE.TubeGeometry(curve, 56, cfg.tubeR, 10, false);

      // Taper radius near footpoints and slightly swell near crown shoulders
      const posAttr = geometry.attributes.position as THREE.BufferAttribute;
      const uvAttr = geometry.attributes.uv as THREE.BufferAttribute;
      const centerPt = new THREE.Vector3();
      const vert = new THREE.Vector3();
      const offset = new THREE.Vector3();
      for (let v = 0; v < posAttr.count; v++) {
        const u = Math.min(Math.max(uvAttr.getX(v), 0), 1);
        curve.getPointAt(u, centerPt);
        vert.fromBufferAttribute(posAttr, v);
        offset.subVectors(vert, centerPt);
        const taper = 0.55 + 0.65 * Math.sin(u * Math.PI);
        vert.copy(centerPt).addScaledVector(offset, taper);
        posAttr.setXYZ(v, vert.x, vert.y, vert.z);
      }
      geometry.computeVertexNormals();

      const material = new THREE.ShaderMaterial({
        vertexShader: PROMINENCE_VERT,
        fragmentShader: PROMINENCE_FRAG,
        uniforms: {
          uTime: { value: 0 },
          uSolarPower: { value: 0.78 },
          uImplosion: { value: 0 },
          uPulseWave: { value: 0 },
          uLoopPhase: { value: cfg.phase },
          uColorHot: { value: this.curHot.clone() },
          uColorMid: { value: this.curMid.clone() },
          uColorCorona: { value: this.curCorona.clone() },
          uRimLight: { value: this.curRim.clone() },
        },
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });

      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = `SolarProminence_${i}`;
      mesh.rotation.order = 'YXZ';
      mesh.rotation.set(cfg.el, cfg.az, cfg.tilt);
      mesh.renderOrder = 3;
      this.prominenceGroup.add(mesh);

      this.prominences.push({
        mesh,
        material,
        geometry,
        baseRotationSpeed: new THREE.Vector3(
          (i % 2 === 0 ? 1 : -1) * 0.014,
          0.028 + i * 0.004,
          (i % 2 === 0 ? -1 : 1) * 0.011
        ),
      });
    }
  }

  update(
    dt: number,
    elapsed: number,
    state: SimulationState,
    palette: AtmospherePalette,
    _camera: THREE.Camera
  ): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    const timeScale = Math.max(state.timeScale, 0.0);
    this.simTime += safeDt * timeScale;
    const t = dt > 0 ? this.simTime : elapsed;

    // Smooth palette color interpolation (snaps cleanly on first frame or deterministic seeks)
    this.tgtHot.set(palette.starCoreHot);
    this.tgtMid.set(palette.starCoreMid);
    this.tgtCorona.set(palette.starCorona);
    this.tgtRim.set(palette.rimLight);

    const lerpRate = !this.paletteInitialized || safeDt === 0 ? 1.0 : Math.min(1.0, safeDt * 5.0);
    this.curHot.lerp(this.tgtHot, lerpRate);
    this.curMid.lerp(this.tgtMid, lerpRate);
    this.curCorona.lerp(this.tgtCorona, lerpRate);
    this.curRim.lerp(this.tgtRim, lerpRate);
    this.paletteInitialized = true;

    const solarPower = state.solarPower;
    const implosion = state.implosion;
    const pulseWave = state.pulseWave;

    // Update Photosphere
    const pU = this.photosphereMat.uniforms;
    pU.uTime.value = t;
    pU.uSolarPower.value = solarPower;
    pU.uImplosion.value = implosion;
    pU.uPulseWave.value = pulseWave;
    pU.uColorHot.value.copy(this.curHot);
    pU.uColorMid.value.copy(this.curMid);
    pU.uColorCorona.value.copy(this.curCorona);
    pU.uRimLight.value.copy(this.curRim);

    // Subtle majestic differential rotation
    this.photosphereMesh.rotation.y = t * 0.065;
    this.photosphereMesh.rotation.x = Math.sin(t * 0.04) * 0.08;

    // Update Inner & Outer Corona Shells
    const coronaMats = [this.innerCoronaMat, this.outerCoronaMat];
    for (let i = 0; i < coronaMats.length; i++) {
      const u = coronaMats[i].uniforms;
      u.uTime.value = t;
      u.uSolarPower.value = solarPower;
      u.uImplosion.value = implosion;
      u.uPulseWave.value = pulseWave;
      u.uColorHot.value.copy(this.curHot);
      u.uColorMid.value.copy(this.curMid);
      u.uColorCorona.value.copy(this.curCorona);
      u.uRimLight.value.copy(this.curRim);
    }
    this.innerCoronaMesh.rotation.y = -t * 0.045;
    this.outerCoronaMesh.rotation.y = t * 0.028;
    this.outerCoronaMesh.rotation.z = Math.sin(t * 0.05) * 0.1;

    // Update Solar Prominence Loops
    this.prominenceGroup.rotation.y = t * 0.055;
    for (let i = 0; i < this.prominences.length; i++) {
      const entry = this.prominences[i];
      const u = entry.material.uniforms;
      u.uTime.value = t;
      u.uSolarPower.value = solarPower;
      u.uImplosion.value = implosion;
      u.uPulseWave.value = pulseWave;
      u.uColorHot.value.copy(this.curHot);
      u.uColorMid.value.copy(this.curMid);
      u.uColorCorona.value.copy(this.curCorona);
      u.uRimLight.value.copy(this.curRim);
    }

    // Update Gravitational Lens / Equatorial Accretion Halo
    const aU = this.accretionMat.uniforms;
    aU.uTime.value = t;
    aU.uSolarPower.value = solarPower;
    aU.uImplosion.value = implosion;
    aU.uPulseWave.value = pulseWave;
    aU.uColorHot.value.copy(this.curHot);
    aU.uColorMid.value.copy(this.curMid);
    aU.uColorCorona.value.copy(this.curCorona);
    aU.uRimLight.value.copy(this.curRim);
    this.accretionMesh.rotation.z = 0.08 + Math.sin(t * 0.12) * 0.04;
  }

  dispose(): void {
    this.photosphereMesh.geometry.dispose();
    this.photosphereMat.dispose();
    this.innerCoronaMesh.geometry.dispose();
    this.innerCoronaMat.dispose();
    this.outerCoronaMesh.geometry.dispose();
    this.outerCoronaMat.dispose();
    this.accretionMesh.geometry.dispose();
    this.accretionMat.dispose();

    for (let i = 0; i < this.prominences.length; i++) {
      this.prominences[i].geometry.dispose();
      this.prominences[i].material.dispose();
    }
    this.prominences.length = 0;
  }
}
