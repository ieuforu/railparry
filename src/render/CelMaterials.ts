import * as THREE from 'three';

export interface CelMaterialOptions {
  baseColor: THREE.ColorRepresentation;
  shadowColor?: THREE.ColorRepresentation;
  highlightColor?: THREE.ColorRepresentation;
  rimColor?: THREE.ColorRepresentation;
  rimStrength?: number;
  emissiveColor?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  map?: THREE.Texture | null;
  side?: THREE.Side;
}

export interface SharedLightingUniforms {
  uLightDir: { value: THREE.Vector3 };
  uDynamicLightPos: { value: THREE.Vector3 };
  uDynamicLightColor: { value: THREE.Color };
  uDynamicLightIntensity: { value: number };
}

export const SHARED_CEL_LIGHTING: SharedLightingUniforms = {
  // Cool high-angle skylight from upper-left matching the 90s anime reference artwork
  uLightDir: { value: new THREE.Vector3(-0.42, 0.84, 0.34).normalize() },
  uDynamicLightPos: { value: new THREE.Vector3(0, 1.5, 0) },
  uDynamicLightColor: { value: new THREE.Color('#ffaa44') },
  uDynamicLightIntensity: { value: 0.0 },
};

const CEL_VERTEX_SHADER = /* glsl */ `
  uniform vec2 uMapRepeat;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec2 vUv;

  void main() {
    vUv = uv * uMapRepeat;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const CEL_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uBaseColor;
  uniform vec3 uShadowColor;
  uniform vec3 uHighlightColor;
  uniform vec3 uRimColor;
  uniform float uRimStrength;
  uniform vec3 uEmissiveColor;
  uniform float uEmissiveIntensity;
  uniform float uFlash;
  uniform sampler2D uMap;
  uniform float uUseMap;

  uniform vec3 uLightDir;
  uniform vec3 uDynamicLightPos;
  uniform vec3 uDynamicLightColor;
  uniform float uDynamicLightIntensity;

  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec2 vUv;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uLightDir);

    float ndotl = dot(N, L);

    // 3-band crisp 90s anime cel lighting ramp
    float midBand = smoothstep(0.10, 0.16, ndotl);
    float hiBand = smoothstep(0.56, 0.62, ndotl);

    vec3 texColor = uUseMap > 0.5 ? texture2D(uMap, vUv).rgb : vec3(1.0);
    vec3 shaded = mix(uShadowColor, uBaseColor, midBand);
    shaded = mix(shaded, uHighlightColor, hiBand);
    shaded *= texColor;

    // Crisp cel rim highlight along upper/lit grazing edge
    float fresnel = 1.0 - max(dot(N, V), 0.0);
    float rimMask = smoothstep(0.62, 0.72, fresnel) * smoothstep(-0.2, 0.45, N.y + 0.35);
    shaded += uRimColor * rimMask * uRimStrength;

    // Dynamic arena combat glow (parry gold / laser amber / reflected cyan)
    if (uDynamicLightIntensity > 0.005) {
      vec3 toLight = uDynamicLightPos - vWorldPos;
      float dist = length(toLight);
      float atten = 1.0 / (1.0 + dist * dist * 0.055);
      float dynNdotL = max(dot(N, normalize(toLight)), 0.0);
      float dynBand = smoothstep(0.05, 0.35, dynNdotL);
      shaded += uDynamicLightColor * atten * (0.28 + 0.72 * dynBand) * uDynamicLightIntensity;
    }

    // Emissive accent (visor, energy cores)
    shaded += uEmissiveColor * uEmissiveIntensity;

    // Hit flash (pure crisp anime white-cyan flash)
    shaded = mix(shaded, vec3(1.45, 1.5, 1.6), clamp(uFlash, 0.0, 1.0));

    gl_FragColor = vec4(shaded, 1.0);
  }
`;

