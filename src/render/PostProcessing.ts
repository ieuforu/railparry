import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/**
 * Screen-space Sobel normal + depth ink-outline pass for crisp 90s anime linework.
 * Preserves HDR emissive luminance (> 1.05) so glowing orbs, parry rings, and lasers
 * never receive dark halos over their blooms.
 */
const ANIME_OUTLINE_SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tNormal: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uCameraNear: { value: 0.5 },
    uCameraFar: { value: 120.0 },
    uInkColor: { value: new THREE.Color('#0c1118') },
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
    uniform sampler2D tNormal;
    uniform sampler2D tDepth;
    uniform vec2 uResolution;
    uniform float uCameraNear;
    uniform float uCameraFar;
    uniform vec3 uInkColor;
    varying vec2 vUv;

    float readLinearDepth(vec2 coord) {
      float z = texture2D(tDepth, coord).x;
      float zNdc = z * 2.0 - 1.0;
      return (2.0 * uCameraNear * uCameraFar) /
             (uCameraFar + uCameraNear - zNdc * (uCameraFar - uCameraNear));
    }

    vec3 capPreBloom(vec3 c) {
      // Softly cap extreme additive overlaps before UnrealBloomPass so multi-parry volleys
      // stay razor-crisp and never wash out the arena into a white cloud.
      float peak = max(c.r, max(c.g, c.b));
      if (peak <= 1.35) return c;
      float capped = 1.35 + (peak - 1.35) / (1.0 + (peak - 1.35) * 1.45);
      return c * (capped / peak);
    }

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      float lum = max(base.r, max(base.g, base.b));

      // Skip ink lines over bright HDR emissive VFX so bloom stays clean
      if (lum > 1.06) {
        gl_FragColor = vec4(capPreBloom(base.rgb), base.a);
        return;
      }

      vec2 texel = 1.15 / uResolution;

      // Sobel depth edge
      float dC = readLinearDepth(vUv);
      float dL = readLinearDepth(vUv + vec2(-texel.x, 0.0));
      float dR = readLinearDepth(vUv + vec2(texel.x, 0.0));
      float dU = readLinearDepth(vUv + vec2(0.0, texel.y));
      float dD = readLinearDepth(vUv + vec2(0.0, -texel.y));
      float depthDiff = abs(dL - dR) + abs(dU - dD);
      float depthEdge = smoothstep(0.55, 1.35, depthDiff / max(1.0, dC * 0.06));

      // Sobel normal edge (catches architecture seams, mech panels, concrete bevels)
      vec3 nL = texture2D(tNormal, vUv + vec2(-texel.x, 0.0)).rgb;
      vec3 nR = texture2D(tNormal, vUv + vec2(texel.x, 0.0)).rgb;
      vec3 nU = texture2D(tNormal, vUv + vec2(0.0, texel.y)).rgb;
      vec3 nD = texture2D(tNormal, vUv + vec2(0.0, -texel.y)).rgb;
      float normDiff = length(nL - nR) + length(nU - nD);
      float normEdge = smoothstep(0.38, 0.72, normDiff);

      float edge = clamp(max(depthEdge, normEdge * 0.85), 0.0, 1.0);
      vec3 col = mix(base.rgb, uInkColor, edge * 0.82);
      gl_FragColor = vec4(col, base.a);
    }
  `,
};

/**
 * Final 90s OVA cel finishing pass:
 * - Soft highlight rolloff (preserves vivid vermilion/cyan/gold without muddying shadows)
 * - Brief directional chromatic aberration RGB split on perfect parry / impact
 * - Subtle analog cel film grain & cool rain vignette
 */
const ANIME_FINISH_SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uChromatic: { value: 0 },
    uReducedMotion: { value: 0 },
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
    uniform float uChromatic;
    uniform float uReducedMotion;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
    }

    vec3 softRolloff(vec3 x) {
      // Gentle shoulder compression for HDR bloomed highlights while keeping midtones crisp
      return x / (1.0 + max(vec3(0.0), x - 0.85) * 0.55);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float dist = length(centered);

      vec3 col;
      float ca = uChromatic * (1.0 - uReducedMotion * 0.75);
      if (ca > 0.0005) {
        vec2 offset = centered * ca * 0.0045;
        float r = texture2D(tDiffuse, vUv + offset).r;
        float g = texture2D(tDiffuse, vUv).g;
        float b = texture2D(tDiffuse, vUv - offset).b;
        col = vec3(r, g, b);
      } else {
        col = texture2D(tDiffuse, vUv).rgb;
      }

      col = softRolloff(col);

      // Subtle cool slate edge vignette
      float vig = smoothstep(1.05, 0.38, dist);
      col *= mix(0.84, 1.0, vig);

      // Subtle 90s cel film grain
      float grainSeed = floor(uTime * 24.0) * 0.037;
      float grain = (rand(vUv * 512.0 + grainSeed) - 0.5) * 0.032;
      col += grain * (1.0 - uReducedMotion * 0.65);

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

export interface PostPipeline {
  render: (time: number, chromaticStrength: number) => void;
  resize: (width: number, height: number, pixelRatio: number) => void;
  dispose: () => void;
}

export function createPostPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
): PostPipeline {
  const width = Math.max(1, window.innerWidth);
  const height = Math.max(1, window.innerHeight);
  const pr = Math.min(window.devicePixelRatio || 1, 2);
  const rtW = Math.floor(width * pr);
  const rtH = Math.floor(height * pr);

  // Offscreen Normal + Depth target for Layer-0 screen-space Sobel ink lines
  const depthTexture = new THREE.DepthTexture(rtW, rtH);
  depthTexture.type = THREE.UnsignedIntType;
  const normalDepthTarget = new THREE.WebGLRenderTarget(rtW, rtH, {
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    depthTexture,
    depthBuffer: true,
  });
  const normalOverrideMat = new THREE.MeshNormalMaterial();

  // HDR HalfFloat composer target so selective UnrealBloom threshold > 1.0 works cleanly
  const composerTarget = new THREE.WebGLRenderTarget(rtW, rtH, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
  });

  const composer = new EffectComposer(renderer, composerTarget);
  composer.setPixelRatio(pr);
  composer.setSize(width, height);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const outlinePass = new ShaderPass(ANIME_OUTLINE_SHADER);
  outlinePass.uniforms.tNormal.value = normalDepthTarget.texture;
  outlinePass.uniforms.tDepth.value = depthTexture;
  outlinePass.uniforms.uResolution.value.set(rtW, rtH);
  outlinePass.uniforms.uCameraNear.value = camera.near;
  outlinePass.uniforms.uCameraFar.value = camera.far;
  composer.addPass(outlinePass);

  // Selective bloom: controlled crisp anime glow strictly above matte cel world
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(width, height),
    0.24, // refined non-blinding anime bloom
    0.22, // tight clean glow radius
    1.08, // threshold strictly above matte cel-shaded world & water body
  );
  composer.addPass(bloomPass);

  const finishPass = new ShaderPass(ANIME_FINISH_SHADER);
  composer.addPass(finishPass);

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  finishPass.uniforms.uReducedMotion.value = reducedMotionQuery.matches ? 1 : 0;
  reducedMotionQuery.addEventListener('change', (e) => {
    finishPass.uniforms.uReducedMotion.value = e.matches ? 1 : 0;
  });

  const render = (time: number, chromaticStrength: number) => {
    // 1. Render Layer 0 solid cel-shaded world into Normal + Depth target
    camera.layers.set(0);
    const prevOverride = scene.overrideMaterial;
    const prevBg = scene.background;
    scene.overrideMaterial = normalOverrideMat;
    scene.background = null;
    renderer.setRenderTarget(normalDepthTarget);
    renderer.clear();
    renderer.render(scene, camera);
    scene.overrideMaterial = prevOverride;
    scene.background = prevBg;
    renderer.setRenderTarget(null);

    // 2. Enable Layer 0 (solid), Layer 1 (emissive VFX/water/rain), and Layer 2 (inverted-hull outlines) for main composer pass
    camera.layers.enable(0);
    camera.layers.enable(1);
    camera.layers.enable(2);

    finishPass.uniforms.uTime.value = time;
    finishPass.uniforms.uChromatic.value = chromaticStrength;

    composer.render();
  };

  const resize = (newW: number, newH: number, pixelRatio: number) => {
    const clampedPr = Math.min(pixelRatio || 1, 2);
    const rw = Math.max(1, Math.floor(newW * clampedPr));
    const rh = Math.max(1, Math.floor(newH * clampedPr));

    normalDepthTarget.setSize(rw, rh);
    outlinePass.uniforms.uResolution.value.set(rw, rh);
    composer.setPixelRatio(clampedPr);
    composer.setSize(newW, newH);
    bloomPass.resolution.set(newW, newH);
  };

  const dispose = () => {
    normalDepthTarget.dispose();
    normalOverrideMat.dispose();
    composerTarget.dispose();
    composer.dispose();
  };

  return { render, resize, dispose };
}
