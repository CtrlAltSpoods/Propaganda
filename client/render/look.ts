/**
 * The two looks of the game.
 *
 *  - poster:  flat inks in three tones, black key lines, halftone shadows and
 *             paper grain. Used for the built-in maps.
 *  - natural: the map's own materials, lit and tone mapped plainly. Used for
 *             imported maps, which may be realistic.
 */
import * as THREE from 'three';
import { INK } from '../../shared/palette.ts';
import type { MapDef, MapLook, MapStyle } from '../../shared/types.ts';

export type Style = MapStyle;

/** Absent means poster; the importer marks imported maps natural. */
export function styleFor(def: MapDef): Style {
  return def.look.style === 'natural' ? 'natural' : 'poster';
}

// ---------------------------------------------------------------- materials

/** Per-vertex surface kind, stored in the `aSurf` attribute. */
export const SURF = { matte: 0, metal: 1, glow: 2, glass: 3 } as const;

let gradient: THREE.DataTexture | null = null;

/** Three flat tones: unlit, half lit, fully lit. */
export function toonGradient(): THREE.DataTexture {
  if (!gradient) {
    gradient = new THREE.DataTexture(new Uint8Array([0, 0, 150, 255]), 4, 1, THREE.RedFormat);
    gradient.minFilter = gradient.magFilter = THREE.NearestFilter;
    gradient.generateMipmaps = false;
    gradient.needsUpdate = true;
  }
  return gradient;
}

/** Teaches a built-in material about `aSurf`: metal sheen and glowing parts. */
function patchSurface<T extends THREE.Material>(mat: T, style: Style): T {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSurf;\nattribute vec2 aPbr;\nvarying float vSurf;\nvarying vec2 vPbr;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = aSurf;\nvPbr = aPbr;');
    let frag = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSurf;\nvarying vec2 vPbr;');
    const metal = 'float surfMetal = step(0.5, vSurf) * step(vSurf, 1.5);';
    const glow = 'float surfGlow = step(1.5, vSurf) * step(vSurf, 2.5);';
    if (style === 'poster') {
      // A fixed band of sheen in view space reads as printed metal.
      frag = frag.replace(
        '#include <opaque_fragment>',
        `${metal}\n${glow}
        vec3 surfHalf = normalize(normalize(vViewPosition) + vec3(0.35, 0.8, 0.45));
        float surfSheen = step(0.9, dot(normalize(normal), surfHalf));
        outgoingLight += surfMetal * surfSheen * 0.22;
        outgoingLight = mix(outgoingLight, diffuseColor.rgb * 1.1, surfGlow);
        #include <opaque_fragment>`,
      );
    } else {
      frag = frag
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
          // Per-part values; geometry without them keeps the material's own.
          if (vPbr.x > 0.0) { roughnessFactor = vPbr.x; metalnessFactor = vPbr.y; }`,
        )
        .replace(
          '#include <opaque_fragment>',
          `${glow}\noutgoingLight = mix(outgoingLight, diffuseColor.rgb * 1.6, surfGlow);\n#include <opaque_fragment>`,
        );
    }
    shader.fragmentShader = frag;
  };
  mat.customProgramCacheKey = () => `surf-${style}`;
  return mat;
}

export interface Materials {
  style: Style;
  /** For merged Part geometry: vertex colours plus `aSurf`. */
  opaque: THREE.Material;
  glass: THREE.Material;
  /** For flat textured things such as posters. */
  textured(map: THREE.Texture): THREE.Material;
  dispose(): void;
}

export function createMaterials(style: Style): Materials {
  const made: THREE.Material[] = [];
  const keep = <T extends THREE.Material>(m: T): T => (made.push(m), m);
  if (style === 'poster') {
    const g = toonGradient();
    return {
      style,
      opaque: keep(patchSurface(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: g }), style)),
      glass: keep(new THREE.MeshToonMaterial({
        vertexColors: true, gradientMap: g, transparent: true, opacity: 0.38, depthWrite: false,
      })),
      textured: (map) => keep(new THREE.MeshToonMaterial({
        map, gradientMap: g, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      })),
      dispose: () => made.forEach((m) => m.dispose()),
    };
  }
  return {
    style,
    opaque: keep(patchSurface(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 }), style)),
    glass: keep(new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.3, depthWrite: false,
    })),
    textured: (map) => keep(new THREE.MeshStandardMaterial({
      map, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    })),
    dispose: () => made.forEach((m) => m.dispose()),
  };
}

// ---------------------------------------------------------------------- sky

