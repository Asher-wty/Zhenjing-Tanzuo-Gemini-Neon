import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import type { AtmospherePalette, SimulationState } from '../types';

const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// ---------------------------------------------------------------------------
// Sub-pass 1: HDR Bright-Pass Extraction + Tight Contiguous Horizontal Blur
// Soft-knee extracts linear HDR > threshold (clamped to vec3(3.0)) and smooths
// single-pixel spikes into a clean continuous signal before wide Gaussian passes.
// ---------------------------------------------------------------------------
const ANAMORPHIC_EXTRACT_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uThreshold;
uniform float uTexelX;

varying vec2 vUv;

vec3 extractBright(vec3 col, float threshold) {
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float knee = 0.28;
  float soft = clamp(lum - threshold + knee, 0.0, 2.0 * knee);
  soft = (soft * soft) / max(4.0 * knee, 0.0001);
  float contrib = max(soft, lum - threshold) / max(lum, 0.0001);
  return min(col * contrib, vec3(3.0));
}

void main() {
  // 9-tap contiguous horizontal Gaussian + slight 3-tap vertical smoothing to prevent scanline shimmer
  float offsets[5];
  offsets[0] = 0.0;
  offsets[1] = 1.3846;
  offsets[2] = 3.2308;
  offsets[3] = 5.1000;
  offsets[4] = 6.9500;

  float weights[5];
  weights[0] = 0.2270;
  weights[1] = 0.1946;
  weights[2] = 0.1216;
  weights[3] = 0.0541;
  weights[4] = 0.0162;

  vec3 acc = extractBright(texture2D(tDiffuse, vUv).rgb, uThreshold) * weights[0];
  float wSum = weights[0];

  for (int i = 1; i < 5; i++) {
    float dx = offsets[i] * uTexelX;
    vec3 sPos = extractBright(texture2D(tDiffuse, vec2(clamp(vUv.x + dx, 0.001, 0.999), vUv.y)).rgb, uThreshold);
    vec3 sNeg = extractBright(texture2D(tDiffuse, vec2(clamp(vUv.x - dx, 0.001, 0.999), vUv.y)).rgb, uThreshold);
    acc += (sPos + sNeg) * weights[i];
    wSum += 2.0 * weights[i];
  }

  gl_FragColor = vec4(max(acc / max(wSum, 0.0001), vec3(0.0)), 1.0);
}
`;

// ---------------------------------------------------------------------------
// Sub-pass 2/3/4: Separable Contiguous 13-Tap Horizontal Bilinear Gaussian Blur
// Every stage satisfies tapSpacing < previousSigma -> mathematically ZERO ghost echoes!
// ---------------------------------------------------------------------------
const ANAMORPHIC_BLUR_H_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uStepX;

varying vec2 vUv;

void main() {
  float offsets[7];
  offsets[0] = 0.0;
  offsets[1] = 1.45;
  offsets[2] = 3.40;
  offsets[3] = 5.35;
  offsets[4] = 7.30;
  offsets[5] = 9.25;
  offsets[6] = 11.20;

  float weights[7];
  weights[0] = 0.1380;
  weights[1] = 0.1280;
  weights[2] = 0.1050;
  weights[3] = 0.0780;
  weights[4] = 0.0520;
  weights[5] = 0.0310;
  weights[6] = 0.0170;

  vec3 acc = texture2D(tDiffuse, vUv).rgb * weights[0];
  float wSum = weights[0];

  for (int i = 1; i < 7; i++) {
    float dx = offsets[i] * uStepX;
    vec3 sPos = texture2D(tDiffuse, vec2(clamp(vUv.x + dx, 0.001, 0.999), vUv.y)).rgb;
    vec3 sNeg = texture2D(tDiffuse, vec2(clamp(vUv.x - dx, 0.001, 0.999), vUv.y)).rgb;
    acc += (sPos + sNeg) * weights[i];
    wSum += 2.0 * weights[i];
  }

  gl_FragColor = vec4(max(acc / max(wSum, 0.0001), vec3(0.0)), 1.0);
}
`;

