import * as THREE from 'three';

export interface RoadShaderUniforms {
  uTime: { value: number };
  uWetness: { value: number };
  uRainIntensity: { value: number };
  uNeonIntensity: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uSunColor: { value: THREE.Color };
  uSkyHorizon: { value: THREE.Color };
  uSkyZenith: { value: THREE.Color };
  uLightning: { value: number };
}

export interface RoadMaterialBundle {
  material: THREE.MeshStandardMaterial;
  uniforms: RoadShaderUniforms;
}

export interface OceanMaterialBundle {
  material: THREE.ShaderMaterial;
  uniforms: {
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uZenithColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uFogColor: { value: THREE.Color };
    uFogDensity: { value: number };
    uNightFactor: { value: number };
    uNeonIntensity: { value: number };
    uLightning: { value: number };
    uWaveStrength: { value: number };
  };
}

export interface TerrainMaterialBundle {
  material: THREE.MeshStandardMaterial;
  uniforms: {
    uWetness: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uNightFactor: { value: number };
  };
}

/**
 * AAA Wet-Asphalt & Neon-Puddle PBR Road Material (MeshStandardMaterial + onBeforeCompile)
 * - Inherits real Three.js PCFSoftShadowMap car/tree/bridge shadows, PMREM envMap reflections, and FogExp2
 * - Multi-scale procedural micro-asphalt aggregate normal perturbation
 * - Realistic dual worn tire tracks + apex drift rubber marks
 * - Biome-authentic markings: double yellow Touge lines, glowing dashed Wangan lanes + reflective blue cat's-eye studs,
 *   Festival racing edge glow, red/white FIA apex kerbs, bridge expansion joints
 * - Dynamic wetness & mirror puddles with animated concentric raindrop ripples + grazing neon light ribbons
 */