export interface Sky {
  mesh: THREE.Mesh;
  set(look: MapLook, style: Style): void;
}

export function createSky(): Sky {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(INK.teal) },
      uHorizon: { value: new THREE.Color(INK.cream) },
      uGround: { value: new THREE.Color(INK.cream) },
      uSun: { value: new THREE.Color('#fff0cf') },
      uSunDir: { value: new THREE.Vector3(0.5, 1, 0.35).normalize() },
      uRays: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop, uHorizon, uGround, uSun, uSunDir;
      uniform float uRays;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 col = mix(uHorizon, uTop, smoothstep(0.0, 0.55, d.y));
        col = mix(col, uGround, smoothstep(0.0, -0.12, d.y));
        float c = dot(d, uSunDir);
        // Poster sunburst: flat alternating wedges around the sun.
        vec3 side = normalize(cross(uSunDir, vec3(0.0, 1.0, 0.0001)));
        vec3 up = cross(side, uSunDir);
        float ang = atan(dot(d, up), dot(d, side));
        float wedge = step(0.5, fract(ang * 14.0 / 6.2831853));
        float fade = smoothstep(0.1, 0.95, c) * smoothstep(-0.05, 0.12, d.y);
        col = mix(col, mix(col, uSun, 0.28), wedge * fade * uRays);
        // Soft glow for the natural look, a flat disc for the poster one.
        col += uSun * pow(max(c, 0.0), 180.0) * 0.5 * (1.0 - uRays);
        col = mix(col, uSun, smoothstep(0.9965, 0.9972, c) * uRays);
        col = mix(col, uSun, smoothstep(0.9985, 0.9995, c) * (1.0 - uRays));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  const u = mat.uniforms;
  return {
    mesh,
    set(look, style) {
      (u.uTop!.value as THREE.Color).set(look.skyTop);
      (u.uHorizon!.value as THREE.Color).set(look.skyHorizon);
      (u.uGround!.value as THREE.Color).set(look.fog);
      (u.uSun!.value as THREE.Color).set(look.sunColor);
      (u.uSunDir!.value as THREE.Vector3).set(...look.sunDir).normalize();
      u.uRays!.value = style === 'poster' ? 1 : 0;
    },
  };
}

// --------------------------------------------------------------- post pass

export interface PostSettings {
  /** Key line strength, 0 - 1. */
  ink: number;
  halftone: number;
  grain: number;
}

export interface Post {
  target: THREE.WebGLRenderTarget;
  setSize(w: number, h: number, samples: number): void;
  setStyle(style: Style, s: PostSettings, exposure: number): void;
  /** Draws the target to the screen. */
  draw(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, fog: THREE.Fog | null): void;
  dispose(): void;
}

function makeTarget(w: number, h: number, samples: number): THREE.WebGLRenderTarget {
  const t = new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType, samples, depthBuffer: true,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
  });
  t.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
  t.depthTexture.minFilter = t.depthTexture.magFilter = THREE.NearestFilter;
  return t;
}

/** How many whole texels apart the key line pass samples, for a target this tall. */
export function inkStep(height: number): number {
  return Math.max(1, Math.round(height / 900));
}

/**
 * How much thicker than on a desktop screen a key line is, for a target this
 * tall: 0 from 900 rows up, 1 for twice as thick, and so on.
 */
export function inkThin(height: number): number {
  return Math.max(0, 900 / Math.max(1, height) - 1);
}