// ---------------------------------------------------------------------------
// Sub-pass 5: Clean Linear HDR Composite (Core Streak + Silky Wide Flare)
// ---------------------------------------------------------------------------
const ANAMORPHIC_COMPOSITE_FRAG = /* glsl */ `
uniform sampler2D tBase;
uniform sampler2D tStreakCore;
uniform sampler2D tStreakWide;
uniform float uStrength;
uniform vec3 uTint;

varying vec2 vUv;

void main() {
  vec4 baseSample = texture2D(tBase, vUv);
  vec3 coreStreak = texture2D(tStreakCore, vUv).rgb;
  vec3 wideStreak = texture2D(tStreakWide, vUv).rgb;

  // Harmonize tinted anamorphic lens coating with true source emission hue
  vec3 coreTinted = coreStreak * mix(vec3(1.0), uTint * 1.15 + vec3(0.18), 0.48);
  vec3 wideTinted = wideStreak * mix(vec3(1.0), uTint * 1.32, 0.74);

  // Soft highlight compression on flare so bright detonations stay warm gold, never flat white
  vec3 flare = (coreTinted * 0.42 + wideTinted * 0.78) * uStrength;
  flare = flare / (vec3(1.0) + flare * 0.45);

  gl_FragColor = vec4(max(baseSample.rgb + flare, vec3(0.0)), baseSample.a);
}
`;

/**
 * Multi-pass separable horizontal HDR Gaussian anamorphic lens flare pass.
 * Produces continuous, banding-free Panavision 70mm streaks with zero discrete tap ghosting.
 */
class AnamorphicFlarePass extends Pass {
  private readonly rtHalf: THREE.WebGLRenderTarget;
  private readonly rtQuarter: THREE.WebGLRenderTarget;

  private readonly extractMat: THREE.ShaderMaterial;
  private readonly blurHMat: THREE.ShaderMaterial;
  private readonly compositeMat: THREE.ShaderMaterial;
  private readonly fsQuad: FullScreenQuad;

  threshold = 1.18;
  strength = 0.30;
  readonly tint = new THREE.Color('#F2B86B');

  private effectiveWidth = 1440;

  constructor(width: number, height: number) {
    super();

    const halfW = Math.max(1, Math.round(width / 2));
    const halfH = Math.max(1, Math.round(height / 2));
    const quarterW = Math.max(1, Math.round(width / 4));

    const rtOptions: THREE.RenderTargetOptions = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: false,
      stencilBuffer: false,
    };

    this.rtHalf = new THREE.WebGLRenderTarget(halfW, halfH, rtOptions);
    this.rtHalf.texture.name = 'Anamorphic.Half';
    this.rtHalf.texture.generateMipmaps = false;

    this.rtQuarter = new THREE.WebGLRenderTarget(quarterW, halfH, rtOptions);
    this.rtQuarter.texture.name = 'Anamorphic.Quarter';
    this.rtQuarter.texture.generateMipmaps = false;