export function createRoadMaterial(): RoadMaterialBundle {
  const uniforms: RoadShaderUniforms = {
    uTime: { value: 0 },
    uWetness: { value: 0.22 },
    uRainIntensity: { value: 0.0 },
    uNeonIntensity: { value: 0.95 },
    uSunDir: { value: new THREE.Vector3(-0.55, 0.16, -0.82) },
    uSunColor: { value: new THREE.Color('#ff9b5e') },
    uSkyHorizon: { value: new THREE.Color('#ff704e') },
    uSkyZenith: { value: new THREE.Color('#161b46') },
    uLightning: { value: 0.0 },
  };

  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#282b33'),
    roughness: 0.85,
    metalness: 0.06,
    envMapIntensity: 1.12,
  });

  material.customProgramCacheKey = () => 'horizon_vi_road_pbr_v1';

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        attribute vec4 aRoadMeta; // x = width(m), y = biomeCode(0..3), z = kerb(0..1), w = isBridge(0..1)
        varying vec3 vRoadWorldPos;
        varying vec2 vRoadUv;
        varying vec4 vRoadMeta;
        varying vec3 vRoadWorldNormal;
        `
      )
      .replace(
        '#include <worldpos_vertex>',
        /* glsl */ `
        #include <worldpos_vertex>
        vec4 roadWp = modelMatrix * vec4(transformed, 1.0);
        vRoadWorldPos = roadWp.xyz;
        vRoadUv = uv;
        vRoadMeta = aRoadMeta;
        vRoadWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform float uTime;
        uniform float uWetness;
        uniform float uRainIntensity;
        uniform float uNeonIntensity;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyHorizon;
        uniform vec3 uSkyZenith;
        uniform float uLightning;

        varying vec3 vRoadWorldPos;
        varying vec2 vRoadUv;
        varying vec4 vRoadMeta;
        varying vec3 vRoadWorldNormal;

        float rHash(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float rNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(rHash(i), rHash(i + vec2(1.0, 0.0)), u.x),
            mix(rHash(i + vec2(0.0, 1.0)), rHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float rFbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 3; i++) {
            v += a * rNoise(p);
            p = p * 2.07 + vec2(7.3, 13.1);
            a *= 0.5;
          }
          return v;
        }

        // Fine crisp animated concentric raindrop ripples in road puddles (subtle real-world scale!)
        vec2 rainRippleGrad(vec2 wp, float t) {
          vec2 uvR = wp * 2.35;
          vec2 cell = floor(uvR);
          vec2 local = fract(uvR) - 0.5;
          float rnd = rHash(cell);
          float phase = fract(t * (1.45 + rnd * 0.85) + rnd * 7.13);
          vec2 center = (vec2(rHash(cell + 3.1), rHash(cell + 9.7)) - 0.5) * 0.36;
          vec2 diff = local - center;
          float d = length(diff) + 1e-4;
          float ring = sin(d * 28.0 - phase * 16.0) * exp(-d * 9.5) * (1.0 - phase) * smoothstep(0.02, 0.14, phase);
          return (diff / d) * ring;
        }
        `
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        #include <map_fragment>
        float rWidth = max(vRoadMeta.x, 12.0);
        float rBiome = vRoadMeta.y;     // 0=festival, 1=wangan, 2=hakone, 3=kyoto
        float rKerb = vRoadMeta.z;      // 0..1 curve apex kerb strength
        float rBridge = vRoadMeta.w;    // 0..1 elevated Wangan bridge deck

        float uLat = vRoadUv.x; // 0..1 across width
        float distM = vRoadUv.y; // meters along road
        float latM = (uLat - 0.5) * rWidth;
        float absLatM = abs(latM);
        float halfW = rWidth * 0.5;

        // Multi-scale procedural micro-asphalt aggregate & macro tar variation
        float macroWear = rFbm(vRoadWorldPos.xz * 0.055);
        float medGrain = rNoise(vRoadWorldPos.xz * 1.45);
        float fineGrain = rNoise(vRoadWorldPos.xz * 7.5);
        float microSparkle = rNoise(vRoadWorldPos.xz * 22.0);

        // Dual worn tire tracks in left & right lanes
        float laneCenter = abs(absLatM - rWidth * 0.235);
        float rutA = exp(-pow((laneCenter - 0.88) * 1.65, 2.0));
        float rutB = exp(-pow((laneCenter + 0.88) * 1.65, 2.0));
        float tireTrack = clamp((rutA + rutB) * 0.82, 0.0, 1.0);

        // Dark Japanese high-grip asphalt base
        vec3 asphaltCol = mix(vec3(0.082, 0.088, 0.102), vec3(0.135, 0.142, 0.160), macroWear);
        asphaltCol *= (0.86 + 0.24 * medGrain + 0.10 * fineGrain);
        // Slightly darker glossy rubber polish in tire tracks + extra drift rubber near Hakone hairpins
        asphaltCol = mix(asphaltCol, asphaltCol * 0.72, tireTrack * 0.65);
        if (rKerb > 0.35) {
          float driftRubber = smoothstep(0.35, 0.85, rKerb) * exp(-pow((absLatM - halfW * 0.45) * 0.45, 2.0));
          asphaltCol = mix(asphaltCol, vec3(0.032, 0.034, 0.038), driftRubber * 0.52);
        }

        // Bridge expansion joints every 28m on Wangan Bridge
        float expansionJoint = 0.0;
        if (rBridge > 0.45) {
          float jointMod = abs(fract(distM / 28.0) - 0.5) * 28.0;
          expansionJoint = 1.0 - smoothstep(0.08, 0.24, jointMod);
          asphaltCol = mix(asphaltCol, vec3(0.24, 0.26, 0.29), expansionJoint * 0.65);
        }

        // Road Markings (crisp anti-aliased lines)
        vec3 paintCol = asphaltCol;
        float paintMask = 0.0;
        vec3 roadEmissive = vec3(0.0);

        // Edge white solid shoulder lines
        float edgeLineDist = abs(absLatM - (halfW - 0.95));
        float edgeLine = (1.0 - smoothstep(0.07, 0.14, edgeLineDist)) * (1.0 - smoothstep(halfW - 0.6, halfW, absLatM));
        paintCol = mix(paintCol, vec3(0.86, 0.88, 0.92), edgeLine * 0.92);
        paintMask = max(paintMask, edgeLine);

        // Centerline & lane styling per biome
        if (rBiome > 1.5) {
          // Hakone Touge & Kyoto Valley: Iconic Japanese Double Yellow / Amber No-Pass Centerlines
          float dblA = 1.0 - smoothstep(0.06, 0.12, abs(absLatM - 0.16));
          paintCol = mix(paintCol, vec3(0.95, 0.68, 0.12), dblA * 0.94);
          paintMask = max(paintMask, dblA);
        } else if (rBiome > 0.5) {
          // Shuto Wangan Expressway: Crisp dashed white multi-lane lines + glowing cyan/blue cat's-eye studs!
          float dash = step(0.42, fract(distM / 12.0));
          float centerDash = (1.0 - smoothstep(0.06, 0.13, absLatM)) * dash;
          float laneDash = (1.0 - smoothstep(0.05, 0.11, abs(absLatM - rWidth * 0.25))) * dash;
          float wLines = max(centerDash, laneDash * 0.85);
          paintCol = mix(paintCol, vec3(0.92, 0.95, 1.0), wLines * 0.92);
          paintMask = max(paintMask, wLines);

          // Glowing reflective blue/cyan Japanese expressway cat's-eye road studs every 12m
          float studZ = abs(fract(distM / 12.0) - 0.5) * 12.0;
          float studCenter = (1.0 - smoothstep(0.08, 0.22, studZ)) * (1.0 - smoothstep(0.08, 0.22, absLatM));
          float studEdge = (1.0 - smoothstep(0.08, 0.22, studZ)) * (1.0 - smoothstep(0.10, 0.24, abs(absLatM - (halfW - 0.65))));
          roadEmissive += vec3(0.08, 0.82, 1.65) * studCenter * (0.65 + uNeonIntensity * 1.15);
          roadEmissive += vec3(0.95, 0.35, 0.95) * studEdge * (0.45 + uNeonIntensity * 0.95);
        } else {
          // Horizon Festival Boulevard: Racing dashed white + sleek subtle cyan/magenta edge LED strip!
          float dash = step(0.38, fract(distM / 10.0));
          float cLine = (1.0 - smoothstep(0.07, 0.14, absLatM)) * dash;
          paintCol = mix(paintCol, vec3(0.94, 0.96, 1.0), cLine * 0.9);
          paintMask = max(paintMask, cLine);

          float ledEdge = 1.0 - smoothstep(0.05, 0.14, abs(absLatM - (halfW - 0.45)));
          float pulse = 0.72 + 0.28 * sin(distM * 0.25 - uTime * 3.2);
          vec3 festAccent = mix(vec3(0.08, 0.92, 1.35), vec3(1.35, 0.18, 0.78), step(0.0, latM));
          roadEmissive += festAccent * ledEdge * pulse * (0.38 + uNeonIntensity * 0.82);
        }

        // Red-and-white FIA racing apex kerbs on sharp hairpins & outer shoulder lips
        float kerbZone = smoothstep(halfW - 0.72, halfW - 0.52, absLatM);
        float kerbActive = clamp(rKerb + rBridge * 0.35, 0.0, 1.0);
        if (kerbZone > 0.01 && kerbActive > 0.22) {
          float stripe = step(0.5, fract((distM + latM * 0.35) / 2.4));
          vec3 kerbCol = mix(vec3(0.86, 0.11, 0.18), vec3(0.93, 0.94, 0.96), stripe);
          // On bridges use high-vis amber/dark hazard curbs instead of FIA red/white
          if (rBridge > 0.5) {
            kerbCol = mix(vec3(0.22, 0.24, 0.28), vec3(0.92, 0.62, 0.12), stripe);
          }
          float kBlend = kerbZone * smoothstep(0.22, 0.55, kerbActive);
          paintCol = mix(paintCol, kerbCol, kBlend);
          paintMask = max(paintMask, kBlend * 0.85);
        }

        // Dynamic Wetness & Mirror Puddle Mask (accumulates naturally in tire ruts & asphalt depressions)
        float puddleNoise = rFbm(vRoadWorldPos.xz * 0.065 + vec2(4.2, -9.1));
        float puddleDetail = rNoise(vRoadWorldPos.xz * 0.28);
        float puddleMask = smoothstep(0.46 - uWetness * 0.22, 0.65 - uWetness * 0.12, puddleNoise * 0.82 + puddleDetail * 0.18 + tireTrack * 0.14);
        puddleMask *= smoothstep(0.08, 0.65, uWetness) * (1.0 - kerbZone * 0.78);
        float wetFilm = uWetness;

        // Wet asphalt turns rich, deep obsidian charcoal like real rain-drenched Tokyo tarmac!
        float darken = mix(1.0, 0.34, wetFilm * 0.82 + puddleMask * 0.32);
        diffuseColor.rgb = paintCol * darken;

        // Compute world-space micro-asphalt + fine delicate concentric puddle ripple perturbation
        float bumpAmp = mix(0.10, 0.018, puddleMask);
        float bx = (rNoise(vRoadWorldPos.xz * 5.2 + vec2(0.15, 0.0)) - rNoise(vRoadWorldPos.xz * 5.2 - vec2(0.15, 0.0))) * bumpAmp;
        float bz = (rNoise(vRoadWorldPos.xz * 5.2 + vec2(0.0, 0.15)) - rNoise(vRoadWorldPos.xz * 5.2 - vec2(0.0, 0.15))) * bumpAmp;

        if (uRainIntensity > 0.04 && puddleMask > 0.12) {
          vec2 rip1 = rainRippleGrad(vRoadWorldPos.xz, uTime);
          vec2 rip2 = rainRippleGrad(vRoadWorldPos.xz * 1.55 + vec2(17.3, -8.4), uTime * 1.24 + 0.42);
          vec2 rip = (rip1 + rip2 * 0.6) * uRainIntensity * puddleMask * 0.055;
          bx += rip.x;
          bz += rip.y;
        }
        vec3 roadBumpWorld = vec3(bx, 0.0, bz);

        // Roughness & Metalness modulation — mirror-glossy obsidian puddles (0.045) vs gritty wet tarmac (0.20)
        float dryRough = mix(0.84, 0.64, tireTrack * 0.6 + paintMask * 0.35);
        dryRough += (microSparkle - 0.5) * 0.09;
        float wetRough = mix(dryRough, 0.20, wetFilm * 0.88);
        float roadRough = clamp(mix(wetRough, 0.045, puddleMask), 0.04, 0.96);
        float roadMetal = clamp(mix(0.04, 0.16, puddleMask * wetFilm) + expansionJoint * 0.45, 0.04, 0.55);

        // Photorealistic PS5 Grazing-Angle Fresnel Reflections (deep obsidian base + crisp light-pole ribbons!)
        vec3 viewDirW = normalize(cameraPosition - vRoadWorldPos);
        vec3 wetNormW = normalize(vRoadWorldNormal + roadBumpWorld * 1.35);
        float ndotv = clamp(dot(wetNormW, viewDirW), 0.0, 1.0);
        // Tight Schlick Fresnel: keeps tarmac deep dark charcoal near car, mirrors sky & poles down the road!
        float fresnel = pow(1.0 - ndotv, 5.0);

        if (wetFilm > 0.04) {
          vec3 reflDir = reflect(-viewDirW, wetNormW);
          float reflUp = clamp(reflDir.y, 0.0, 1.0);
          vec3 skyRefl = mix(uSkyHorizon * 0.62, uSkyZenith * 0.85, pow(reflUp, 0.52));
          float sunRefl = pow(max(dot(reflDir, normalize(uSunDir)), 0.0), mix(44.0, 180.0, puddleMask));
          skyRefl += uSunColor * sunRefl * (0.65 + puddleMask * 1.35);

          // Crisp narrow roadside light-pole / lantern specular columns (NOT uniform cotton-candy washes!)
          float poleSpacing = rBiome > 2.5 ? 24.0 : 38.0;
          float polePulse = pow(max(0.0, cos(distM * (6.28318 / poleSpacing))), 14.0);
          float lateralEdge = smoothstep(0.32, 0.94, abs(uLat - 0.5) * 2.0);
          float centerGlint = exp(-pow((uLat - 0.5) * 7.5, 2.0)) * polePulse * 0.45;
          float lampColumn = (polePulse * lateralEdge + centerGlint) * (0.35 + 0.65 * puddleMask);

          // Crisp asphalt sparkle breakup along reflected light streaks
          float microBreak = 0.65 + 0.35 * sin(distM * 1.9 + vRoadWorldPos.x * 0.7 + roadBumpWorld.x * 24.0);

          vec3 lightTint = vec3(0.62, 0.86, 1.15); // crisp cool highway LED
          if (rBiome > 2.5) {
            // Kyoto: warm amber Chochin paper-lantern edge pools on wet dark tarmac
            lightTint = vec3(1.12, 0.52, 0.14);
          } else if (rBiome > 1.5) {
            // Hakone: sleek cool steel-blue moonlight reflection in mountain rain/typhoon (ZERO hot-pink wash!)
            lightTint = vec3(0.42, 0.64, 0.92);
            lampColumn *= 0.22;
          } else if (rBiome > 0.5) {
            // Wangan: crisp cool expressway LEDs + occasional subtle bridge pylon cyan/magenta accent
            float pylonAccent = smoothstep(0.65, 0.98, sin(distM * 0.045));
            lightTint = mix(vec3(0.62, 0.88, 1.18), mix(vec3(0.08, 0.85, 1.2), vec3(1.1, 0.18, 0.65), step(0.0, latM)), pylonAccent * 0.55);
          } else {
            // Festival: crisp architectural stadium white-cyan & subtle magenta edge reflections
            lightTint = mix(vec3(0.75, 0.92, 1.15), vec3(1.05, 0.28, 0.72), lateralEdge * 0.45);
          }

          float reflStrength = wetFilm * (0.07 + 0.48 * puddleMask) * (0.06 + 0.94 * fresnel);
          roadEmissive += skyRefl * reflStrength * 0.48;
          roadEmissive += lightTint * lampColumn * microBreak * wetFilm * (0.12 + 0.88 * fresnel) * uNeonIntensity * 0.44;
          roadEmissive += vec3(0.48, 0.78, 1.25) * uLightning * reflStrength * 0.72;
        }
        `
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
        #include <roughnessmap_fragment>
        roughnessFactor = roadRough;
        `
      )
      .replace(
        '#include <metalnessmap_fragment>',
        /* glsl */ `
        #include <metalnessmap_fragment>
        metalnessFactor = roadMetal;
        `
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
        #include <normal_fragment_maps>
        vec3 roadBumpView = (viewMatrix * vec4(roadBumpWorld, 0.0)).xyz;
        normal = normalize(normal + roadBumpView);
        `
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `
        #include <emissivemap_fragment>
        totalEmissiveRadiance += roadEmissive;
        `
      );
  };

  return { material, uniforms };
}