const FALLBACK_WHITE_TEXTURE = (() => {
  const data = new Uint8Array([255, 255, 255, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
})();

/**
 * Creates a custom 3-band GLSL cel-shaded ShaderMaterial synchronized with
 * the global scene skylight and dynamic combat point-light uniforms.
 */
export function createCelMaterial(opts: CelMaterialOptions): THREE.ShaderMaterial {
  const base = new THREE.Color(opts.baseColor);
  const shadow = opts.shadowColor
    ? new THREE.Color(opts.shadowColor)
    : base.clone().multiply(new THREE.Color(0.46, 0.5, 0.62));
  const highlight = opts.highlightColor
    ? new THREE.Color(opts.highlightColor)
    : base.clone().lerp(new THREE.Color('#c8dced'), 0.24);
  const rim = new THREE.Color(opts.rimColor ?? '#98c4e0');
  const emissive = new THREE.Color(opts.emissiveColor ?? '#000000');

  return new THREE.ShaderMaterial({
    vertexShader: CEL_VERTEX_SHADER,
    fragmentShader: CEL_FRAGMENT_SHADER,
    side: opts.side ?? THREE.FrontSide,
    uniforms: {
      uBaseColor: { value: base },
      uShadowColor: { value: shadow },
      uHighlightColor: { value: highlight },
      uRimColor: { value: rim },
      uRimStrength: { value: opts.rimStrength ?? 0.32 },
      uEmissiveColor: { value: emissive },
      uEmissiveIntensity: { value: opts.emissiveIntensity ?? 0.0 },
      uFlash: { value: 0.0 },
      uMap: { value: opts.map ?? FALLBACK_WHITE_TEXTURE },
      uMapRepeat: { value: opts.map ? opts.map.repeat.clone() : new THREE.Vector2(1, 1) },
      uUseMap: { value: opts.map ? 1.0 : 0.0 },
      uLightDir: SHARED_CEL_LIGHTING.uLightDir,
      uDynamicLightPos: SHARED_CEL_LIGHTING.uDynamicLightPos,
      uDynamicLightColor: SHARED_CEL_LIGHTING.uDynamicLightColor,
      uDynamicLightIntensity: SHARED_CEL_LIGHTING.uDynamicLightIntensity,
    },
  });
}

const OUTLINE_VERTEX_SHADER = /* glsl */ `
  uniform float uThickness;
  void main() {
    vec3 displaced = position + normal * uThickness;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

const OUTLINE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  void main() {
    gl_FragColor = vec4(uColor, 1.0);
  }
`;

/**
 * Adds a crisp inverted-hull dark ink outline shell to a mesh for bold 90s anime
 * character & mecha contours alongside the screen-space Sobel edge pass.
 */
export function addInkOutline(
  mesh: THREE.Mesh,
  thickness = 0.032,
  color: THREE.ColorRepresentation = '#0d1219',
): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    vertexShader: OUTLINE_VERTEX_SHADER,
    fragmentShader: OUTLINE_FRAGMENT_SHADER,
    side: THREE.BackSide,
    uniforms: {
      uThickness: { value: thickness },
      uColor: { value: new THREE.Color(color) },
    },
  });
  const outline = new THREE.Mesh(mesh.geometry, mat);
  outline.name = `${mesh.name}_outline`;
  outline.layers.set(2);
  mesh.add(outline);
  return outline;
}

/**
 * Procedurally paints a crisp hand-inked 90s anime cracked concrete deck texture.
 */