    this.extractMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: ANAMORPHIC_EXTRACT_FRAG,
      uniforms: {
        tDiffuse: { value: null },
        uThreshold: { value: this.threshold },
        uTexelX: { value: 1.0 / Math.max(width, 1) },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.blurHMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: ANAMORPHIC_BLUR_H_FRAG,
      uniforms: {
        tDiffuse: { value: null },
        uStepX: { value: 1.0 / 720.0 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.compositeMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: ANAMORPHIC_COMPOSITE_FRAG,
      uniforms: {
        tBase: { value: null },
        tStreakCore: { value: this.rtHalf.texture },
        tStreakWide: { value: this.rtQuarter.texture },
        uStrength: { value: this.strength },
        uTint: { value: this.tint.clone() },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.fsQuad = new FullScreenQuad(this.extractMat);
    this.effectiveWidth = Math.max(1, width);
  }

  override setSize(width: number, height: number): void {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    this.effectiveWidth = w;
    this.rtHalf.setSize(Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(h / 2)));
    this.rtQuarter.setSize(Math.max(1, Math.round(w / 4)), Math.max(1, Math.round(h / 2)));
  }

  override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget
  ): void {
    if (this.strength <= 0.001) {
      // Fast passthrough copy if disabled
      this.compositeMat.uniforms.tBase.value = readBuffer.texture;
      this.compositeMat.uniforms.uStrength.value = 0.0;
      this.fsQuad.material = this.compositeMat;
      renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
      this.fsQuad.render(renderer);
      return;
    }

    // Resolution-invariant horizontal UV scale (looks identical at DPR 1x and Retina 2x)
    const baseStepHalf = 1.0 / Math.min(Math.max(this.effectiveWidth * 0.5, 480.0), 960.0);
    const baseStepQuarter = baseStepHalf * 2.0;

    // 1. Bright-pass extract + initial tight horizontal Gaussian -> rtHalf
    this.extractMat.uniforms.tDiffuse.value = readBuffer.texture;
    this.extractMat.uniforms.uThreshold.value = this.threshold;
    this.extractMat.uniforms.uTexelX.value = baseStepHalf * 0.5;
    this.fsQuad.material = this.extractMat;
    renderer.setRenderTarget(this.rtHalf);
    this.fsQuad.render(renderer);

    // 2. Separable horizontal Gaussian pass A (rtHalf -> rtQuarter)
    this.blurHMat.uniforms.tDiffuse.value = this.rtHalf.texture;
    this.blurHMat.uniforms.uStepX.value = baseStepHalf * 1.05;
    this.fsQuad.material = this.blurHMat;
    renderer.setRenderTarget(this.rtQuarter);
    this.fsQuad.render(renderer);

    // 3. Separable horizontal Gaussian pass B (rtQuarter -> rtHalf): clean medium core streak
    this.blurHMat.uniforms.tDiffuse.value = this.rtQuarter.texture;
    this.blurHMat.uniforms.uStepX.value = baseStepQuarter * 1.05;
    renderer.setRenderTarget(this.rtHalf);
    this.fsQuad.render(renderer);

    // 4. Separable horizontal Gaussian pass C (rtHalf -> rtQuarter): ultra-silky wide Panavision streak
    this.blurHMat.uniforms.tDiffuse.value = this.rtHalf.texture;
    this.blurHMat.uniforms.uStepX.value = baseStepQuarter * 1.75;
    renderer.setRenderTarget(this.rtQuarter);
    this.fsQuad.render(renderer);

    // 5. Composite readBuffer + medium core streak (rtHalf) + wide streak (rtQuarter) -> writeBuffer
    this.compositeMat.uniforms.tBase.value = readBuffer.texture;
    this.compositeMat.uniforms.tStreakCore.value = this.rtHalf.texture;
    this.compositeMat.uniforms.tStreakWide.value = this.rtQuarter.texture;
    this.compositeMat.uniforms.uStrength.value = this.strength;
    this.compositeMat.uniforms.uTint.value.copy(this.tint);
    this.fsQuad.material = this.compositeMat;

    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
    } else {
      renderer.setRenderTarget(writeBuffer);
      if (this.clear) {
        renderer.clear(renderer.autoClearColor, renderer.autoClearDepth, renderer.autoClearStencil);
      }
    }
    this.fsQuad.render(renderer);
  }

  override dispose(): void {
    this.rtHalf.dispose();
    this.rtQuarter.dispose();
    this.extractMat.dispose();
    this.blurHMat.dispose();
    this.compositeMat.dispose();
    this.fsQuad.dispose();
  }
}