export function createPost(): Post {
  let target = makeTarget(4, 4, 0);
  let samples = 0;
  const mat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: {
      tColor: { value: null }, tDepth: { value: null },
      uTexel: { value: new THREE.Vector2(1, 1) },
      uNear: { value: 0.1 }, uFar: { value: 300 },
      /** Angle one pixel covers, for a line weight that ignores resolution. */
      uPix: { value: 0.001 },
      uFog: { value: new THREE.Vector2(30, 120) },
      uInk: { value: 1 }, uHalftone: { value: 1 }, uGrain: { value: 1 },
      uInkColor: { value: new THREE.Color(INK.black) },
      uNatural: { value: 0 },
      uScale: { value: 1 },
      uStep: { value: 1 },
      uThin: { value: 0 },
      uExposure: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tColor, tDepth;
      uniform vec2 uTexel, uFog;
      uniform float uNear, uFar, uPix, uInk, uHalftone, uGrain, uNatural, uScale, uStep, uThin, uExposure;
      uniform vec3 uInkColor;
      varying vec2 vUv;

      // 1 / distance. Planes are straight lines in this, so only creases and
      // silhouettes show up in its second derivative.
      float inv(vec2 uv) {
        float z = texture2D(tDepth, uv).x * 2.0 - 1.0;
        return ((uFar + uNear) - z * (uFar - uNear)) / (2.0 * uNear * uFar);
      }
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      vec3 aces(vec3 x) {
        return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
      }
      vec3 toSrgb(vec3 c) {
        return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      }

      void main() {
        // Texel centres come from the pixel itself. The screen's viewport can
        // be a pixel larger than the target when the window size times the
        // pixel ratio is not whole, and stretched coordinates then drift
        // across texel borders, which the key lines read as a crease.
        vec2 uv = gl_FragCoord.xy * uTexel;
        vec3 col = texture2D(tColor, uv).rgb;
        if (uNatural > 0.5) {
          col = aces(col * uExposure);
          float v = length(vUv - 0.5);
          col *= 1.0 - 0.18 * smoothstep(0.45, 0.85, v);
          gl_FragColor = vec4(toSrgb(col), 1.0);
          return;
        }
        col = toSrgb(clamp(col * 1.12, 0.0, 1.0));

        // Key lines.
        // Whole texels only, so both neighbours sit the same distance away.
        vec2 o = uTexel * uStep;
        float c = inv(uv);
        float lap = inv(uv + vec2(o.x, 0.0)) + inv(uv - vec2(o.x, 0.0))
                  + inv(uv + vec2(0.0, o.y)) + inv(uv - vec2(0.0, o.y)) - 4.0 * c;
        float edge = smoothstep(0.45, 1.5, abs(lap) / c / (uPix * uStep));
        float dist = 1.0 / c;
        float far = smoothstep(uFog.x, uFog.y, dist);
        edge *= uInk * (1.0 - 0.8 * far);
        // A line cannot be thinner than a texel, so on a small screen it covers
        // more of a distant thing. There it is printed lighter instead.
        edge *= 1.0 - 0.72 * smoothstep(14.0, 42.0, uThin * dist);

        // Halftone dots thicken as a tone gets darker.
        float lum = dot(col, vec3(0.299, 0.587, 0.114));
        float cell = 5.0 * uScale;
        vec2 p = mat2(0.7071, -0.7071, 0.7071, 0.7071) * gl_FragCoord.xy / cell;
        float d = length(fract(p) - 0.5);
        float r = 0.62 * sqrt(clamp(1.0 - lum * 1.9, 0.0, 1.0));
        float dots = smoothstep(r, r - 0.12, d) * step(0.02, r);
        col *= 1.0 - 0.2 * dots * uHalftone * (1.0 - far);

        // Paper: warm stock, coarse grain, slightly uneven inking.
        float g = hash(floor(gl_FragCoord.xy / (2.0 * uScale)));
        col *= 1.0 - 0.06 * uGrain * (g - 0.5);
        col = mix(col, col * vec3(1.0, 0.98, 0.93), 0.5 * uGrain);

        col = mix(col, uInkColor, edge);
        float v = length(vUv - 0.5);
        col *= 1.0 - 0.16 * smoothstep(0.5, 0.9, v);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  const cam = new THREE.Camera();
  const u = mat.uniforms;

  return {
    get target() { return target; },
    setSize(w, h, s) {
      if (s !== samples) {
        target.depthTexture?.dispose();
        target.dispose();
        target = makeTarget(w, h, s);
        samples = s;
      } else {
        target.setSize(w, h);
      }
      (u.uTexel!.value as THREE.Vector2).set(1 / w, 1 / h);
      // Line and dot size follow the height, so the look holds at any resolution.
      u.uScale!.value = Math.max(1, h / 900);
      u.uStep!.value = inkStep(h);
      u.uThin!.value = inkThin(h);
    },
    setStyle(style, s, exposure) {
      u.uExposure!.value = exposure;
      u.uNatural!.value = style === 'natural' ? 1 : 0;
      u.uInk!.value = s.ink;
      u.uHalftone!.value = s.halftone;
      u.uGrain!.value = s.grain;
    },
    draw(renderer, camera, fog) {
      u.tColor!.value = target.texture;
      u.tDepth!.value = target.depthTexture;
      u.uNear!.value = camera.near;
      u.uFar!.value = camera.far;
      u.uPix!.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / target.height;
      if (fog) (u.uFog!.value as THREE.Vector2).set(fog.near, fog.far);
      renderer.setRenderTarget(null);
      renderer.render(scene, cam);
    },
    dispose() {
      target.depthTexture?.dispose();
      target.dispose();
      mat.dispose();
      quad.geometry.dispose();
    },
  };
}
