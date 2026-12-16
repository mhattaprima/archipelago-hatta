import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { U, GLSL } from './shared.js';

const MAT_PALETTE = {
  Mat_BasaltDark: 0x262733,
  Mat_Basalt: 0x3B3D4D,
  Mat_BasaltLight: 0x56586B,
  Mat_StoneDark: 0x7A8496,
  Mat_Stone: 0xC6CFD9,
  Mat_Paper: 0xF4EFE4,
  Mat_Cream: 0xF8F3E8,
  Mat_Vermilion: 0xC9341E,
  Mat_VermilionDark: 0x8C2014,
  Mat_Crimson: 0xC9341E,
  Mat_RoofInk: 0x16224F,
  Mat_RoofRidge: 0x25356B,
  Mat_Gold: 0xE8B744,
  Mat_Brass: 0xE6BC54,
  Mat_Copper: 0xE0582B,
  Mat_CopperDark: 0xB53E18,
  Mat_Wood: 0xC68B55,
  Mat_WoodDark: 0x7A4E2B,
  Mat_Plank: 0xE6CCA0,
  Mat_Slate: 0x56647B,
  Mat_Sage: 0x5E9C6D,
  Mat_Snow: 0xF2F6FB,
  Mat_GlassCyan: 0x7EC8E3,
  Mat_LampShoji: 0xFFE49E,
  Mat_LampWarm: 0xFFE6A3,
  Mat_LampIce: 0xA8EAFF,
  Mat_LavaCore: 0xFFD147,
  Mat_LavaFlow: 0xFF5417,
  Mat_DragonScale: 0xC92D1A,
  Mat_DragonDark: 0x8B1D12,
  Mat_DragonBelly: 0xF4CF68,
  Mat_DragonEye: 0xFFF08A,
  Mat_DragonPupil: 0x14204F,
};

function materialProps(matName) {
  switch (matName) {
    case 'Mat_LampShoji':
    case 'Mat_LampWarm':
      return { lampMode: 1, metalness: 0.0, rimStrength: 0.12, specPow: 8.0 };
    case 'Mat_DragonEye':
    case 'Mat_LampIce':
      return { lampMode: 2, metalness: 0.15, rimStrength: 0.4, specPow: 24.0 };
    case 'Mat_LavaCore':
    case 'Mat_LavaFlow':
      return { lampMode: 3, metalness: 0.0, rimStrength: 0.2, specPow: 10.0 };
    case 'Mat_Gold':
    case 'Mat_Brass':
      return { lampMode: 0, metalness: 0.85, rimStrength: 0.55, specPow: 28.0 };
    case 'Mat_Copper':
    case 'Mat_CopperDark':
      return { lampMode: 0, metalness: 0.42, rimStrength: 0.4, specPow: 22.0 };
    case 'Mat_GlassCyan':
      return { lampMode: 2, metalness: 0.2, rimStrength: 0.55, specPow: 32.0 };
    case 'Mat_RoofInk':
    case 'Mat_RoofRidge':
      return { lampMode: 0, metalness: 0.25, rimStrength: 0.32, specPow: 18.0 };
    case 'Mat_Vermilion':
    case 'Mat_Crimson':
    case 'Mat_DragonScale':
      return { lampMode: 0, metalness: 0.18, rimStrength: 0.28, specPow: 14.0 };
    default:
      return { lampMode: 0, metalness: 0.0, rimStrength: 0.14, specPow: 8.0 };
  }
}