export function createConcreteDeckTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Base neutral multiply tone (actual hue comes from cel material)
  ctx.fillStyle = '#dcdcdc';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle wet rain-slicked concrete mottling
  let seed = 4219;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < 160; i++) {
    const x = rand() * canvas.width;
    const y = rand() * canvas.height;
    const r = 18 + rand() * 75;
    const shade = Math.floor(195 + rand() * 48);
    ctx.fillStyle = `rgba(${shade}, ${shade + 2}, ${shade + 6}, 0.16)`;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.4, r * 0.7, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Expansion joint concrete slab lines (crisp dark ink)
  ctx.strokeStyle = 'rgba(20, 26, 36, 0.72)';
  ctx.lineWidth = 2.5;
  for (let x = 0; x <= canvas.width; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvas.height);
    ctx.stroke();
  }
  ctx.lineWidth = 1.8;
  for (let y = 128; y < canvas.height; y += 128) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
  }

  // Hand-inked anime fracture cracks across concrete slabs
  ctx.strokeStyle = 'rgba(14, 18, 24, 0.88)';
  for (let c = 0; c < 34; c++) {
    let cx = rand() * canvas.width;
    let cy = rand() * canvas.height;
    let angle = rand() * Math.PI * 2;
    const segs = 4 + Math.floor(rand() * 7);
    ctx.lineWidth = 1.4 + rand() * 1.6;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < segs; s++) {
      angle += (rand() - 0.5) * 1.25;
      const len = 12 + rand() * 34;
      cx += Math.cos(angle) * len;
      cy += Math.sin(angle) * len;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }

  // Edge dark wear near top & bottom water curbs
  const topGrad = ctx.createLinearGradient(0, 0, 0, 56);
  topGrad.addColorStop(0, 'rgba(18, 26, 36, 0.52)');
  topGrad.addColorStop(1, 'rgba(18, 26, 36, 0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, canvas.width, 56);

  const botGrad = ctx.createLinearGradient(0, canvas.height - 56, 0, canvas.height);
  botGrad.addColorStop(0, 'rgba(18, 26, 36, 0)');
  botGrad.addColorStop(1, 'rgba(18, 26, 36, 0.56)');
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, canvas.height - 56, canvas.width, 56);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(1, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Weathered muted yellow-black 45-degree diagonal hazard stripe texture for rail curbs.
 * Square 128x128 tile repeated evenly along curb length for crisp non-smeared chevrons.
 */
export function createHazardStripeTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#20262e';
  ctx.fillRect(0, 0, size, size);

  // Seamless 45-degree diagonal weathered ochre-amber stripes (1 full bold chevron per tile)
  ctx.fillStyle = '#bd7f26';
  const period = 128;
  const stripeW = 58;
  for (let offset = -size; offset < size * 2; offset += period) {
    ctx.beginPath();
    ctx.moveTo(offset, size);
    ctx.lineTo(offset + stripeW, size);
    ctx.lineTo(offset + stripeW + size, 0);
    ctx.lineTo(offset + size, 0);
    ctx.closePath();
    ctx.fill();
  }

  // Subtle dark grit & edge ink borders
  let seed = 991;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 65; i++) {
    ctx.fillStyle = `rgba(18, 24, 32, ${0.14 + rand() * 0.22})`;
    ctx.fillRect(rand() * size, rand() * size, 3 + rand() * 10, 2 + rand() * 4);
  }

  ctx.strokeStyle = '#0d1218';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 2);
  ctx.lineTo(size, 2);
  ctx.moveTo(0, size - 2);
  ctx.lineTo(size, size - 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(58, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Hand-inked 90s anime mecha armor panel seam & rivet detail texture for 03 // RAIL WARDEN.
 */
export function createMechaArmorTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#e4e8ec';
  ctx.fillRect(0, 0, size, size);

  // Crisp mechanical panel line borders
  ctx.strokeStyle = 'rgba(14, 20, 28, 0.85)';
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 10, size - 20, size - 20);

  // Diagonal chamfer seam lines
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(10, 74);
  ctx.lineTo(74, 74);
  ctx.lineTo(96, 96);
  ctx.lineTo(size - 10, 96);
  ctx.moveTo(10, 184);
  ctx.lineTo(size - 72, 184);
  ctx.lineTo(size - 50, 206);
  ctx.lineTo(size - 10, 206);
  ctx.moveTo(128, 10);
  ctx.lineTo(128, 96);
  ctx.stroke();

  // Recessed vent louvers
  ctx.fillStyle = 'rgba(18, 24, 34, 0.72)';
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(32, 114 + i * 13, 56, 6);
  }

  // Corner bolts / rivets
  const rivets = [
    [22, 22],
    [size - 22, 22],
    [22, size - 22],
    [size - 22, size - 22],
    [116, 22],
    [140, 22],
  ];
  for (const [rx, ry] of rivets) {
    ctx.beginPath();
    ctx.arc(rx, ry, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle rain grime streak
  const grime = ctx.createLinearGradient(0, 0, 0, size);
  grime.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
  grime.addColorStop(1, 'rgba(18, 26, 36, 0.18)');
  ctx.fillStyle = grime;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Hand-inked vertical cracked concrete pillar texture.
 */
export function createPillarCrackTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#dedede';
  ctx.fillRect(0, 0, 256, 512);

  // Formwork horizontal seams
  ctx.strokeStyle = 'rgba(20, 26, 36, 0.55)';
  ctx.lineWidth = 2;
  for (let y = 85; y < 512; y += 85) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }

  // Stylized anime cracks
  ctx.strokeStyle = 'rgba(12, 16, 22, 0.9)';
  const cracks = [
    [
      [42, 490],
      [62, 420],
      [48, 365],
      [84, 305],
      [75, 250],
    ],
    [
      [190, 440],
      [165, 390],
      [182, 340],
      [148, 290],
    ],
    [
      [28, 180],
      [70, 150],
      [96, 118],
    ],
  ];
  for (const crack of cracks) {
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    crack.forEach(([x, y], idx) => {
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  // Rain streaks & dark water base stain
  const baseGrad = ctx.createLinearGradient(0, 380, 0, 512);
  baseGrad.addColorStop(0, 'rgba(18, 26, 36, 0)');
  baseGrad.addColorStop(1, 'rgba(14, 22, 32, 0.6)');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 380, 256, 132);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
