/**
 * The renderer. Built-in maps are drawn as retro posters; imported maps that
 * ask for the natural look keep their own materials and lighting.
 */
import * as THREE from 'three';
import { PERSON } from '../../shared/constants.ts';
import { DEFAULT_HUNTER } from '../../shared/hunters.ts';
import { INK } from '../../shared/palette.ts';
import { choicesKey } from '../../shared/maps/glb-assets.ts';
import { activeProps } from '../../shared/maps/index.ts';
import { getProp } from '../../shared/props/catalog.ts';
import type { ActiveProp, LoadedMap, MapDef, MapLook, Vec3 } from '../../shared/types.ts';
import type { Frame, GameRenderer, GlbVisual, Quality, ScreenBox } from '../contracts.ts';
import { wantsLite } from '../net/packs.ts';
import { createAssetSheet, disposeObject } from './assets.ts';
import { Cast, hunterFigure } from './characters.ts';
import { Effects } from './effects.ts';
import { Eggs } from './eggs.ts';
import { loadGlbVisual } from './glb.ts';
import { hunterKit, hunterOf } from './hunters/index.ts';
import { Icons } from './icons.ts';
import { createMaterials, createPost, createSky, isRealistic, styleFor, type Materials, type Style } from './look.ts';
import { MENU_FRAME, MENU_ID, MENU_STILL, menuCast, menuStage } from './menu-stage.ts';
import { People } from './people.ts';
import { findProbes, Probes, probeShare } from './probes.ts';
import { Sight, sightSwitch } from './sight.ts';
import { coverOf, Falling, veiledSky } from './weather.ts';
import { ViewModel } from './viewmodel.ts';
import { World } from './world.ts';

export { drawPoster, posterDataUrl, POSTER_FONT } from './posters.ts';

interface QualitySpec {
  pixelRatio: number;
  samples: number;
  shadow: number;
  lamps: number;
  /** Share of the full draw distance. */
  reach: number;
  anisotropy: number;
}

const QUALITY: Record<Quality, QualitySpec> = {
  low: { pixelRatio: 0.8, samples: 0, shadow: 0, lamps: 4, reach: 0.6, anisotropy: 1 },
  medium: { pixelRatio: 1.25, samples: 0, shadow: 2048, lamps: 8, reach: 1, anisotropy: 4 },
  high: { pixelRatio: 2, samples: 4, shadow: 4096, lamps: 12, reach: 1, anisotropy: 8 },
};

/** What a realistic map adds, by quality. Other maps never read this. */
interface RealSpec {
  /** Lamps lit at once, and how many of them cast shadows. */
  lamps: number;
  lampShadows: number;
  lampShadowSize: number;
  /** Frames between redrawing a lamp's shadows. */
  lampShadowEvery: number;
  /** Frames between redrawing the sun's shadows. 0 draws them once, of the map alone: nothing that moves casts one. */
  sunEvery: number;
  /** Width of a probe's sharpest picture, and how often light bounces before it is kept. */
  probeSide: number;
  bounces: number;
  /** How strongly a room's ambient light makes up for its lamps that get no light. */
  makeUp: number;
  /** Strength of the corner shading. */
  shade: number;
}

const REAL: Record<Quality, RealSpec> = {
  low: { lamps: 2, lampShadows: 0, lampShadowSize: 256, lampShadowEvery: 1, sunEvery: 0, probeSide: 64, bounces: 2, makeUp: 2, shade: 0 },
  medium: { lamps: 5, lampShadows: 1, lampShadowSize: 512, lampShadowEvery: 2, sunEvery: 2, probeSide: 64, bounces: 3, makeUp: 0, shade: 0.85 },
  high: { lamps: 8, lampShadows: 2, lampShadowSize: 1024, lampShadowEvery: 1, sunEvery: 1, probeSide: 128, bounces: 3, makeUp: 0, shade: 0.85 },
};

/** The most pixels the menu's scene may use to be drawn sharper than the quality setting asks. */
const MENU_PIXELS = 2_000_000;

/** The fewest rows worth drawing, where the screen has them. */
const MIN_ROWS = 540;