export function createDioramaMaterial(matName, baseColorHex = 0xFFFFFF, { islIndex = 4, useAO = false, doubleSide = false } = {}) {
  const cleanName = (matName || '').replace(/\.\d+$/, '');
  const { lampMode, metalness, rimStrength, specPow } = materialProps(cleanName);
  const srgbHex = MAT_PALETTE[cleanName] ?? baseColorHex;
  const baseColor = new THREE.Color(srgbHex);

  return new THREE.ShaderMaterial({
    uniforms: {
      ...U,
      uColor: { value: baseColor },
      uIsl: { value: islIndex },
      uLampMode: { value: lampMode },
      uMetal: { value: metalness },
      uRim: { value: rimStrength },
      uSpecPow: { value: specPow },
    },
    side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    defines: useAO ? { USE_AO: 1 } : {},
    vertexShader: `
      #ifdef USE_AO
        attribute vec4 color;
      #endif
      varying vec3 vW;
      varying vec3 vN;
      varying float vAO;
      void main() {
        #ifdef USE_AO
          vAO = color.r;
        #else
          vAO = 1.0;
        #endif
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      ${GLSL}
      uniform vec3 uColor;
      uniform float uIsl;
      uniform float uLampMode;
      uniform float uMetal;
      uniform float uRim;
      uniform float uSpecPow;
      varying vec3 vW;
      varying vec3 vN;
      varying float vAO;
      void main() {
        vec3 n = normalize(vN);
        if (!gl_FrontFacing) n = -n;
        vec3 viewDir = normalize(cameraPosition - vW);
        float l = clamp(dot(n, uLight), 0.0, 1.0);
        float stepL = smoothstep(0.14, 0.24, l) * 0.48 + smoothstep(0.50, 0.64, l) * 0.34 + smoothstep(0.80, 0.90, l) * 0.18;
        vec3 fill = mix(vec3(0.86, 0.90, 0.96), vec3(1.04, 1.02, 0.99), stepL);
        float ao = mix(0.62, 1.04, clamp(vAO, 0.0, 1.0));

        vec3 halfV = normalize(uLight + viewDir);
        float spec = pow(max(dot(n, halfV), 0.0), uSpecPow);
        float specBand = smoothstep(0.55, 0.72, spec) * (0.18 + uMetal * 0.72);
        float fres = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0);

        vec3 col = uColor * fill * ao * cloudShade(vW);
        col += mix(vec3(1.0, 0.97, 0.90), uColor * 1.35 + vec3(0.25), uMetal) * specBand;
        col += mix(vec3(0.92, 0.95, 1.0), vec3(1.0, 0.88, 0.62), uNight) * fres * uRim * 0.45;

        float dist = distance(cameraPosition, vW);

        if (uLampMode > 2.5) {
          float pulse = 0.85 + 0.28 * sin(uTime * 3.1 + vW.x * 2.2 + vW.z * 2.2);
          vec3 lavaCol = mix(uColor * 1.15, vec3(1.0, 0.36, 0.08), 0.35) * pulse;
          col = mix(lavaCol, lavaCol * 1.38, uNight * 0.65);
          col = fogOnly(col, dist);
        } else if (uLampMode > 1.5) {
          col = mix(uColor * fill, vec3(1.0, 0.93, 0.56), 0.55 + 0.35 * uNight);
          col = fogOnly(col, dist);
        } else if (uLampMode > 0.5) {
          float glow = smoothstep(0.18, 0.72, uLampT) * uNight;
          vec3 warm = vec3(1.0, 0.86, 0.54);
          vec3 dayWin = mix(vec3(0.84, 0.90, 0.96), uColor, 0.55);
          col = mix(dayWin * fill, warm, max(glow, 0.16));
          col = fogOnly(col, dist);
        } else {
          float outline = smoothstep(0.76, 0.85, 1.0 - max(dot(n, viewDir), 0.0));
          col = mix(col, uInk * 0.92, outline * 0.48 * (1.0 - uMetal * 0.5));
          col = fogPaperLit(col, dist, vW, n, uIsl);
        }

        col = mix(uPaper, col, revealMask(vW.xz));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

export function createGlowHalo(pos, radius, colorHex, opacity = 0.42, dayBase = 0.22) {
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...U,
      uGlowCol: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
      uDayBase: { value: dayBase },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vW;
      void main() {
        vUv = uv * 2.0 - 1.0;
        vec3 camR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec4 c = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        vec3 w = c.xyz + camR * position.x + camU * position.y;
        vW = w;
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: `
      ${GLSL}
      uniform vec3 uGlowCol;
      uniform float uOpacity;
      uniform float uDayBase;
      varying vec2 vUv;
      varying vec3 vW;
      void main() {
        float r2 = dot(vUv, vUv);
        if (r2 >= 1.0) discard;
        float falloff = exp(-r2 * 4.2) * (1.0 - smoothstep(0.5, 1.0, r2));
        float vis = mix(uDayBase, 1.0, uNight * smoothstep(0.15, 0.7, uLampT));
        float dist = distance(cameraPosition, vW);
        float a = falloff * uOpacity * vis * revealMask(vW.xz) * (1.0 - smoothstep(140.0, 230.0, dist));
        if (a < 0.005) discard;
        gl_FragColor = vec4(uGlowCol, a);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return mesh;
}

function applyDioramaMaterials(root, islIndex = 4) {
  root.traverse((child) => {
    if (!child.isMesh) return;
    if (child.geometry?.attributes?.color_1) {
      child.geometry.setAttribute('color', child.geometry.attributes.color_1);
    }
    const useAO = Boolean(child.geometry?.attributes?.color);
    if (Array.isArray(child.material)) {
      child.material = child.material.map((m) =>
        createDioramaMaterial(m.name, m.color?.getHex?.() ?? 0xFFFFFF, { islIndex, useAO }),
      );
    } else if (child.material) {
      const m = child.material;
      child.material = createDioramaMaterial(m.name, m.color?.getHex?.() ?? 0xFFFFFF, { islIndex, useAO });
    }
    child.frustumCulled = false;
    child.renderOrder = 2;
  });
}

function mountScene(gltf, pos, yaw, islIndex, scale = 1) {
  const s = gltf.scene;
  applyDioramaMaterials(s, islIndex);
  s.position.set(pos[0], pos[1], pos[2]);
  s.rotation.y = yaw;
  if (scale !== 1) s.scale.setScalar(scale);
  return s;
}

export async function loadHeroModels(heroMeta) {
  const loader = new GLTFLoader();
  const [
    volcanoGltf,
    pagodaGltf,
    dragonGltf,
    atelierGltf,
    windmillGltf,
    beaconGltf,
    cinemaGltf,
    bridgeGltf,
    observatoryGltf,
    heroBoatGltf,
  ] = await Promise.all([
    loader.loadAsync('/models/volcano.glb'),
    loader.loadAsync('/models/volcanic-pagoda.glb'),
    loader.loadAsync('/models/dragon-head.glb'),
    loader.loadAsync('/models/atelier-cottage.glb'),
    loader.loadAsync('/models/atelier-windmill.glb'),
    loader.loadAsync('/models/beacon-lighthouse.glb'),
    loader.loadAsync('/models/photo-atelier.glb'),
    loader.loadAsync('/models/cinema-bridge.glb'),
    loader.loadAsync('/models/frost-observatory.glb'),
    loader.loadAsync('/models/hero-boat.glb'),
  ]);

  const group = new THREE.Group();
  const rotators = [];
  let windmillSpeed = 1;
  let beaconHalo = null;
  const collectNode = (root, name, fn) => {
    const obj = root.getObjectByName(name);
    if (obj) rotators.push({ obj, fn });
  };

  if (heroMeta.atelier) {
    const { pos, yaw } = heroMeta.atelier;
    group.add(mountScene(atelierGltf, pos, yaw, 0));
    group.add(createGlowHalo([pos[0], pos[1] + 1.4, pos[2]], 3.2, 0xFFE09E, 0.24, 0.0));
  }
  if (heroMeta.windmill) {
    const { pos, yaw, scale = 0.95 } = heroMeta.windmill;
    const wm = mountScene(windmillGltf, pos, yaw, 0, scale);
    group.add(wm);
    collectNode(wm, 'WindmillSails', (o, dt) => { o.rotation.z += dt * 1.25 * windmillSpeed; });
  }

  if (heroMeta.beacon) {
    const { pos, yaw } = heroMeta.beacon;
    const bc = mountScene(beaconGltf, pos, yaw, 1);
    group.add(bc);
    collectNode(bc, 'BeaconRotor', (o, dt) => { o.rotation.y += dt * 0.72; });
    beaconHalo = createGlowHalo([pos[0], pos[1] + 5.4, pos[2]], 2.8, 0xFFD47A, 0.34, 0.0);
    group.add(beaconHalo);
  }

  if (heroMeta.cinema) {
    const { pos, yaw } = heroMeta.cinema;
    const cm = mountScene(cinemaGltf, pos, yaw, 2);
    group.add(cm);
    collectNode(cm, 'LensDialA', (o, dt) => { o.rotation.y += dt * 1.1; });
    collectNode(cm, 'LensDialB', (o, dt) => { o.rotation.y -= dt * 1.6; });
    group.add(createGlowHalo([pos[0] + Math.sin(yaw) * 1.4, pos[1] + 1.6, pos[2] + Math.cos(yaw) * 1.4], 3.8, 0xFFE29E, 0.28, 0.0));
  }
  if (heroMeta.bridge) {
    const { pos, yaw } = heroMeta.bridge;
    group.add(mountScene(bridgeGltf, pos, yaw, 2));
  }

  if (heroMeta.observatory) {
    const { pos, yaw } = heroMeta.observatory;
    const ob = mountScene(observatoryGltf, pos, yaw, 3);
    group.add(ob);
    collectNode(ob, 'ObservatoryDome', (o, dt) => { o.rotation.y += dt * 0.28; });
    collectNode(ob, 'AnemometerRotor', (o, dt) => { o.rotation.y += dt * 3.2; });
    group.add(createGlowHalo([pos[0], pos[1] + 1.9, pos[2]], 3.2, 0xFFE0A8, 0.24, 0.0));
  }

  if (heroMeta.volcano) {
    const { volcanoPos, volcanoYaw = -1.35, pagodaPos, pagodaYaw = -1.15 } = heroMeta.volcano;
    group.add(mountScene(volcanoGltf, volcanoPos, volcanoYaw, 4));
    group.add(mountScene(pagodaGltf, pagodaPos, pagodaYaw, 4));
    group.add(createGlowHalo([volcanoPos[0], volcanoPos[1] + 3.85, volcanoPos[2]], 3.2, 0xFF641F, 0.45, 0.35));
    group.add(createGlowHalo([pagodaPos[0], pagodaPos[1] + 2.6, pagodaPos[2]], 4.0, 0xFFCA7A, 0.28, 0.0));
  }

  const dragonHeadScene = dragonGltf.scene;
  applyDioramaMaterials(dragonHeadScene, 4);

  const heroBoatScene = heroBoatGltf.scene;
  applyDioramaMaterials(heroBoatScene, 0);

  return {
    group,
    dragonHeadScene,
    heroBoatScene,
    setWindmillSpeed(mult) {
      windmillSpeed = mult;
    },
    setBeaconGlow(val) {
      if (!beaconHalo) return;
      const u = beaconHalo.material.uniforms;
      if (val < 0) {
        u.uDayBase.value = 0.0;
        u.uOpacity.value = 0.34;
      } else {
        u.uDayBase.value = val;
        u.uOpacity.value = 0.34 + 0.45 * val;
      }
    },
    tick(dt) {
      for (const r of rotators) r.fn(r.obj, dt);
    },
  };
}
