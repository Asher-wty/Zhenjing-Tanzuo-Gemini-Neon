import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { PhotoFilterPreset, PhotoModeState, WeatherPresetId } from '../types';

export interface PostProcessFrameParams {
  elapsedTime: number;
  speedKmh: number;
  boost: number;
  isRewinding: boolean;
  damageFlash: number;
  weather: WeatherPresetId;
  photo: PhotoModeState;
}

const FILTER_PRESET_INDEX: Record<PhotoFilterPreset, number> = {
  none: 0,
  tokyo_neon: 1,
  fuji_film: 2,
  cyber_noir: 3,
  sakura_dream: 4,
  golden_hour: 5,
};

const HORIZON_POST_SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uSpeedBlur: { value: 0 },
    uChromatic: { value: 0 },
    uRewind: { value: 0 },
    uDamageFlash: { value: 0 },
    uExposure: { value: 1.0 },
    uContrast: { value: 1.04 },
    uSaturation: { value: 1.08 },
    uVignette: { value: 0.28 },
    uFilterPreset: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uSpeedBlur;
    uniform float uChromatic;
    uniform float uRewind;
    uniform float uDamageFlash;
    uniform float uExposure;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uVignette;
    uniform float uFilterPreset;

    varying vec2 vUv;

    vec3 applyFilterPreset(vec3 col, float preset) {
      // 1: Tokyo Neon (cool cyan shadows, vibrant magenta highlights)
      if (preset > 0.5 && preset < 1.5) {
        vec3 shadows = vec3(0.0, 0.055, 0.11);
        vec3 highlights = vec3(1.12, 0.94, 1.15);
        float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(col + shadows * (1.0 - lum), col * highlights, smoothstep(0.25, 0.85, lum));
        return col;
      }
      // 2: Fuji Film (classic Velvia teal sky, deep forest greens, warm gold highlights)
      if (preset > 1.5 && preset < 2.5) {
        col.r = pow(max(col.r, 0.0), 0.96) * 1.04;
        col.g = pow(max(col.g, 0.0), 0.98) * 1.03;
        col.b = pow(max(col.b, 0.0), 1.04) * 0.98 + 0.015;
        return col;
      }
      // 3: Cyber Noir (high-contrast silver monochrome retaining crimson & cyan neon accents)
      if (preset > 2.5 && preset < 3.5) {
        float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
        vec3 mono = vec3(lum) * vec3(0.92, 0.97, 1.08);
        float redAccent = smoothstep(0.22, 0.55, col.r - max(col.g, col.b));
        float cyanAccent = smoothstep(0.18, 0.50, min(col.g, col.b) - col.r);
        float keep = clamp(max(redAccent, cyanAccent) * 1.15, 0.0, 1.0);
        return mix(mono, col * 1.12, keep);
      }
      // 4: Sakura Dream (luminous pastel rose warmth + soft lifted shadows)
      if (preset > 3.5 && preset < 4.5) {
        col = col * vec3(1.08, 0.99, 1.04) + vec3(0.032, 0.012, 0.025);
        return col;
      }
      // 5: Golden Hour (rich amber-copper warmth + velvet dusk shadows)
      if (preset > 4.5) {
        float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(col * vec3(0.96, 0.90, 1.05), col * vec3(1.16, 1.02, 0.84), smoothstep(0.15, 0.85, lum));
        return col;
      }
      return col;
    }

    void main() {
      vec2 uv = vUv;
      vec2 centerOffset = uv - 0.5;
      float radialDist = length(centerOffset);

      // Rewind VHS horizontal tape wobble & chromatic tracking bars
      if (uRewind > 0.01) {
        float trackingBand = smoothstep(0.86, 1.0, sin(uv.y * 18.0 - uTime * 22.0));
        float jitter = (sin(uv.y * 190.0 + uTime * 55.0) * 0.0025 + trackingBand * 0.016) * uRewind;
        uv.x = clamp(uv.x + jitter, 0.001, 0.999);
      }

      // Edge-weighted radial motion blur at high speeds / nitrous
      vec3 color = texture2D(tDiffuse, uv).rgb;
      float blurAmount = uSpeedBlur * smoothstep(0.16, 0.72, radialDist);
      if (blurAmount > 0.0008) {
        vec2 dir = centerOffset * blurAmount * 0.14;
        vec3 acc = color * 0.28;
        acc += texture2D(tDiffuse, clamp(uv - dir * 0.35, 0.001, 0.999)).rgb * 0.22;
        acc += texture2D(tDiffuse, clamp(uv - dir * 0.75, 0.001, 0.999)).rgb * 0.18;
        acc += texture2D(tDiffuse, clamp(uv - dir * 1.25, 0.001, 0.999)).rgb * 0.14;
        acc += texture2D(tDiffuse, clamp(uv - dir * 1.80, 0.001, 0.999)).rgb * 0.10;
        acc += texture2D(tDiffuse, clamp(uv - dir * 2.40, 0.001, 0.999)).rgb * 0.08;
        color = acc;
      }

      // Edge chromatic aberration (high speed, nitrous, collision, rewind)
      float ca = (uChromatic * smoothstep(0.18, 0.75, radialDist) + uRewind * 0.0085);
      if (ca > 0.0004) {
        vec2 caOffset = normalize(centerOffset + vec2(0.0001)) * ca;
        float r = texture2D(tDiffuse, clamp(uv + caOffset, 0.001, 0.999)).r;
        float b = texture2D(tDiffuse, clamp(uv - caOffset, 0.001, 0.999)).b;
        color.r = mix(color.r, r, 0.78);
        color.b = mix(color.b, b, 0.78);
      }

      // Rewind scanlines & slight cyan-magenta tape tint
      if (uRewind > 0.01) {
        float scanline = 0.92 + 0.08 * sin(uv.y * 540.0 + uTime * 30.0);
        color *= mix(1.0, scanline, uRewind * 0.75);
        color = mix(color, color * vec3(0.92, 1.03, 1.12), uRewind * 0.35);
      }

      // Exposure, contrast & saturation grading
      color *= uExposure;
      color = (color - 0.5) * uContrast + 0.5;
      float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
      color = mix(vec3(luma), color, uSaturation);

      // Photo Mode color film preset
      if (uFilterPreset > 0.5) {
        color = applyFilterPreset(color, uFilterPreset);
      }

      // Collision impact edge vignette pulse
      if (uDamageFlash > 0.005) {
        float edgeImpact = smoothstep(0.28, 0.82, radialDist) * uDamageFlash;
        color = mix(color, vec3(1.0, 0.16, 0.12), clamp(edgeImpact * 0.55, 0.0, 0.6));
      }

      // Cinematic vignette
      float vig = smoothstep(0.95, 0.28, radialDist);
      color *= mix(1.0 - clamp(uVignette, 0.0, 0.85), 1.0, vig);

      gl_FragColor = vec4(max(color, 0.0), 1.0);
    }
  `,
};

export class PostProcessing {
  public readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly postPass: ShaderPass;
  private smoothedRewind = 0;
  private sceneDrawCalls = 0;
  private sceneTriangles = 0;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera
  ) {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    this.composer = new EffectComposer(renderer);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);

    const renderPass = new RenderPass(scene, camera);
    const origRender = renderPass.render.bind(renderPass);
    renderPass.render = (r, writeBuffer, readBuffer, deltaTime, maskActive) => {
      origRender(r, writeBuffer, readBuffer, deltaTime, maskActive);
      // Snapshot true 3D scene metrics immediately before bloom/post fullscreen passes reset renderer.info
      this.sceneDrawCalls = r.info.render.calls;
      this.sceneTriangles = r.info.render.triangles;
    };
    this.composer.addPass(renderPass);

    // Half-resolution bloom for crisp glowing neons, headlights, and brake discs at 60fps
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(width * 0.5)), Math.max(1, Math.floor(height * 0.5))),
      0.42,
      0.55,
      0.84
    );
    this.composer.addPass(this.bloomPass);

    this.postPass = new ShaderPass(HORIZON_POST_SHADER);
    this.composer.addPass(this.postPass);

    const outputPass = new OutputPass();
    this.composer.addPass(outputPass);
  }

  public resize(width: number, height: number): void {
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.bloomPass.setSize(
      Math.max(1, Math.floor(width * 0.5)),
      Math.max(1, Math.floor(height * 0.5))
    );
  }

  public update(params: PostProcessFrameParams, dt: number): void {
    const { elapsedTime, speedKmh, boost, isRewinding, damageFlash, weather, photo } =
      params;

    const targetRewind = isRewinding ? 1 : 0;
    this.smoothedRewind += (targetRewind - this.smoothedRewind) * Math.min(1, dt * 12);

    // Weather-tuned bloom base
    const baseBloom =
      weather === 'midnight_rain'
        ? 0.58
        : weather === 'cyber_typhoon'
          ? 0.56
          : weather === 'sakura_sunset'
            ? 0.44
            : weather === 'fuji_dawn'
              ? 0.38
              : 0.28;

    this.bloomPass.strength = photo.active
      ? Math.max(0, baseBloom + photo.bloomBoost * 0.6)
      : baseBloom + boost * 0.22;

    const speedFactor = Math.max(0, Math.min(1, (speedKmh - 185) / 185));
    const blur = photo.active ? 0 : speedFactor * 0.48 + boost * 0.45;
    const chroma = photo.active
      ? 0.0005
      : speedFactor * 0.0032 + boost * 0.0048 + damageFlash * 0.007;

    const u = this.postPass.uniforms;
    u.uTime.value = elapsedTime;
    u.uSpeedBlur.value = blur;
    u.uChromatic.value = chroma;
    u.uRewind.value = this.smoothedRewind;
    u.uDamageFlash.value = photo.active ? 0 : damageFlash;

    if (photo.active) {
      u.uExposure.value = photo.exposure;
      u.uContrast.value = photo.contrast;
      u.uSaturation.value = photo.saturation;
      u.uVignette.value = photo.vignette;
      u.uFilterPreset.value = FILTER_PRESET_INDEX[photo.filterPreset] ?? 0;
    } else {
      u.uExposure.value = 1.02;
      u.uContrast.value = 1.05;
      u.uSaturation.value = 1.1;
      u.uVignette.value = 0.26 + speedFactor * 0.1 + boost * 0.08;
      u.uFilterPreset.value = 0;
    }
  }

  public render(): void {
    this.composer.render();
  }

  public getSceneStats(): { drawCalls: number; triangles: number } {
    return {
      drawCalls: this.sceneDrawCalls,
      triangles: this.sceneTriangles,
    };
  }

  public dispose(): void {
    this.bloomPass.dispose();
    this.composer.dispose();
  }
}
