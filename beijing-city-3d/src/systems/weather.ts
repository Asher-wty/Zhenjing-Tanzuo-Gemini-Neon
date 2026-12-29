import * as THREE from 'three';
import type { Season, UpdateState, WeatherType } from '../core/types';

export interface WeatherSystem {
  group: THREE.Group;
  setWeather(weather: WeatherType): void;
  setSeason(season: Season): void;
  getSnowAmount(): number;
  update(state: UpdateState, camera: THREE.PerspectiveCamera): number;
  dispose(): void;
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

// ---------------------------------------------------------------------------
// GPU-Animated Wind-Slanted Rain Streaks (9,000 crisp streaks, zero CPU loop)
// ---------------------------------------------------------------------------

const RAIN_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aAnchor;
  attribute float aSpeed;
  attribute float aEnd; // 0.0 = top of streak, 1.0 = bottom of streak

  uniform float uTime;
  uniform vec3 uCameraPos;
  uniform vec3 uBoxSize;
  uniform vec3 uWind;
  uniform float uStreakLen;

  varying float vEnd;
  varying float vFade;

  void main() {
    vec3 drift = vec3(
      uWind.x * uTime * aSpeed,
      -aSpeed * 145.0 * uTime,
      uWind.z * uTime * aSpeed
    );
    vec3 rel = mod(aAnchor + drift - uCameraPos, uBoxSize) - uBoxSize * 0.5;
    vec3 worldPos = uCameraPos + rel;

    // Extrude downward along velocity vector to form crisp wind-slanted rain streak
    vec3 velDir = normalize(vec3(uWind.x, -145.0, uWind.z));
    worldPos += velDir * (aEnd * uStreakLen * (0.75 + 0.5 * aSpeed));

    // Smooth fade at top/bottom of volume and near ground
    float boxFadeX = 1.0 - smoothstep(uBoxSize.x * 0.38, uBoxSize.x * 0.5, abs(rel.x));
    float boxFadeZ = 1.0 - smoothstep(uBoxSize.z * 0.38, uBoxSize.z * 0.5, abs(rel.z));
    float groundFade = smoothstep(-2.0, 6.0, worldPos.y);
    float dist = length(worldPos - uCameraPos);
    float nearFade = smoothstep(5.0, 18.0, dist);

    vEnd = aEnd;
    vFade = boxFadeX * boxFadeZ * groundFade * nearFade;

    gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
  }
`;

const RAIN_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;

  varying float vEnd;
  varying float vFade;

  void main() {
    float tipFade = smoothstep(0.0, 0.35, vEnd) * (1.0 - smoothstep(0.85, 1.0, vEnd) * 0.35);
    float alpha = uOpacity * vFade * tipFade;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

// ---------------------------------------------------------------------------
// GPU-Animated Swirling Imperial Snowflakes (9,000 flakes, zero CPU loop)
// ---------------------------------------------------------------------------

const SNOW_VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;

  uniform float uTime;
  uniform vec3 uCameraPos;
  uniform vec3 uBoxSize;
  uniform float uPixelRatio;

  varying float vFade;

  void main() {
    float t = uTime;
    vec3 drift = vec3(
      sin(t * 0.65 + aPhase) * 9.5 + t * 5.2,
      -aSpeed * 22.0 * t,
      cos(t * 0.55 + aPhase * 1.37) * 8.5 + t * 2.8
    );
    vec3 rel = mod(position + drift - uCameraPos, uBoxSize) - uBoxSize * 0.5;
    vec3 worldPos = uCameraPos + rel;

    float boxFadeX = 1.0 - smoothstep(uBoxSize.x * 0.36, uBoxSize.x * 0.5, abs(rel.x));
    float boxFadeZ = 1.0 - smoothstep(uBoxSize.z * 0.36, uBoxSize.z * 0.5, abs(rel.z));
    float groundFade = smoothstep(-2.0, 4.0, worldPos.y);

    vec4 mvPos = viewMatrix * vec4(worldPos, 1.0);
    float dist = max(1.0, -mvPos.z);
    float nearFade = smoothstep(4.0, 14.0, dist);
    vFade = boxFadeX * boxFadeZ * groundFade * nearFade;

    gl_PointSize = clamp((aSize * 210.0 * uPixelRatio) / dist, 1.4, 9.5);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const SNOW_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;

  varying float vFade;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;
    float softness = smoothstep(0.5, 0.08, d);
    float alpha = softness * uOpacity * vFade;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

function createMistTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const g = ctx.createRadialGradient(
      size * 0.5,
      size * 0.5,
      size * 0.04,
      size * 0.5,
      size * 0.5,
      size * 0.5
    );
    g.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
    g.addColorStop(0.45, 'rgba(245, 248, 255, 0.20)');
    g.addColorStop(1, 'rgba(235, 244, 255, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface MistBand {
  x: number;
  y: number;
  z: number;
  scaleX: number;
  scaleZ: number;
  speedX: number;
  speedZ: number;
  rotY: number;
}

export function createWeatherSystem(): WeatherSystem {
  const group = new THREE.Group();
  group.name = 'WeatherSystem';

  const rng = seededRandom(14201949);

  // =========================================================================
  // 1. RAIN SYSTEM (9,000 crisp wind-slanted streaks via LineSegments)
  // =========================================================================
  const RAIN_COUNT = 9000;
  const rainBox = new THREE.Vector3(360, 220, 360);

  const rainPositions = new Float32Array(RAIN_COUNT * 2 * 3);
  const rainAnchors = new Float32Array(RAIN_COUNT * 2 * 3);
  const rainSpeeds = new Float32Array(RAIN_COUNT * 2);
  const rainEnds = new Float32Array(RAIN_COUNT * 2);

  for (let i = 0; i < RAIN_COUNT; i++) {
    const ax = rng() * rainBox.x;
    const ay = rng() * rainBox.y;
    const az = rng() * rainBox.z;
    const spd = 0.8 + rng() * 0.55;

    for (let v = 0; v < 2; v++) {
      const idx = i * 2 + v;
      rainPositions[idx * 3] = 0;
      rainPositions[idx * 3 + 1] = 0;
      rainPositions[idx * 3 + 2] = 0;

      rainAnchors[idx * 3] = ax;
      rainAnchors[idx * 3 + 1] = ay;
      rainAnchors[idx * 3 + 2] = az;

      rainSpeeds[idx] = spd;
      rainEnds[idx] = v;
    }
  }

  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  rainGeo.setAttribute('aAnchor', new THREE.BufferAttribute(rainAnchors, 3));
  rainGeo.setAttribute('aSpeed', new THREE.BufferAttribute(rainSpeeds, 1));
  rainGeo.setAttribute('aEnd', new THREE.BufferAttribute(rainEnds, 1));

  const rainUniforms = {
    uTime: { value: 0 },
    uCameraPos: { value: new THREE.Vector3() },
    uBoxSize: { value: rainBox },
    uWind: { value: new THREE.Vector3(24, 0, 12) },
    uStreakLen: { value: 6.2 },
    uColor: { value: new THREE.Color(0xcbdff2) },
    uOpacity: { value: 0 },
  };
  const rainMat = new THREE.ShaderMaterial({
    vertexShader: RAIN_VERTEX_SHADER,
    fragmentShader: RAIN_FRAGMENT_SHADER,
    uniforms: rainUniforms,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const rainMesh = new THREE.LineSegments(rainGeo, rainMat);
  rainMesh.frustumCulled = false;
  rainMesh.visible = false;
  rainMesh.renderOrder = 20;
  group.add(rainMesh);

  // =========================================================================
  // 2. IMPERIAL SNOW SYSTEM (9,000 swirling crystalline snowflakes)
  // =========================================================================
  const SNOW_COUNT = 9000;
  const snowBox = new THREE.Vector3(380, 220, 380);

  const snowPos = new Float32Array(SNOW_COUNT * 3);
  const snowSizes = new Float32Array(SNOW_COUNT);
  const snowPhases = new Float32Array(SNOW_COUNT);
  const snowSpeeds = new Float32Array(SNOW_COUNT);

  for (let i = 0; i < SNOW_COUNT; i++) {
    snowPos[i * 3] = rng() * snowBox.x;
    snowPos[i * 3 + 1] = rng() * snowBox.y;
    snowPos[i * 3 + 2] = rng() * snowBox.z;
    snowSizes[i] = 1.3 + rng() * 2.2;
    snowPhases[i] = rng() * Math.PI * 2;
    snowSpeeds[i] = 0.65 + rng() * 0.7;
  }

  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  snowGeo.setAttribute('aSize', new THREE.BufferAttribute(snowSizes, 1));
  snowGeo.setAttribute('aPhase', new THREE.BufferAttribute(snowPhases, 1));
  snowGeo.setAttribute('aSpeed', new THREE.BufferAttribute(snowSpeeds, 1));

  const snowUniforms = {
    uTime: { value: 0 },
    uCameraPos: { value: new THREE.Vector3() },
    uBoxSize: { value: snowBox },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uColor: { value: new THREE.Color(0xf8fbff) },
    uOpacity: { value: 0 },
  };
  const snowMat = new THREE.ShaderMaterial({
    vertexShader: SNOW_VERTEX_SHADER,
    fragmentShader: SNOW_FRAGMENT_SHADER,
    uniforms: snowUniforms,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const snowPoints = new THREE.Points(snowGeo, snowMat);
  snowPoints.frustumCulled = false;
  snowPoints.visible = false;
  snowPoints.renderOrder = 21;
  group.add(snowPoints);

  // =========================================================================
  // 3. MORNING MIST BANDS (京城晨雾 — soft low drifting atmospheric mist sheets)
  // =========================================================================
  const MIST_COUNT = 42;
  const mistTex = createMistTexture();
  const mistGeo = new THREE.PlaneGeometry(1, 1);
  mistGeo.rotateX(-Math.PI / 2);
  const mistMat = new THREE.MeshBasicMaterial({
    map: mistTex,
    color: new THREE.Color(0xeef3fa),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: true,
  });
  const mistMesh = new THREE.InstancedMesh(mistGeo, mistMat, MIST_COUNT);
  mistMesh.frustumCulled = false;
  mistMesh.visible = false;
  mistMesh.renderOrder = 12;

  const mistBands: MistBand[] = [];
  for (let i = 0; i < MIST_COUNT; i++) {
    // Concentrate mist around lakes, Forbidden City moat, rings, and Yanshan foothills
    const spread = i < 24 ? 1400 : 2800;
    mistBands.push({
      x: (rng() - 0.5) * spread * 2,
      y: 12 + rng() * 44,
      z: (rng() - 0.5) * spread * 2 - (i >= 24 ? 600 : 120),
      scaleX: 380 + rng() * 520,
      scaleZ: 280 + rng() * 420,
      speedX: 3.5 + rng() * 5.0,
      speedZ: (rng() - 0.5) * 2.4,
      rotY: rng() * Math.PI * 2,
    });
  }
  group.add(mistMesh);

  let activeWeather: WeatherType = 'clear';
  let activeSeason: Season = 'autumn';
  let rainIntensity = 0;
  let snowIntensity = 0;
  let mistIntensity = 0;
  let snowAmount = 0;

  const dummy = new THREE.Object3D();
  const dayRainColor = new THREE.Color(0xd2e4f4);
  const nightRainColor = new THREE.Color(0x9ab8df);
  const daySnowColor = new THREE.Color(0xffffff);
  const sunsetSnowColor = new THREE.Color(0xffe6d2);
  const nightSnowColor = new THREE.Color(0xdbeafe);
  const mistDayColor = new THREE.Color(0xeef4fa);
  const mistGoldColor = new THREE.Color(0xf7d2b4);
  const mistNightColor = new THREE.Color(0x3a4d70);

  function setWeather(weather: WeatherType): void {
    activeWeather = weather;
    // Give snow an immediate tasteful frost onset when user clicks Imperial Snow
    if (weather === 'snow' && snowAmount < 0.35) {
      snowAmount = 0.35;
    }
  }

  function setSeason(season: Season): void {
    activeSeason = season;
    if (season === 'winter' && snowAmount < 0.32) {
      snowAmount = 0.32;
    }
  }

  function getSnowAmount(): number {
    return snowAmount;
  }

  function update(state: UpdateState, camera: THREE.PerspectiveCamera): number {
    if (state.weather !== activeWeather) {
      setWeather(state.weather);
    }
    if (state.season !== activeSeason) {
      setSeason(state.season);
    }
    const dt = Math.min(state.delta, 0.1);
    const night = state.nightFactor;
    const t = ((state.timeOfDay % 24) + 24) % 24;
    const isGolden = (t > 5.0 && t < 7.5) || (t > 16.5 && t < 19.2);

    // Smooth intensity ramps
    const targetRain = activeWeather === 'rain' ? 1 : 0;
    const targetSnow = activeWeather === 'snow' ? 1 : 0;
    const targetMist = activeWeather === 'mist' ? 1 : 0;

    rainIntensity += (targetRain - rainIntensity) * Math.min(1, dt * 3.0);
    snowIntensity += (targetSnow - snowIntensity) * Math.min(1, dt * 2.5);
    mistIntensity += (targetMist - mistIntensity) * Math.min(1, dt * 2.0);

    // Smooth Imperial Snow accumulation (0 -> 1 during snow; 0.38 frost in winter; melts cleanly otherwise)
    const targetSnowCover =
      activeWeather === 'snow' ? 1.0 : activeSeason === 'winter' ? 0.38 : 0.0;
    const snowRate = targetSnowCover > snowAmount ? 0.42 : 0.34;
    if (Math.abs(targetSnowCover - snowAmount) < 0.002) {
      snowAmount = targetSnowCover;
    } else {
      snowAmount += Math.sign(targetSnowCover - snowAmount) * Math.min(Math.abs(targetSnowCover - snowAmount), dt * snowRate);
    }

    // Update Rain
    rainMesh.visible = rainIntensity > 0.01;
    if (rainMesh.visible) {
      rainUniforms.uTime.value = state.elapsed;
      rainUniforms.uCameraPos.value.copy(camera.position);
      rainUniforms.uOpacity.value = rainIntensity * (0.48 - night * 0.08);
      rainUniforms.uColor.value.copy(dayRainColor).lerp(nightRainColor, night);
    }

    // Update Snow
    snowPoints.visible = snowIntensity > 0.01;
    if (snowPoints.visible) {
      snowUniforms.uTime.value = state.elapsed;
      snowUniforms.uCameraPos.value.copy(camera.position);
      snowUniforms.uOpacity.value = snowIntensity * 0.88;
      snowUniforms.uColor.value.copy(daySnowColor);
      if (isGolden) {
        snowUniforms.uColor.value.lerp(sunsetSnowColor, 0.45);
      }
      snowUniforms.uColor.value.lerp(nightSnowColor, night * 0.75);
    }

    // Update Mist Bands
    mistMesh.visible = mistIntensity > 0.01;
    if (mistMesh.visible) {
      mistMat.opacity = mistIntensity * (0.28 - night * 0.08);
      mistMat.color.copy(mistDayColor);
      if (isGolden) mistMat.color.lerp(mistGoldColor, 0.55);
      mistMat.color.lerp(mistNightColor, night * 0.8);

      for (let i = 0; i < MIST_COUNT; i++) {
        const b = mistBands[i];
        b.x += b.speedX * dt;
        b.z += b.speedZ * dt;
        if (b.x > 2900) b.x -= 5800;
        if (b.z > 2400) b.z -= 4800;
        if (b.z < -2400) b.z += 4800;

        dummy.position.set(b.x, b.y, b.z);
        dummy.rotation.set(0, b.rotY, 0);
        dummy.scale.set(b.scaleX, 1, b.scaleZ);
        dummy.updateMatrix();
        mistMesh.setMatrixAt(i, dummy.matrix);
      }
      mistMesh.instanceMatrix.needsUpdate = true;
    }

    return snowAmount;
  }

  function dispose(): void {
    rainGeo.dispose();
    rainMat.dispose();
    snowGeo.dispose();
    snowMat.dispose();
    mistGeo.dispose();
    mistTex.dispose();
    mistMat.dispose();
  }

  return {
    group,
    setWeather,
    setSeason,
    getSnowAmount,
    update,
    dispose,
  };
}