const OCEAN_VERT = /* glsl */ `
uniform float uTime;
uniform float uWaveStrength;

varying vec3 vWorldPos;
varying float vWaveHeight;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  // Subtle real vertical swell displacement so shoreline & bridge piers feel alive
  float swell =
    sin(wp.x * 0.022 + uTime * 1.15) * 0.24 +
    cos(wp.z * 0.019 - uTime * 0.92 + wp.x * 0.008) * 0.20 +
    sin((wp.x - wp.z) * 0.045 + uTime * 1.65) * 0.09;
  wp.y += swell * uWaveStrength;
  vWorldPos = wp.xyz;
  vWaveHeight = swell;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const OCEAN_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uZenithColor;
uniform vec3 uHorizonColor;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uNightFactor;
uniform float uNeonIntensity;
uniform float uLightning;
uniform float uWaveStrength;

varying vec3 vWorldPos;
varying float vWaveHeight;

vec3 computeWaveNormal(vec2 p, float t) {
  float dx = 0.0;
  float dz = 0.0;

  // 5 multi-scale directional wave octaves for crisp glittering ocean normals
  float p1 = p.x * 0.048 + p.y * 0.022 + t * 1.35;
  dx += cos(p1) * 0.048 * 0.55;
  dz += cos(p1) * 0.022 * 0.55;

  float p2 = -p.x * 0.036 + p.y * 0.062 - t * 1.12;
  dx += -cos(p2) * 0.036 * 0.48;
  dz += cos(p2) * 0.062 * 0.48;

  float p3 = p.x * 0.14 - p.y * 0.11 + t * 2.15;
  dx += cos(p3) * 0.14 * 0.19;
  dz += -cos(p3) * 0.11 * 0.19;

  float p4 = p.x * 0.31 + p.y * 0.27 - t * 2.95;
  dx += cos(p4) * 0.31 * 0.09;
  dz += cos(p4) * 0.27 * 0.09;

  float p5 = -p.x * 0.62 + p.y * 0.48 + t * 3.7;
  dx += -cos(p5) * 0.62 * 0.045;
  dz += cos(p5) * 0.48 * 0.045;

  return normalize(vec3(-dx * uWaveStrength, 1.0, -dz * uWaveStrength));
}

void main() {
  vec3 viewVec = cameraPosition - vWorldPos;
  float dist = length(viewVec);
  vec3 V = viewVec / max(dist, 0.001);

  // Fade finest ripples gently with distance to eliminate aliasing sparkle
  float distAtten = 1.0 - smoothstep(180.0, 1500.0, dist);
  vec3 N = normalize(mix(vec3(0.0, 1.0, 0.0), computeWaveNormal(vWorldPos.xz, uTime), 0.35 + 0.65 * distAtten));

  float ndotv = clamp(dot(N, V), 0.0, 1.0);
  float fresnel = 0.04 + 0.96 * pow(1.0 - ndotv, 4.6);

  // Reflected atmospheric sky color
  vec3 R = reflect(-V, N);
  float rUp = clamp(R.y, 0.0, 1.0);
  vec3 skyRefl = mix(uHorizonColor, uZenithColor, pow(rUp, 0.48));

  // Deep Tokyo / Sagami Bay water tint (rich emerald-teal at day, deep sapphire-indigo at dusk/night)
  vec3 dayDeep = vec3(0.025, 0.155, 0.245);
  vec3 nightDeep = vec3(0.012, 0.032, 0.075);
  vec3 deepCol = mix(dayDeep, nightDeep, uNightFactor);
  vec3 shallowTint = mix(vec3(0.04, 0.34, 0.42), vec3(0.02, 0.09, 0.18), uNightFactor);
  vec3 waterBody = mix(deepCol, shallowTint, clamp(vWaveHeight * 0.5 + 0.35, 0.0, 1.0));

  vec3 col = mix(waterBody, skyRefl, clamp(fresnel * 0.94, 0.08, 0.95));

  // Blazing sun / moon specular glitter ribbon across Tokyo Bay
  vec3 L = normalize(uSunDir);
  vec3 H = normalize(L + V);
  float ndoth = max(dot(N, H), 0.0);
  float sunGlintTight = pow(ndoth, 340.0) * 3.4;
  float sunGlintBroad = pow(ndoth, 34.0) * 0.45;
  col += uSunColor * (sunGlintTight + sunGlintBroad) * mix(1.0, 0.45, uNightFactor);

  // Sleek Tokyo Bay city-light reflections shimmering delicately across deep sapphire swells
  float skylineMask = smoothstep(580.0, 1480.0, vWorldPos.x) * smoothstep(920.0, -450.0, vWorldPos.z);
  float glintA = pow(max(0.0, sin(vWorldPos.z * 0.075 + N.x * 22.0 + uTime * 1.1)), 12.0);
  float glintB = pow(max(0.0, cos(vWorldPos.z * 0.048 - N.z * 18.0 - uTime * 0.8)), 14.0);
  float glintGold = pow(max(0.0, sin(vWorldPos.z * 0.11 + N.x * 16.0)), 16.0);
  vec3 neonWater =
    vec3(0.18, 0.78, 1.15) * glintA * 0.55 +
    vec3(1.15, 0.26, 0.58) * glintB * 0.35 +
    vec3(1.25, 0.78, 0.32) * glintGold * 0.65;
  col += neonWater * skylineMask * uNeonIntensity * (0.14 + 0.86 * fresnel) * 0.42;

  // Subtle white crest foam on high swells during typhoon/wind
  float foam = smoothstep(0.32, 0.52, vWaveHeight + N.x * 0.3) * smoothstep(0.8, 1.6, uWaveStrength);
  col = mix(col, vec3(0.75, 0.88, 0.98), foam * 0.35);

  // Typhoon lightning water flash
  col += vec3(0.55, 0.88, 1.35) * uLightning * (0.18 + 0.45 * fresnel);

  // Exponential distance fog matching scene.fog seamlessly
  float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
  col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

  gl_FragColor = vec4(col, 1.0);
}
`;