interface Stage {
  map: LoadedMap;
  style: Style;
  mats: Materials;
  world: World;
  cast: Cast;
  effects: Effects;
  /** Prop Heist: made with the first frame that has any. */
  eggs: Eggs | null;
  glb: GlbVisual | null;
  env: THREE.WebGLRenderTarget | null;
  /** A realistic map's ambient light: pictures of its own lit rooms. No other ambient light is added. */
  probes: Probes | null;
  /** Which of its rooms see each other, when the map says where its rooms are. */
  sight: Sight | null;
  /** Rain or snow, on a map that asks for it. */
  weather: Falling | null;
}

function disposeGlb(glb: GlbVisual): void {
  const seen = new Set<THREE.Material>();
  disposeObject(glb.scenery, seen);
  glb.props.forEach((o) => disposeObject(o, seen));
}

export function createRenderer(canvas: HTMLCanvasElement): GameRenderer {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  gl.autoClear = false;
  gl.info.autoReset = false;
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const overlay = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 300);
  camera.rotation.order = 'YXZ';
  const sky = createSky();
  const hemi = new THREE.HemisphereLight('#ffffff', '#806040', 1);
  const sun = new THREE.DirectionalLight('#ffffff', 2);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  const fog = new THREE.Fog(INK.cream, 30, 120);
  scene.fog = fog;
  scene.add(sky.mesh, hemi, sun, sun.target);

  const post = createPost();
  const view = new ViewModel();
  const icons = new Icons();
  const iconMats = createMaterials('poster');
  const pmrem = new THREE.PMREMGenerator(gl);

  let quality: Quality = 'medium';
  /** Realistic characters, loaded with the first realistic map and kept. */
  let people: { lite: boolean; pack: Promise<People | null> } | null = null;
  let stage: Stage | null = null;
  let loadId = 0;
  let showcasing = false;
  /** Frames drawn before anything was loaded: the page itself is shown first. */
  let waited = 0;
  let menuTime = 0;
  let menuSharp = true;
  let menuBox: ScreenBox | null = null;
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let time = 0;
  let orbit = 0;
  let fps = 60;
  let width = 0, height = 0, ratio = 0;
  let drawCalls = 0, triangles = 0;
  let firstPerson = false;
  let probeRun = 0;
  let frameNo = 0;

  function fit(force = false): void {
    const q = QUALITY[quality];
    const w = Math.max(1, canvas.clientWidth || canvas.width);
    const h = Math.max(1, canvas.clientHeight || canvas.height);
    const dpr = window.devicePixelRatio || 1;
    let r = quality === 'low' ? Math.min(dpr, 1) * q.pixelRatio : Math.min(dpr, q.pixelRatio);
    // A phone held sideways is only a few hundred points tall. Below this many
    // rows the picture falls apart, so a sharp screen lends some of its pixels.
    r = Math.max(r, Math.min(dpr, MIN_ROWS / h));
    // The menu's scene is small and light, so it is drawn sharp where that proves no trouble.
    if (menuSharp && quality !== 'low' && stage?.map.def.id === MENU_ID) r = Math.max(r, Math.min(dpr, 2, Math.sqrt(MENU_PIXELS / (w * h))));
    if (!force && w === width && h === height && r === ratio) return;
    width = w; height = h; ratio = r;
    gl.setPixelRatio(r);
    gl.setSize(w, h, false);
    post.setSize(Math.max(1, Math.floor(w * r)), Math.max(1, Math.floor(h * r)), q.samples);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function applyLook(look: MapLook, def: MapDef, style: Style, env: THREE.Texture | null): void {
    const q = QUALITY[quality];
    const natural = style === 'natural';
    sky.set(veiledSky(look, def.weather), style);
    fog.color.set(look.fog);
    fog.near = look.fogNear;
    fog.far = look.fogFar;
    hemi.color.set(look.ambientSky);
    hemi.groundColor.set(look.ambientGround);
    // Natural maps take most of their ambient light from the sky image instead.
    const real = stage?.probes ? REAL[quality] : null;
    hemi.intensity = real ? 0 : natural && env ? look.ambientIntensity * 0.25 : look.ambientIntensity;
    if (stage?.probes) stage.probes.intensity = look.ambientIntensity;
    scene.environment = natural ? env : null;
    scene.environmentIntensity = look.ambientIntensity;
    sun.color.set(look.sunColor);
    sun.intensity = look.sunIntensity;

    const min = new THREE.Vector3(...def.bounds.min), max = new THREE.Vector3(...def.bounds.max);
    const centre = min.clone().add(max).multiplyScalar(0.5);
    const radius = Math.min(90, min.distanceTo(max) / 2);
    const dir = new THREE.Vector3(...look.sunDir).normalize();
    sun.position.copy(centre).addScaledVector(dir, radius * 1.6);
    sun.target.position.copy(centre);
    const cam = sun.shadow.camera;
    cam.left = cam.bottom = -radius;
    cam.right = cam.top = radius;
    cam.near = 0.5;
    cam.far = radius * 3.4;
    cam.updateProjectionMatrix();
    // Indoors the sun must stop at the walls, so a realistic map keeps a small shadow map even on Low.
    const shadow = q.shadow || (isRealistic(def) ? 1024 : 0);
    sun.castShadow = shadow > 0;
    // Under a low sun, ground is striped by its own shadow unless it is held off by more than a pixel of the map.
    sun.shadow.normalBias = isRealistic(def) && shadow ? Math.max(0.035, (3 * radius) / shadow) : 0.035;
    // A realistic map's sun shadows are redrawn every few frames only; see draw().
    sun.shadow.autoUpdate = !real;
    if (shadow && sun.shadow.mapSize.x !== shadow) {
      sun.shadow.mapSize.set(shadow, shadow);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }

    camera.far = Math.max(120, Math.max(look.fogFar * 1.15, natural ? radius * 4 : 0) * q.reach);
    camera.updateProjectionMatrix();
    post.setStyle(style, { ink: 1, halftone: quality === 'low' ? 0.6 : 1, grain: 1 }, look.exposure ?? 1, real?.shade ?? 0);
    view.setLook(stage?.mats ?? iconMats, look.ambientSky, look.ambientGround, look.ambientIntensity, look.sunColor, look.sunIntensity, natural ? env : null);
    view.setRealistic(stage?.probes ?? null);
    if (real) stage!.world.setLampLights(real.lamps, real.lampShadows, real.lampShadowSize, real.lampShadowEvery);
    else stage?.world.setLampBudget(q.lamps);
    stage?.glb?.scenery.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
        const tex = (mat as THREE.MeshStandardMaterial).map;
        if (tex && tex.anisotropy !== q.anisotropy) {
          tex.anisotropy = q.anisotropy;
          tex.needsUpdate = true;
        }
      }
    });
  }

  /**
   * Lights a realistic map by its own reflection: a picture of each lit room,
   * taken from its probe, becomes that room's ambient light. Each round adds
   * one more bounce, so sunlight on a floor ends up warming the ceiling. The
   * pictures are taken a probe at a time between frames, so a big map does not
   * freeze the page while it loads.
   */
  async function takeProbes(s: Stage): Promise<void> {
    const probes = s.probes;
    if (!probes) return;
    const run = ++probeRun;
    const at = new THREE.Vector3();
    for (let bounce = 0; bounce < REAL[quality].bounces; bounce++) {
      for (let i = 0; i < probes.count; i++) {
        if (stage !== s || s.probes !== probes || run !== probeRun) return;
        at.set(...probes.specs[i]!.pos);
        // Only the map itself: players and effects come and go.
        s.cast.group.visible = s.effects.group.visible = false;
        const eggs = s.eggs?.group, shown = eggs?.visible ?? false;
        if (eggs) eggs.visible = false;
        sky.mesh.position.copy(at);
        sky.mesh.scale.setScalar(camera.far * 0.9);
        sky.mesh.updateMatrixWorld();
        const lit = fog.far;
        fog.far = 1e6;
        s.world.aimLamps(at.toArray() as Vec3, 0, true, REAL[quality].makeUp);
        s.world.showAll();
        // The sun's shadows of the map alone: taken here, where nothing that moves is in the picture.
        if (bounce === 0 && i === 0) sun.shadow.needsUpdate = true;
        const cube = pmrem.fromScene(scene, 0, 0.05, camera.far, { position: at, size: 256 });
        probes.store(gl, i, cube as unknown as THREE.WebGLCubeRenderTarget);
        cube.dispose();
        fog.far = lit;
        s.cast.group.visible = s.effects.group.visible = true;
        if (eggs) eggs.visible = shown;
        // The wait for the pictures is also spent working out which rooms see which.
        if (s.sight && !s.sight.done) s.sight.step(30);
        if (probes.count > 2) await new Promise((done) => setTimeout(done));
      }
      probes.swap();
    }
  }

  function dropStage(): void {
    if (!stage) return;
    scene.remove(stage.world.group, stage.cast.group, stage.effects.group);
    overlay.remove(stage.cast.tags);
    stage.effects.dispose();
    stage.eggs?.dispose();
    stage.cast.dispose();
    stage.world.dispose();
    stage.mats.dispose();
    stage.env?.dispose();
    stage.probes?.dispose();
    stage.sight?.dispose();
    if (stage.weather) {
      scene.remove(stage.weather.mesh);
      stage.weather.dispose();
    }
    if (stage.glb) disposeGlb(stage.glb);
    stage = null;
  }

  async function loadMap(map: LoadedMap, active: ActiveProp[]): Promise<void> {
    const id = ++loadId;
    let glb: GlbVisual | null = null;
    if (map.def.glbUrl) {
      try {
        // The importer reuses this WebGL context to decode compressed textures.
        glb = await loadGlbVisual(map.def.glbUrl, gl, map.def.propChoices);
      } catch (err) {
        console.warn('Map visuals failed to load; showing collision shapes instead.', err);
      }
    }
    let cast: People | null = null;
    if (isRealistic(map.def)) {
      // The same choice the lobby made when it downloaded them.
      const lite = wantsLite(quality);
      if (people?.lite !== lite) {
        void people?.pack.then((p) => p?.dispose());
        people = {
          lite,
          pack: People.load(gl, lite).catch((err) => {
            console.warn('Realistic people failed to load; drawing the simple ones.', err);
            return null;
          }),
        };
      }
      cast = await people.pack;
    }
    if (id !== loadId) {
      if (glb) disposeGlb(glb);
      return;
    }
    dropStage();
    const style = styleFor(map.def);
    const mats = createMaterials(style);
    const real = isRealistic(map.def);
    // The map's roofs seen from above: what is out of doors, for the light and for the weather.
    const cover = real || map.def.weather ? coverOf(map.triangles ?? new Float32Array(0), map.def.bounds) : undefined;
    const probes = real ? new Probes(findProbes(glb?.scenery ?? null, map.def), map.def.bounds, REAL[quality].probeSide, cover) : null;
    const world = new World(map, active, glb, mats, real, probes?.specs ?? []);
    const actors = new Cast(world, mats, cast, probes ? (o) => probes.patchAll(o) : null);
    const effects = new Effects(world, actors, mats, real);
    if (probes) {
      probes.begin(gl);
      probes.patchAll(world.group);
      probes.patchAll(effects.group);
      for (const m of [mats.opaque, mats.glass]) probes.patch(m);
      world.zoneOf = (p) => probeShare(probes.specs, p).a;
    }
    const sight = probes && map.triangles && probes.specs.some((s) => s.half) ? new Sight(probes.specs, map.triangles) : null;
    if (probes) world.setSight(sight, probes.specs);
    sight?.farmOut(map.triangles!);
    let env: THREE.WebGLRenderTarget | null = null;
    if (style === 'natural' && !real) {
      // The sky itself is the ambient light for physically based materials.
      sky.set(map.def.look, style);
      const skyScene = new THREE.Scene();
      const dome = sky.mesh.clone();
      dome.position.set(0, 0, 0);
      dome.scale.setScalar(50);
      skyScene.add(dome);
      env = pmrem.fromScene(skyScene, 0.02, 1, 100);
    }
    const weather = map.def.weather ? new Falling(map.def.weather, cover!, map.def.look) : null;
    if (weather) {
      weather.setQuality(quality);
      scene.add(weather.mesh);
    }
    stage = { map, style, mats, world, cast: actors, effects, eggs: null, glb, env, probes, sight, weather };
    scene.add(world.group, actors.group, effects.group);
    overlay.add(actors.tags);
    fit(true);
    applyLook(map.def.look, map.def, style, env?.texture ?? null);
    // Compile now, so the first visible frame does not hitch.
    gl.compile(scene, camera);
    if (probes) await takeProbes(stage);
    if (id !== loadId) return;
    showcasing = false;
  }

  function draw(dt: number, frame: Frame | null): void {
    fit();
    time += dt;
    if (dt > 0) fps += (1 / dt - fps) * Math.min(1, dt * 4);
    firstPerson = !!frame?.viewModel;
    camera.updateMatrixWorld();
    sky.mesh.position.copy(camera.position);
    sky.mesh.scale.setScalar(camera.far * 0.9);
    if (stage) {
      stage.world.highlight(frame ? frame.highlightProp : -1, frame?.highlightAt);
      stage.world.update(dt, camera.position, time);
      const every = REAL[quality].sunEvery;
      if (stage.probes && every && ++frameNo % every === 0) sun.shadow.needsUpdate = true;
      if (stage.sight) {
        const eye = camera.position.toArray() as Vec3;
        // The rooms round the player come first and get more of the frame; the rest is filled in slowly.
        if (!stage.sight.done) stage.sight.step(sightSwitch.hurry ? 60_000 : stage.sight.urgent ? 5 : 2, eye);
        stage.world.cull(eye);
      }
      stage.cast.update(frame?.players ?? [], frame?.decoys ?? [], dt, camera, frame?.cameras);
      if (frame?.eggs?.length && !stage.eggs) {
        stage.eggs = new Eggs(stage.mats, isRealistic(stage.map.def));
        stage.probes?.patchAll(stage.eggs.group);
        scene.add(stage.eggs.group);
      }
      stage.eggs?.update(frame?.eggs ?? [], dt);
      stage.effects.update(dt);
    }
    const falling = stage?.weather;
    if (falling) {
      falling.update(dt, time, camera, height * ratio, stage!.world.lampLights());
      // Only in the player's own view: the pictures that light the rooms are taken without it.
      falling.mesh.visible = true;
    }
    gl.info.reset();
    gl.setRenderTarget(post.target);
    gl.setClearColor(fog.color, 1);
    gl.clear();
    gl.render(scene, camera);
    if (falling) falling.mesh.visible = false;
    if (frame?.viewModel) {
      const self = frame.players.find((p) => p.isSelf);
      // The hand on the stamp is the wearer's; a model still on its way shows the Inspector's.
      const worn = self ? hunterOf(self) : DEFAULT_HUNTER;
      view.setHunter(worn, hunterKit(worn));
      view.update(dt, camera.aspect, frame.camera.yaw, frame.camera.pitch, !!self?.moving && self.grounded, camera, stage?.world.lampLights() ?? []);
      // The gun keeps the front sliver of the depth range, so it never pokes into walls.
      const ctx = gl.getContext();
      ctx.depthRange(0, 0.04);
      gl.render(view.scene, view.camera);
      ctx.depthRange(0, 1);
    }
    post.draw(gl, camera, fog);
    if (stage && stage.cast.tags.children.length) gl.render(overlay, camera);
    drawCalls = gl.info.render.calls;
    triangles = gl.info.render.triangles;
  }

  /**
   * The menu's own scene, fitted into the part of the screen the menu leaves
   * free. The picture is shifted, not the camera turned, so uprights stay upright.
   */
  function drawMenu(dt: number, view: ScreenBox | null): void {
    fit();
    const want = view ?? { x: 0, y: 0, width, height };
    // Glides when the menu changes shape, so moving between screens feels like one place.
    const k = !menuBox || calm?.matches ? 1 : 1 - Math.exp(-dt * 6);
    const from = menuBox ?? want;
    const mix = (a: number, b: number) => a + (b - a) * k;
    menuBox = { x: mix(from.x, want.x), y: mix(from.y, want.y), width: mix(from.width, want.width), height: mix(from.height, want.height) };
    menuTime += dt;
    if (menuTime > 4 && fps < 45) menuSharp = false;
    const t = calm?.matches ? MENU_STILL : menuTime;

    const perMetre = Math.max(20, Math.min(menuBox.width / MENU_FRAME.width, menuBox.height / MENU_FRAME.height));
    const fov = 26, tilt = 0.13;
    const away = height / (2 * Math.tan((fov * Math.PI) / 360) * perMetre);
    const sway = calm?.matches ? 0 : Math.sin(t * 0.22) * 0.05;
    const [cx, cy, cz] = MENU_FRAME.centre;
    camera.position.set(cx + Math.sin(sway) * away, cy + Math.sin(tilt) * away, cz + Math.cos(sway) * Math.cos(tilt) * away);
    camera.lookAt(cx, cy, cz);
    camera.fov = fov;
    camera.setViewOffset(width, height, width / 2 - menuBox.x - menuBox.width / 2, height / 2 - menuBox.y - menuBox.height * 0.53, width, height);
    draw(dt, { dt, camera: { pos: [0, 0, 0], yaw: 0, pitch: 0, fov }, players: menuCast(t), decoys: [], highlightProp: -1, viewModel: false });
  }

  function propIcon(map: LoadedMap | null, propId: string): string {
    const key = `${map?.def.id ?? ''}:${choicesKey(map?.def.propChoices)}:${propId}`;
    const had = icons.get(key);
    if (had) return had;
    const def = getProp(map, propId);
    if (!def) return '';
    // A prop from an imported file can only be drawn while that map is loaded.
    const live = stage && map && stage.map === map ? stage : null;
    if (def.glbNode && !live) return '';
    const temp = live ? null : new World({ def: { ...menuStage(), pieces: [] } }, [], null, iconMats);
    const object = (live?.world ?? temp!).propObject(propId);
    if (!object) return '';
    const url = icons.draw(gl, key, object, def.size, live?.env?.texture ?? null);
    temp?.dispose();
    return url;
  }

  function hunterIcon(id: string): string {
    const key = `hunter:${id}`;
    const had = icons.get(key);
    if (had) return had;
    // A model whose file is still on its way has no picture yet; asking again a moment later gets it.
    const figure = hunterFigure(id, iconMats.opaque);
    return figure ? icons.draw(gl, key, figure, [0.7, PERSON.height, 0.7], null) : '';
  }

  return {
    loadMap,
    propIcon,
    hunterIcon,

    loadAssets: (url) => createAssetSheet(gl, url, (id) => {
      const def = getProp(null, id);
      return def && { url: propIcon(null, id), size: def.size };
    }),

    async showcase(map) {
      if (!map) {
        const def = menuStage();
        return loadMap({ def }, []);
      }
      await loadMap(map, activeProps(map.def, 7));
      showcasing = true;
    },

    render(frame) {
      showcasing = false;
      camera.clearViewOffset();
      const c = frame.camera;
      camera.position.set(...c.pos);
      camera.rotation.set(c.pitch, c.yaw, 0);
      if (camera.fov !== c.fov) {
        camera.fov = c.fov;
        camera.updateProjectionMatrix();
      }
      draw(frame.dt, frame);
    },

    renderIdle(dt, view) {
      if (stage?.map.def.id === MENU_ID) {
        drawMenu(dt, view ?? null);
        return;
      }
      // Building the first scene holds the page up, so its words get on the screen before that.
      if (!stage) {
        if (++waited === 3) void loadMap({ def: menuStage() }, []);
        return;
      }
      camera.clearViewOffset();
      {
        const { min, max } = stage.map.def.bounds;
        const span = Math.max(max[0] - min[0], max[2] - min[2]);
        orbit += dt * (showcasing ? 0.07 : 0.03);
        const r = span * 0.3, cx = (min[0] + max[0]) / 2, cz = (min[2] + max[2]) / 2;
        const floor = Math.max(min[1], 0);
        camera.position.set(cx + Math.sin(orbit) * r, floor + Math.min(9, 2.4 + span * 0.07) + Math.sin(orbit * 0.7) * 0.8, cz + Math.cos(orbit) * r);
        camera.lookAt(cx, floor + 1.4, cz);
        if (camera.fov !== 55) {
          camera.fov = 55;
          camera.updateProjectionMatrix();
        }
      }
      draw(dt, null);
    },

    event(event, selfId) {
      if (!stage) return;
      const own = event.e === 'shot' && event.by === selfId && firstPerson;
      if (own) view.kick();
      stage.effects.event(event, selfId, own ? view.muzzle(camera) : null);
    },

    setQuality(q) {
      if (q === quality) return;
      quality = q;
      fit(true);
      stage?.weather?.setQuality(q);
      if (stage?.probes && stage.probes.side !== REAL[q].probeSide) {
        // Sharper or coarser pictures need a new atlas; every material is pointed at it.
        const s = stage, old = s.probes!;
        const probes = new Probes(old.specs, s.map.def.bounds, REAL[q].probeSide, old.cover);
        probes.begin(gl);
        s.probes = probes;
        for (const root of [s.world.group, s.cast.group, s.effects.group, ...(s.eggs ? [s.eggs.group] : [])]) probes.patchAll(root);
        for (const m of [s.mats.opaque, s.mats.glass]) probes.patch(m);
        s.cast.dress = (o) => probes.patchAll(o);
        old.dispose();
      }
      if (stage) applyLook(stage.map.def.look, stage.map.def, stage.style, stage.env?.texture ?? null);
      if (stage?.probes) void takeProbes(stage);
    },

    resize: () => fit(true),


    stats: () => ({ fps: Math.round(fps), drawCalls, triangles }),
  };
}