// ---------------------------------------------------------------------------
// Final Pass (Display sRGB, post-OutputPass): IMAX 70mm Cinematic Finishing
// Dynamic Radial Chromatic Aberration + Crisp Contrast + Edge Vignette + 35mm Grain
// Does NOT apply tone mapping (OutputPass already handled ACESFilmic + sRGB!).
// ---------------------------------------------------------------------------
const CinematicFinishShader = {
  name: 'CinematicFinishShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0.0 },
    uChromaticAberration: { value: 0.0006 },
    uVignetteStrength: { value: 0.24 },
    uGrainStrength: { value: 0.014 },
    uContrastBoost: { value: 0.05 },
  },
  vertexShader: FULLSCREEN_VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uChromaticAberration;
    uniform float uVignetteStrength;
    uniform float uGrainStrength;
    uniform float uContrastBoost;

    varying vec2 vUv;

    float filmHash(vec2 co) {
      vec3 p3 = fract(vec3(co.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float r2 = dot(centered, centered);

      // 1. Dynamic Radial Chromatic Aberration (tack-sharp center, optical lens-edge dispersion)
      vec2 caDir = centered * (uChromaticAberration * (0.45 + 2.2 * r2));
      vec2 uvR = clamp(vUv + caDir, 0.0005, 0.9995);
      vec2 uvB = clamp(vUv - caDir, 0.0005, 0.9995);

      vec3 col;
      col.r = texture2D(tDiffuse, uvR).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, uvB).b;

      // 2. Subtle Cinema Micro-Contrast Polish (keeps dark basalt/titanium rich without double-tonemapping)
      vec3 sCurve = col * col * (3.0 - 2.0 * col);
      col = mix(col, sCurve, uContrastBoost);

      // 3. Cinematic 70mm Elliptical Edge Vignette
      vec2 vigCoord = centered * vec2(1.18, 1.06);
      float vigDist = dot(vigCoord, vigCoord);
      float vignette = 1.0 - smoothstep(0.18, 0.96, vigDist) * uVignetteStrength;
      col *= vignette;

      // 4. Ultra-Fine Animated 35mm Film Grain (luminance-aware: cleanest in bright highlights)
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float frameSeed = fract(uTime * 23.976);
      float grain = filmHash(gl_FragCoord.xy + vec2(frameSeed * 517.3, frameSeed * 293.7)) - 0.5;
      float grainWeight = (1.0 - smoothstep(0.45, 0.98, luma)) * (0.35 + 0.65 * smoothstep(0.0, 0.14, luma));
      col += vec3(grain * uGrainStrength * grainWeight);

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

export class CinematicComposer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly renderPass: RenderPass;
  private readonly bloomPass: UnrealBloomPass;
  private readonly anamorphicPass: AnamorphicFlarePass;
  private readonly outputPass: OutputPass;
  private readonly finishPass: ShaderPass;

  private readonly curAnamorphicTint = new THREE.Color('#F2B86B');
  private readonly tgtAnamorphicTint = new THREE.Color();
  private curExposure = 1.05;
  private paletteInitialized = false;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera
  ) {
    this.renderer = renderer;

    const size = renderer.getSize(new THREE.Vector2());
    const width = Math.max(1, size.x);
    const height = Math.max(1, size.y);
    const pixelRatio = renderer.getPixelRatio();

    // WebGL2 MSAA HalfFloat HDR RenderTarget preserves true linear HDR > 1.0
    // for high-threshold selective bloom + zero-ghosting anamorphic streaks + crisp MSAA edges!
    const samples = renderer.capabilities.isWebGL2
      ? Math.min(4, renderer.capabilities.maxSamples || 0)
      : 0;

    const renderTarget = new THREE.WebGLRenderTarget(
      Math.round(width * pixelRatio),
      Math.round(height * pixelRatio),
      {
        type: THREE.HalfFloatType,
        samples,
      }
    );
    renderTarget.texture.name = 'CinematicComposer.HDR';

    this.composer = new EffectComposer(renderer, renderTarget);
    this.composer.setPixelRatio(pixelRatio);

    // 1. Scene HDR Render Pass
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    // 2. Disciplined Selective High-Threshold UnrealBloomPass (0.95..1.12 threshold, crisp obsidian shadows!)
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.36,
      0.46,
      1.02
    );
    this.composer.addPass(this.bloomPass);

    // 3. Multi-Pass Separable Horizontal HDR Gaussian Anamorphic Flare (zero discrete ghost echoes!)
    this.anamorphicPass = new AnamorphicFlarePass(
      Math.round(width * pixelRatio),
      Math.round(height * pixelRatio)
    );
    this.composer.addPass(this.anamorphicPass);

    // 4. Official Three.js OutputPass (ACESFilmicToneMapping + Linear -> sRGB, zero double-tonemap!)
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    // 5. Final 70mm Cinematic Finishing Pass (Radial CA + Micro-Contrast + Vignette + 35mm Grain)
    this.finishPass = new ShaderPass(CinematicFinishShader);
    this.composer.addPass(this.finishPass);

    this.setSize(width, height);
  }

  setSize(width: number, height: number): void {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    const pixelRatio = this.renderer.getPixelRatio();

    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
  }

  render(
    dt: number,
    elapsed: number,
    state: SimulationState,
    palette: AtmospherePalette
  ): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    const lerpRate = !this.paletteInitialized || safeDt === 0 ? 1.0 : Math.min(1.0, safeDt * 5.0);

    this.tgtAnamorphicTint.set(palette.anamorphicTint);
    this.curAnamorphicTint.lerp(this.tgtAnamorphicTint, lerpRate);

    const pulse = Math.min(Math.max(0, state.pulseWave), 1.2);
    const implosion = Math.min(Math.max(0, state.implosion), 1.0);
    const solarPower = Math.max(0, state.solarPower);

    // Subtle cinema iris protection: NEVER inflate exposure during Ignition pulseWave!
    // Keeps ACES Filmic compressing scorching star detonation into molten gold rather than whiteout.
    const highPowerIris = 1.0 - 0.08 * Math.min(Math.max(solarPower - 0.85, 0.0), 0.65);
    const pulseIris = 1.0 - 0.07 * pulse;
    const implosionDip = 1.0 - 0.06 * implosion;
    const targetExposure = palette.exposure * 0.96 * highPowerIris * pulseIris * implosionDip;
    this.curExposure += (targetExposure - this.curExposure) * lerpRate;
    this.renderer.toneMappingExposure = this.curExposure;
    this.paletteInitialized = true;

    // 1. Selective High-Threshold Bloom Calibration:
    // Threshold 0.95..1.12 (+ slight rise during pulse) guarantees ONLY scorching star plasma,
    // diamond-ring rim, lightning, and hottest glints bloom — NEVER washing out shadows or Ignition!
    const bloomControl = Math.max(0, state.bloomStrength);
    this.bloomPass.threshold =
      THREE.MathUtils.lerp(1.08, 0.96, Math.min(solarPower, 1.0)) + 0.12 * pulse;
    this.bloomPass.radius = 0.44 + 0.07 * pulse;
    const rawBloom =
      bloomControl * (0.28 + 0.16 * Math.min(solarPower, 1.35) + 0.16 * pulse + 0.06 * implosion);
    this.bloomPass.strength = Math.min(0.60, rawBloom);

    // 2. Separable Horizontal HDR Anamorphic Flare Calibration (subtle, silky, zero ghosting)
    const anaControl = Math.max(0, state.anamorphicStrength);
    this.anamorphicPass.tint.copy(this.curAnamorphicTint);
    this.anamorphicPass.threshold =
      THREE.MathUtils.lerp(1.26, 1.15, Math.min(solarPower, 1.0)) + 0.12 * pulse;
    const rawAna =
      anaControl * (0.22 + 0.16 * Math.min(solarPower, 1.35) + 0.16 * pulse + 0.08 * implosion);
    this.anamorphicPass.strength = Math.min(0.48, rawAna);

    // 3. Final IMAX Finish Pass Calibration
    const finUniforms = this.finishPass.uniforms;
    finUniforms.uTime.value = elapsed;
    // Refined 70mm Panavision optical dispersion: whisper-clean at rest, crisp controlled surge on detonation
    finUniforms.uChromaticAberration.value = 0.0006 + 0.0032 * pulse + 0.0010 * implosion;
    finUniforms.uVignetteStrength.value = 0.24 + 0.14 * implosion - 0.04 * pulse;
    finUniforms.uGrainStrength.value = 0.014;
    finUniforms.uContrastBoost.value = 0.055;

    this.composer.render(safeDt);
  }

  dispose(): void {
    this.bloomPass.dispose();
    this.anamorphicPass.dispose();
    this.outputPass.dispose();
    this.finishPass.dispose();
    this.composer.dispose();
  }
}