/**
 * Animated Tokyo / Sagami Bay Ocean Water Material
 */
export function createOceanWaterMaterial(): OceanMaterialBundle {
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(-0.55, 0.16, -0.82) },
    uSunColor: { value: new THREE.Color('#ff9b5e') },
    uZenithColor: { value: new THREE.Color('#161b46') },
    uHorizonColor: { value: new THREE.Color('#ff704e') },
    uFogColor: { value: new THREE.Color('#c85c6b') },
    uFogDensity: { value: 0.00052 },
    uNightFactor: { value: 0.32 },
    uNeonIntensity: { value: 0.95 },
    uLightning: { value: 0.0 },
    uWaveStrength: { value: 1.0 },
  };

  const material = new THREE.ShaderMaterial({
    vertexShader: OCEAN_VERT,
    fragmentShader: OCEAN_FRAG,
    uniforms,
    fog: false,
  });

  return { material, uniforms };
}

/**
 * Rich Biome-Splatted Japanese Landscape Terrain Material (MeshStandardMaterial + onBeforeCompile)
 * - Blends coastal basalt sand, lush emerald grass/moss, autumn maple hillsides,
 *   stratified volcanic cliff faces on steep slopes, and snowy alpine ridges!
 * - Receives real shadows & fog seamlessly!
 */
export function createTerrainMaterial(): TerrainMaterialBundle {
  const uniforms = {
    uWetness: { value: 0.22 },
    uSunDir: { value: new THREE.Vector3(-0.55, 0.16, -0.82) },
    uSunColor: { value: new THREE.Color('#ff9b5e') },
    uNightFactor: { value: 0.32 },
  };

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
    envMapIntensity: 1.05,
  });

  material.customProgramCacheKey = () => 'horizon_vi_terrain_pbr_v1';

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vTerrWorldPos;
        varying vec3 vTerrWorldNormal;
        `
      )
      .replace(
        '#include <worldpos_vertex>',
        /* glsl */ `
        #include <worldpos_vertex>
        vec4 terrWp = modelMatrix * vec4(transformed, 1.0);
        vTerrWorldPos = terrWp.xyz;
        vTerrWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform float uWetness;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uNightFactor;
        varying vec3 vTerrWorldPos;
        varying vec3 vTerrWorldNormal;

        float tHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }

        float tNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(tHash(i), tHash(i + vec2(1.0, 0.0)), u.x),
            mix(tHash(i + vec2(0.0, 1.0)), tHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        `
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        // Rich multi-scale Japanese landscape splatting (meadow grass, clover, forest humus, weathered basalt cliffs & snow)
        float detailMacro = tNoise(vTerrWorldPos.xz * 0.0085);
        float detailBroad = tNoise(vTerrWorldPos.xz * 0.032);
        float detailMed = tNoise(vTerrWorldPos.xz * 0.15);
        float detailFine = tNoise(vTerrWorldPos.xz * 0.78);
        float h = vTerrWorldPos.y;
        float slope = 1.0 - clamp(vTerrWorldNormal.y, 0.0, 1.0);

        // Break up flat greens with natural golden wild-grass & mossy earth patches!
        vec3 warmMeadow = vec3(0.32, 0.36, 0.15);
        vec3 forestMoss = vec3(0.14, 0.25, 0.14);
        vec3 baseBiome = mix(diffuseColor.rgb, warmMeadow, smoothstep(0.55, 0.88, detailMacro) * 0.38);
        baseBiome = mix(baseBiome, forestMoss, smoothstep(0.58, 0.92, 1.0 - detailMacro) * 0.30);

        // Organic micro-grain & wild grass variation (never flat billiard green, never crushed black!)
        vec3 groundCol = baseBiome * (0.86 + 0.24 * detailBroad + 0.14 * detailMed + 0.08 * detailFine);

        // Stratified weathered Japanese volcanic basalt rock on steep cliffs & mountain cuts
        float strata = sin(h * 0.95 + detailBroad * 5.2) * 0.5 + 0.5;
        vec3 rockCol = mix(vec3(0.22, 0.23, 0.27), vec3(0.38, 0.37, 0.41), strata * 0.62 + detailMed * 0.38);
        // Dust upper rock ledges with moss
        rockCol = mix(rockCol, vec3(0.20, 0.30, 0.20), smoothstep(0.55, 0.85, detailBroad) * (1.0 - slope) * 0.45);
        float cliffMask = smoothstep(0.16, 0.40, slope);
        groundCol = mix(groundCol, rockCol, cliffMask);

        // Wet coastal basalt / dark sand near bay shoreline
        float shoreMask = 1.0 - smoothstep(0.5, 4.4, h);
        vec3 shoreCol = mix(vec3(0.24, 0.23, 0.21), vec3(0.39, 0.36, 0.31), detailMed);
        groundCol = mix(groundCol, shoreCol, shoreMask * 0.82);

        // Alpine snow blanket on highest ridges (> 96m) modulated by slope & noise
        float snowHeight = 96.0 + (detailBroad - 0.5) * 28.0;
        float snowMask = smoothstep(snowHeight, snowHeight + 34.0, h) * (1.0 - smoothstep(0.38, 0.65, slope));
        vec3 snowCol = mix(vec3(0.86, 0.90, 0.98), vec3(1.0, 0.88, 0.82), (1.0 - uNightFactor) * 0.35);
        groundCol = mix(groundCol, snowCol, snowMask);

        // Slight wet darkening during rain (keeping hillsides legible, never black!)
        groundCol *= mix(1.0, 0.80, uWetness * (1.0 - snowMask * 0.8));
        diffuseColor.rgb = groundCol;
        float terrRough = mix(0.93, 0.52, uWetness * 0.65 + shoreMask * 0.22);
        terrRough = mix(terrRough, 0.55, snowMask);
        `
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
        #include <roughnessmap_fragment>
        roughnessFactor = terrRough;
        `
      );
  };

  return { material, uniforms };
}
