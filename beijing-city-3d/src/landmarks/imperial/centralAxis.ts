import * as THREE from 'three';
import { getTerrainHeight, LANDMARK_MAP } from '../../core/worldConfig';
import {
  addImperialTreeGrove,
  addMarbleBalustradeCircle,
  createArchedMarbleBridge,
  createCurvedConicalRoofGeometry,
  createGateBastion,
  createImperialHall,
  createImperialPavilion,
  createPaifang,
  createRoofFinial,
  patchImperialMaterial,
  type ImperialContext,
  type TreeSpec,
} from './helpers';

/** Generates brushed-titanium curved panel texture for the NCPA Super-Ellipsoid Shell */
function createNCPATitaniumTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#d8dfe8');
  grad.addColorStop(0.5, '#b6c1ce');
  grad.addColorStop(1.0, '#8d99a8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle horizontal & radial titanium tile panel seams (18,000+ plates aesthetic)
  ctx.strokeStyle = 'rgba(42, 50, 62, 0.32)';
  ctx.lineWidth = 1.4;
  for (let y = 0; y < 512; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(42, 50, 62, 0.22)';
  for (let x = 0; x < 512; x += 24) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/** Generates NCPA glowing curved glass-curtain mullion texture */
function createNCPACurtainGlassTextures(): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const cMap = document.createElement('canvas');
  cMap.width = 512;
  cMap.height = 256;
  const ctx = cMap.getContext('2d')!;

  const cEm = document.createElement('canvas');
  cEm.width = 512;
  cEm.height = 256;
  const eCtx = cEm.getContext('2d')!;

  // Warm concert-hall gold interior shining softly through blue-tinted glass curtain
  const gDay = ctx.createLinearGradient(0, 0, 0, 256);
  gDay.addColorStop(0, '#466785');
  gDay.addColorStop(0.55, '#6a8ea8');
  gDay.addColorStop(1, '#314961');
  ctx.fillStyle = gDay;
  ctx.fillRect(0, 0, 512, 256);

  const gNight = eCtx.createLinearGradient(0, 0, 0, 256);
  gNight.addColorStop(0, '#d98a38');
  gNight.addColorStop(0.45, '#ffcb74');
  gNight.addColorStop(0.85, '#ffae47');
  gNight.addColorStop(1, '#8c4c14');
  eCtx.fillStyle = gNight;
  eCtx.fillRect(0, 0, 512, 256);

  // Crisp curved glass curtain mullions
  ctx.strokeStyle = 'rgba(20, 28, 38, 0.55)';
  ctx.lineWidth = 2;
  eCtx.strokeStyle = '#18100c';
  eCtx.lineWidth = 2.5;
  for (let x = 0; x < 512; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
    eCtx.beginPath();
    eCtx.moveTo(x, 0);
    eCtx.lineTo(x, 256);
    eCtx.stroke();
  }
  for (let y = 0; y < 256; y += 22) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
    eCtx.beginPath();
    eCtx.moveTo(0, y);
    eCtx.lineTo(512, y);
    eCtx.stroke();
  }

  const map = new THREE.CanvasTexture(cMap);
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;

  const emissiveMap = new THREE.CanvasTexture(cEm);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.needsUpdate = true;
  return { map, emissiveMap };
}

/**
 * Builds:
 * 1. Temple of Heaven (天坛祈年殿 / 丹陛桥 / 皇穹宇 / 回音壁 / 圜丘 / 天圆地方坛墙)
 * 2. Beihai Park White Dagoba (北海白塔 / 善因殿 / 永安寺 / 永安桥 / 五龙亭)
 * 3. Drum Tower & Bell Tower (鼓楼与钟楼)
 * 4. National Centre for the Performing Arts (国家大剧院 "水上明珠")
 */
export function buildCentralAxisLandmarks(ctx: ImperialContext): THREE.Group {
  const root = new THREE.Group();
  root.name = 'imperial-central-axis-landmarks';

  const trees: TreeSpec[] = [];

  // ==========================================================================
  // 1. TEMPLE OF HEAVEN (天坛祈年殿) — x = +95, z = +250
  // ==========================================================================
  const toh = new THREE.Group();
  const tohPos = LANDMARK_MAP['temple-of-heaven'].position;
  toh.position.set(tohPos[0], 0, 0); // Use exact world Z coordinates inside group centered at x = 95

  // 1A. Iconic "Round North, Square South" (天圆地方) Crimson & Cobalt-Blue Temple Wall
  const wallHalfW = 60;
  const wallCenterZ = 248;
  const wallSouthZ = 338;
  const wallH = 4.2;

  // Square south wall (split at south gate Zhaohao Gate)
  for (const side of [-1, 1]) {
    const segLen = wallHalfW - 8;
    const sw = new THREE.Mesh(
      new THREE.BoxGeometry(segLen, wallH, 1.4),
      ctx.materials.crimsonWall
    );
    sw.position.set(side * (8 + segLen * 0.5), wallH * 0.5, wallSouthZ);
    toh.add(sw);
    const swCap = new THREE.Mesh(
      new THREE.BoxGeometry(segLen + 0.2, 0.55, 1.9),
      ctx.materials.roofBlue
    );
    swCap.position.set(side * (8 + segLen * 0.5), wallH + 0.28, wallSouthZ);
    toh.add(swCap);
  }

  // East & West straight walls running from z = 248 to z = 338
  const sideWallLen = wallSouthZ - wallCenterZ;
  for (const side of [-1, 1]) {
    const sideW = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, wallH, sideWallLen),
      ctx.materials.crimsonWall
    );
    sideW.position.set(side * wallHalfW, wallH * 0.5, (wallCenterZ + wallSouthZ) * 0.5);
    toh.add(sideW);

    const sideCap = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 0.55, sideWallLen),
      ctx.materials.roofBlue
    );
    sideCap.position.set(side * wallHalfW, wallH + 0.28, (wallCenterZ + wallSouthZ) * 0.5);
    toh.add(sideCap);
  }

  // Semicircular Northern Wall ("Round North" symbolizing Heaven)
  const arcSegs = 28;
  for (let i = 0; i < arcSegs; i++) {
    const a0 = Math.PI + (Math.PI * i) / arcSegs;
    const a1 = Math.PI + (Math.PI * (i + 1)) / arcSegs;
    const aMid = (a0 + a1) * 0.5;
    const chord = 2 * wallHalfW * Math.sin((Math.PI / arcSegs) * 0.5) + 0.25;
    const wx = Math.cos(aMid) * wallHalfW;
    const wz = wallCenterZ + Math.sin(aMid) * wallHalfW;

    const seg = new THREE.Mesh(
      new THREE.BoxGeometry(chord, wallH, 1.4),
      ctx.materials.crimsonWall
    );
    seg.position.set(wx, wallH * 0.5, wz);
    seg.rotation.y = -aMid + Math.PI * 0.5;
    toh.add(seg);

    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(chord + 0.1, 0.55, 1.9),
      ctx.materials.roofBlue
    );
    cap.position.set(wx, wallH + 0.28, wz);
    cap.rotation.y = -aMid + Math.PI * 0.5;
    toh.add(cap);
  }

  // 1B. HALL OF PRAYER FOR GOOD HARVESTS (祈年殿) at local (0, 0, 236) -> world (95, 0, 236)
  const qiniandian = new THREE.Group();
  qiniandian.position.set(0, 0, 236);

  // 3-Tiered Circular White Marble Altar of Prayer for Grain (三层汉白玉祈谷坛)
  const altarTiers = [
    { r: 22.0, h: 1.85 },
    { r: 18.4, h: 1.8 },
    { r: 14.8, h: 1.75 },
  ];
  let altarY = 0;
  for (let i = 0; i < altarTiers.length; i++) {
    const t = altarTiers[i];
    const drum = new THREE.Mesh(
      new THREE.CylinderGeometry(t.r, t.r + 0.35, t.h, 40),
      ctx.materials.whiteMarble
    );
    drum.position.y = altarY + t.h * 0.5;
    drum.castShadow = true;
    drum.receiveShadow = true;
    qiniandian.add(drum);

    addMarbleBalustradeCircle(qiniandian, ctx, t.r - 0.35, altarY + t.h, 36 - i * 4, true);
    altarY += t.h;
  }

  // 4 Cardinal Ceremonial Marble Staircases ascending all 3 circular tiers
  for (let dir = 0; dir < 4; dir++) {
    const ang = (dir * Math.PI) * 0.5;
    const stairGroup = new THREE.Group();
    stairGroup.rotation.y = ang;
    const stairW = dir === 0 ? 7.6 : 5.4; // South stair widest (facing +Z)
    const run = 10.6;
    const steps = 11;
    for (let s = 0; s < steps; s++) {
      const sh = altarY / steps;
      const depth = run * (1 - s / steps);
      const step = new THREE.Mesh(
        new THREE.BoxGeometry(stairW, sh, depth),
        ctx.materials.carvedMarble
      );
      step.position.set(0, sh * (s + 0.5), 14.4 + depth * 0.5);
      stairGroup.add(step);
    }
    const slopeLen = Math.hypot(run, altarY);
    const pitch = Math.atan2(altarY, run);
    for (const side of [-1, 1]) {
      const cheek = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.9, slopeLen),
        ctx.materials.carvedMarble
      );
      cheek.position.set(side * (stairW * 0.5), altarY * 0.5 + 0.32, 14.4 + run * 0.5);
      cheek.rotation.x = pitch;
      stairGroup.add(cheek);
    }
    qiniandian.add(stairGroup);
  }

  // Circular Crimson Wooden Palace Core + 24 Vermilion Perimeter Columns + Lattice Doors
  const hallCoreH = 6.2;
  const hallCore = new THREE.Mesh(
    new THREE.CylinderGeometry(10.0, 10.0, hallCoreH, 28),
    ctx.materials.palaceWindow
  );
  hallCore.position.y = altarY + hallCoreH * 0.5;
  hallCore.castShadow = true;
  qiniandian.add(hallCore);

  const qColGeo = new THREE.CylinderGeometry(0.28, 0.32, hallCoreH, 8);
  ctx.disposables.push(qColGeo);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const col = new THREE.Mesh(qColGeo, ctx.materials.crimsonColumn);
    col.position.set(Math.cos(a) * 11.2, altarY + hallCoreH * 0.5, Math.sin(a) * 11.2);
    col.castShadow = true;
    qiniandian.add(col);
  }

  // Painted turquoise & gold Dougong cornice + warm eave uplight ring
  const qFrieze1 = new THREE.Mesh(
    new THREE.CylinderGeometry(11.7, 11.4, 1.15, 28),
    ctx.materials.dougongFrieze
  );
  qFrieze1.position.y = altarY + hallCoreH - 0.3;
  qiniandian.add(qFrieze1);

  const qUplight = new THREE.Mesh(
    new THREE.CylinderGeometry(11.6, 11.6, 0.22, 28),
    ctx.materials.uplightWarm
  );
  qUplight.position.y = altarY + hallCoreH + 0.2;
  qiniandian.add(qUplight);

  // TRIPLE-EAVED COBALT-BLUE GLAZED CONICAL ROOF (三重檐宝蓝琉璃攒尖顶)
  const roofTiers = [
    { y: altarY + hallCoreH, bR: 14.8, tR: 9.8, h: 4.1, neckH: 2.3, neckR: 9.0 },
    { y: altarY + hallCoreH + 5.6, bR: 12.2, tR: 7.4, h: 3.8, neckH: 2.1, neckR: 6.7 },
    { y: altarY + hallCoreH + 10.7, bR: 9.6, tR: 0.22, h: 5.8, neckH: 0, neckR: 0 },
  ];

  for (let i = 0; i < roofTiers.length; i++) {
    const rt = roofTiers[i];
    const rGeo = createCurvedConicalRoofGeometry(rt.bR, rt.tR, rt.h, 28, 0.55, 8, 1);
    ctx.disposables.push(rGeo);
    const rMesh = new THREE.Mesh(rGeo, ctx.materials.roofBlue);
    rMesh.position.y = rt.y;
    rMesh.castShadow = true;
    rMesh.receiveShadow = true;
    qiniandian.add(rMesh);

    if (rt.neckH > 0) {
      const neck = new THREE.Mesh(
        new THREE.CylinderGeometry(rt.neckR, rt.neckR, rt.neckH, 24),
        ctx.materials.dougongFrieze
      );
      neck.position.y = rt.y + rt.h * 0.72 + rt.neckH * 0.48;
      qiniandian.add(neck);
    }
  }

  // Gleaming Bulbous Golden Spire Finial (鎏金宝顶)
  const qFinial = createRoofFinial(ctx, 2.05);
  qFinial.position.y = altarY + hallCoreH + 16.4;
  qiniandian.add(qFinial);

  toh.add(qiniandian);

  // 1C. Hall of Imperial Zenith (皇乾殿) north of Qiniandian at z = 205
  const hqd = createImperialHall(ctx, {
    width: 17,
    depth: 9.0,
    wallHeight: 4.2,
    roofHeight: 3.6,
    roofStyle: 'xieshan',
    roofColor: 'blue',
    bays: 5,
    plinthHeight: 1.2,
    lanterns: false,
  });
  hqd.position.set(0, 0, 205);
  toh.add(hqd);

  // 1D. Danbi Bridge (丹陛桥 / Sacred Way) connecting Qiniandian to Imperial Vault (z = 260..285)
  const danbi = new THREE.Group();
  danbi.position.set(0, 0, 272);
  const danbiDeck = new THREE.Mesh(
    new THREE.BoxGeometry(7.2, 1.6, 26),
    ctx.materials.whiteMarble
  );
  danbiDeck.position.y = 0.8;
  danbiDeck.receiveShadow = true;
  danbi.add(danbiDeck);
  for (const sx of [-3.4, 3.4]) {
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.8, 26),
      ctx.materials.carvedMarble
    );
    rail.position.set(sx, 2.0, 0);
    danbi.add(rail);
  }
  toh.add(danbi);

  // 1E. Imperial Vault of Heaven (皇穹宇) & Circular Echo Wall (回音壁) at z = 296
  const vault = new THREE.Group();
  vault.position.set(0, 0, 296);

  const vaultPav = createImperialPavilion(ctx, {
    radius: 6.2,
    sides: 24,
    tiers: 1,
    baseHeight: 1.8,
    storyHeight: 4.8,
    roofColor: 'blue',
    lanterns: true,
  });
  vault.add(vaultPav);

  // Circular crimson Echo Wall (回音壁) with cobalt-blue glazed cap
  const echoR = 13.8;
  const echoSegs = 24;
  for (let i = 0; i < echoSegs; i++) {
    // Leave small gateway gap on south side (angle ≈ PI/2)
    const aMid = ((i + 0.5) / echoSegs) * Math.PI * 2;
    if (Math.abs(aMid - Math.PI * 0.5) < 0.24) continue;
    const chord = 2 * echoR * Math.sin(Math.PI / echoSegs) + 0.15;
    const seg = new THREE.Mesh(
      new THREE.BoxGeometry(chord, 3.4, 0.85),
      ctx.materials.crimsonWall
    );
    seg.position.set(Math.cos(aMid) * echoR, 1.7, Math.sin(aMid) * echoR);
    seg.rotation.y = -aMid + Math.PI * 0.5;
    vault.add(seg);

    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(chord + 0.08, 0.45, 1.2),
      ctx.materials.roofBlue
    );
    cap.position.set(Math.cos(aMid) * echoR, 3.6, Math.sin(aMid) * echoR);
    cap.rotation.y = -aMid + Math.PI * 0.5;
    vault.add(cap);
  }
  toh.add(vault);

  // 1F. Circular Mound Altar (圜丘) at z = 324 — Open-Air 3-Tiered White Marble Altar
  const yuanqiu = new THREE.Group();
  yuanqiu.position.set(0, 0, 324);
  const yqTiers = [
    { r: 14.5, h: 1.2 },
    { r: 11.2, h: 1.2 },
    { r: 7.8, h: 1.2 },
  ];
  let yqY = 0;
  for (const t of yqTiers) {
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(t.r, t.r + 0.25, t.h, 32),
      ctx.materials.whiteMarble
    );
    disc.position.y = yqY + t.h * 0.5;
    disc.receiveShadow = true;
    yuanqiu.add(disc);
    addMarbleBalustradeCircle(yuanqiu, ctx, t.r - 0.3, yqY + t.h, 24, true);
    yqY += t.h;
  }
  // Heaven's Heart Stone (天心石) at the exact center
  const heartStone = new THREE.Mesh(
    new THREE.CylinderGeometry(1.1, 1.1, 0.14, 16),
    ctx.materials.goldOrnament
  );
  heartStone.position.y = yqY + 0.08;
  yuanqiu.add(heartStone);
  toh.add(yuanqiu);

  // Ancient Temple of Heaven Cypress Groves flanking east & west grounds
  for (let i = 0; i < 60; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const row = Math.floor(i / 2);
    const localX = side * (29 + (row % 3) * 9.5 + ((i * 7) % 5) * 0.8);
    const worldZ = 205 + Math.floor(row / 3) * 13.5 + ((i * 5) % 4);
    // Keep strictly inside round-north / square-south temple walls
    if (worldZ < wallCenterZ) {
      if (Math.hypot(localX, worldZ - wallCenterZ) > wallHalfW - 5) continue;
    } else if (worldZ > wallSouthZ - 5) {
      continue;
    }
    trees.push({
      x: tohPos[0] + localX,
      y: 0,
      z: worldZ,
      scale: 0.9 + (i % 4) * 0.16,
      kind: 'cypress',
    });
  }

  root.add(toh);

  // ==========================================================================
  // 2. BEIHAI PARK & WHITE DAGOBA (北海公园白塔) — x = -185, z = -310 (Qionghua Island)
  // ==========================================================================
  const beihai = new THREE.Group();
  const bhPos = LANDMARK_MAP.beihai.position;
  const bhX = bhPos[0]; // -185
  const bhZ = bhPos[2]; // -310
  const bhPeakY = getTerrainHeight(bhX, bhZ);

  // 2A. Tibetan White Dagoba (北海白塔) crowning Qionghua Island
  const dagoba = new THREE.Group();
  dagoba.position.set(bhX, bhPeakY, bhZ);

  // Deep granite retaining skirt anchoring firmly into Qionghua Island hilltop
  const dSkirt = new THREE.Mesh(
    new THREE.CylinderGeometry(8.2, 10.0, 8.0, 8),
    ctx.materials.graniteGrey
  );
  dSkirt.position.y = -3.8;
  dagoba.add(dSkirt);

  // Stepped cruciform white marble Sumeru base (须弥座)
  const dBase1 = new THREE.Mesh(
    new THREE.BoxGeometry(11.4, 2.6, 11.4),
    ctx.materials.whiteMarble
  );
  dBase1.position.y = 1.3;
  dBase1.castShadow = true;
  dagoba.add(dBase1);

  const dBase2 = new THREE.Mesh(
    new THREE.BoxGeometry(9.2, 2.4, 9.2),
    ctx.materials.carvedMarble
  );
  dBase2.position.y = 3.8;
  dBase2.castShadow = true;
  dagoba.add(dBase2);

  // Pure luminous Tibetan white-plaster stupa material (snow + warm night floodlight patched)
  const stupaWhiteMat = patchImperialMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xf7f5f0,
      roughness: 0.52,
      metalness: 0.04,
    }),
    ctx.uniforms,
    { snowScale: 0.9, nightColor: 0xffe4b2, nightStrength: 0.42 }
  );
  ctx.disposables.push(stupaWhiteMat);

  // Sculpted inverted-bowl Lamaist stupa profile (覆钵) via LatheGeometry
  const lathePts: THREE.Vector2[] = [
    new THREE.Vector2(4.4, 0.0),
    new THREE.Vector2(4.5, 0.7),
    new THREE.Vector2(3.85, 1.3), // lotus waist
    new THREE.Vector2(4.65, 3.2), // swelling inverted-bowl belly
    new THREE.Vector2(4.85, 5.4),
    new THREE.Vector2(4.55, 7.6), // broad shoulder
    new THREE.Vector2(3.6, 9.4),
    new THREE.Vector2(2.15, 10.6), // upper neck collar
    new THREE.Vector2(2.35, 11.1),
    new THREE.Vector2(1.9, 11.4),
  ];
  const stupaGeo = new THREE.LatheGeometry(lathePts, 28);
  ctx.disposables.push(stupaGeo);
  const stupaBody = new THREE.Mesh(stupaGeo, stupaWhiteMat);
  stupaBody.position.y = 5.0;
  stupaBody.castShadow = true;
  stupaBody.receiveShadow = true;
  dagoba.add(stupaBody);

  // Crimson & gilded sacred Eye Shrine medallion on south face of the white dome (眼光门)
  const shrineFrame = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 2.6, 0.5),
    ctx.materials.crimsonColumn
  );
  shrineFrame.position.set(0, 10.8, 4.65);
  dagoba.add(shrineFrame);

  const shrineGold = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 2.0, 0.56),
    ctx.materials.goldOrnament
  );
  shrineGold.position.set(0, 10.8, 4.68);
  dagoba.add(shrineGold);

  // Stepped 13-Tier Conical "Thirteen Heavens" Spire (十三天)
  for (let i = 0; i < 13; i++) {
    const f = i / 12;
    const rad = THREE.MathUtils.lerp(1.95, 0.72, f);
    const ring = new THREE.Mesh(
      new THREE.CylinderGeometry(rad * 0.92, rad, 0.36, 18),
      i % 2 === 0 ? stupaWhiteMat : ctx.materials.crimsonColumn
    );
    ring.position.y = 16.55 + i * 0.38;
    dagoba.add(ring);
  }

  // Gilded Bronze Filigree Canopy Umbrella (鎏金华盖) & Sun-Moon Flame Finial (宝顶)
  const canopy = new THREE.Mesh(
    new THREE.CylinderGeometry(0.8, 2.75, 0.95, 18),
    ctx.materials.goldOrnament
  );
  canopy.position.y = 21.85;
  dagoba.add(canopy);

  const dFinial = createRoofFinial(ctx, 1.45);
  dFinial.position.y = 22.3;
  dagoba.add(dFinial);

  beihai.add(dagoba);

  // 2B. Shanyin Hall (善因殿) & Cascading Yong'an Temple Pavilions down Qionghua Island
  const shanyinY = getTerrainHeight(bhX, bhZ + 11);
  const shanyin = createImperialPavilion(ctx, {
    radius: 3.4,
    sides: 4,
    tiers: 2,
    baseHeight: 1.0,
    storyHeight: 2.8,
    roofColor: 'gold',
    foundationDepth: 5.5,
    lanterns: false,
  });
  shanyin.position.set(bhX, shanyinY, bhZ + 11);
  beihai.add(shanyin);

  for (const [oz, w, d, col] of [
    [22, 14, 7.6, 'gold'],
    [32, 16, 8.2, 'green'],
  ] as Array<[number, number, number, 'gold' | 'green']>) {
    const ty = getTerrainHeight(bhX, bhZ + oz);
    const hall = createImperialHall(ctx, {
      width: w,
      depth: d,
      wallHeight: 3.6,
      roofHeight: 3.2,
      roofStyle: 'xieshan',
      roofColor: col,
      bays: 5,
      plinthHeight: 1.0,
      foundationDepth: 6.5,
      lanterns: true,
    });
    hall.position.set(bhX, ty, bhZ + oz);
    beihai.add(hall);
  }

  // 2C. Yong'an Bridge (永安桥) & Twin Ceremonial Paifang Archways spanning Beihai Lake
  // Connects Qionghua Island south shore (z = -274) to South Bank (z = -242)
  const yonganBridge = createArchedMarbleBridge(ctx, {
    length: 34,
    width: 5.2,
    arches: 3,
    maxRise: 2.1,
    baseY: 0.35,
    pierDepth: 3.6,
  });
  yonganBridge.position.set(bhX, 0, -258);
  beihai.add(yonganBridge);

  for (const pz of [-274, -242]) {
    const pf = createPaifang(ctx, 9.6, 6.8, 'green');
    pf.position.set(bhX, Math.max(0.2, getTerrainHeight(bhX, pz)), pz);
    beihai.add(pf);
  }

  // 2D. Five-Dragon Pavilions (五龙亭) over NW Beihai Lake
  const wulongCoords: Array<[number, number, number]> = [
    [-232, -338, 3.0],
    [-225, -344, 3.2],
    [-216, -347, 3.9], // central largest Dragon Pavilion
    [-207, -344, 3.2],
    [-200, -338, 3.0],
  ];
  for (const [wx, wz, wr] of wulongCoords) {
    const wp = createImperialPavilion(ctx, {
      radius: wr,
      sides: 8,
      tiers: wr > 3.5 ? 2 : 1,
      baseHeight: 1.2,
      storyHeight: 2.7,
      roofColor: wr > 3.5 ? 'gold' : 'green',
      foundationDepth: 3.4,
      lanterns: false,
    });
    wp.position.set(wx, 0.1, wz);
    beihai.add(wp);
  }

  // Pines & weeping willows around Qionghua Island
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const rad = 14 + (i % 3) * 6.5;
    const tx = bhX + Math.cos(a) * rad;
    const tz = bhZ + Math.sin(a) * rad * 0.85;
    // Keep clear of central Yong'an Temple axis
    if (Math.abs(tx - bhX) < 9.5 && tz > bhZ) continue;
    const ty = getTerrainHeight(tx, tz);
    if (ty < 0.2) continue;
    trees.push({
      x: tx,
      y: ty,
      z: tz,
      scale: 0.72 + (i % 4) * 0.14,
      kind: ty < 3.5 ? 'willow' : 'cypress',
    });
  }

  root.add(beihai);

  // ==========================================================================
  // 3. DRUM TOWER & BELL TOWER (鼓楼与钟楼) — z = -455 (Drum at -442, Bell at -472)
  // ==========================================================================
  const drumBell = new THREE.Group();

  // 3A. Drum Tower (鼓楼) at (0, 0, -442) — Crimson-Walled Double-Eaved Pavilion
  const drumTower = new THREE.Group();
  drumTower.position.set(0, 0, -442);
  drumTower.add(
    createGateBastion(ctx, {
      width: 27,
      depth: 17,
      height: 9.4,
      arches: 3,
      material: ctx.materials.crimsonWall,
      parapet: true,
    })
  );
  const drumHall = createImperialHall(ctx, {
    width: 21.5,
    depth: 12.2,
    wallHeight: 6.2,
    roofHeight: 6.4,
    roofStyle: 'xieshan',
    roofColor: 'grey',
    doubleEave: true,
    greenTrim: true,
    bays: 5,
    plinthHeight: 0.7,
    lanterns: true,
  });
  drumHall.position.y = 9.4;
  drumTower.add(drumHall);

  drumBell.add(drumTower);

  // 3B. Bell Tower (钟楼) at (0, 0, -472) — Fireproof All-Grey Stone & Brick Architecture
  const bellTower = new THREE.Group();
  bellTower.position.set(0, 0, -472);
  bellTower.add(
    createGateBastion(ctx, {
      width: 19.5,
      depth: 19.5,
      height: 10.2,
      arches: 1,
      material: ctx.materials.cityBrick,
      parapet: true,
      parapetCrenellations: false,
      marbleBase: true,
    })
  );

  // Upper fireproof all-brick vaulted belfry with 4 arched openings + gleaming Giant Bronze Bell!
  const belfry = new THREE.Mesh(
    new THREE.BoxGeometry(13.8, 7.2, 13.8),
    ctx.materials.cityBrick
  );
  belfry.position.y = 10.2 + 3.6;
  belfry.castShadow = true;
  bellTower.add(belfry);

  // Dark arched bell portals on all 4 facades
  for (let side = 0; side < 4; side++) {
    const a = (side * Math.PI) * 0.5;
    const archVoid = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 4.8, 0.35),
      ctx.materials.darkVoid
    );
    archVoid.position.set(Math.sin(a) * 6.85, 10.2 + 3.0, Math.cos(a) * 6.85);
    archVoid.rotation.y = a;
    bellTower.add(archVoid);
  }

  // Visible bronze Great Bell silhouette inside the south arch
  const bronzeBell = new THREE.Mesh(
    new THREE.CylinderGeometry(1.1, 1.65, 3.2, 14),
    ctx.materials.bronzePatina
  );
  bronzeBell.position.set(0, 10.2 + 3.2, 6.2);
  bellTower.add(bronzeBell);

  // Sweeping dark-grey glazed double-eaved Xieshan roof with emerald-green trim
  const bellRoof = createImperialHall(ctx, {
    width: 14.2,
    depth: 14.2,
    wallHeight: 0.4,
    roofHeight: 6.4,
    roofStyle: 'xieshan',
    roofColor: 'grey',
    doubleEave: true,
    greenTrim: true,
    bays: 3,
    plinthHeight: 0,
    lanterns: false,
    windows: false,
  });
  bellRoof.position.y = 17.0;
  bellTower.add(bellRoof);

  drumBell.add(bellTower);
  root.add(drumBell);

  // ==========================================================================
  // 4. NATIONAL CENTRE FOR THE PERFORMING ARTS (国家大剧院 "水上明珠 / 巨蛋")
  // ==========================================================================
  const ncpa = new THREE.Group();
  const ncpaPos = LANDMARK_MAP.ncpa.position;
  // Center at z = 28.5 (6.5u south of 22) so north pool edge at z=13.5 cleanly clears Chang'an Ave!
  ncpa.position.set(ncpaPos[0], 0, 28.5);

  const poolRX = 26.5;
  const poolRZ = 15.0;

  // Sleek dark-granite oval pool coping rim
  const rimGeo = new THREE.CylinderGeometry(1, 1.02, 0.55, 56);
  rimGeo.scale(poolRX, 1, poolRZ);
  ctx.disposables.push(rimGeo);
  const poolRimMat = new THREE.MeshStandardMaterial({
    color: 0x3b4048,
    roughness: 0.55,
    metalness: 0.15,
  });
  ctx.disposables.push(poolRimMat);
  const poolRim = new THREE.Mesh(rimGeo, poolRimMat);
  poolRim.position.y = 0.28;
  poolRim.receiveShadow = true;
  ncpa.add(poolRim);

  // Mirror-like dark sapphire oval reflecting water surface
  const waterGeo = new THREE.CylinderGeometry(1, 1, 0.12, 56);
  waterGeo.scale(poolRX - 1.1, 1, poolRZ - 1.0);
  ctx.disposables.push(waterGeo);
  const ncpaWaterMat = new THREE.MeshStandardMaterial({
    color: 0x0d2638,
    roughness: 0.06,
    metalness: 0.52,
    emissive: new THREE.Color(0x1b3a54),
    emissiveIntensity: 0.08,
  });
  ctx.disposables.push(ncpaWaterMat);
  ctx.registerEmissive(ncpaWaterMat, 0.04, 0.42);

  const poolWater = new THREE.Mesh(waterGeo, ncpaWaterMat);
  poolWater.position.y = 0.54;
  ncpa.add(poolWater);

  // Submerged luminous perimeter LED ring around dome waterline
  const ledRingGeo = new THREE.TorusGeometry(1, 0.015, 8, 56);
  ledRingGeo.rotateX(Math.PI * 0.5);
  ledRingGeo.scale(20.1, 1, 13.3);
  ctx.disposables.push(ledRingGeo);
  const ncpaLedMat = new THREE.MeshStandardMaterial({
    color: 0xffe4ad,
    emissive: new THREE.Color(0xffbe5e),
    emissiveIntensity: 0.05,
    roughness: 0.2,
  });
  ctx.disposables.push(ncpaLedMat);
  ctx.registerEmissive(ncpaLedMat, 0.05, 1.45);
  const ledRing = new THREE.Mesh(ledRingGeo, ncpaLedMat);
  ledRing.position.y = 0.62;
  ncpa.add(ledRing);

  // Underwater glass-roofed entrance corridor extending north to plaza
  const corridor = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 0.36, 13.5),
    ncpaLedMat
  );
  corridor.position.set(0, 0.58, -10.5);
  ncpa.add(corridor);

  // Sculpted Super-Ellipsoid Dome ("巨蛋") split cleanly into:
  // 1) Brushed Silver-Titanium Side Shells
  // 2) Iconic Parted Curved Glass Curtain (拉开帷幕) on North & South faces!
  const domeRX = 19.6;
  const domeRZ = 12.8;
  const domeRY = 13.6;

  const titaniumTex = createNCPATitaniumTexture();
  const titaniumMat = patchImperialMaterial(
    new THREE.MeshStandardMaterial({
      map: titaniumTex,
      color: 0xdce4ee,
      roughness: 0.22,
      metalness: 0.82,
    }),
    ctx.uniforms,
    { snowScale: 0.62, nightColor: 0x9ec5ff, nightStrength: 0.2 }
  );
  ctx.disposables.push(titaniumTex, titaniumMat);

  const curtainTex = createNCPACurtainGlassTextures();
  const curtainMat = new THREE.MeshStandardMaterial({
    map: curtainTex.map,
    emissive: new THREE.Color(0xffb552),
    emissiveMap: curtainTex.emissiveMap,
    emissiveIntensity: 0.12,
    roughness: 0.14,
    metalness: 0.45,
  });
  ctx.disposables.push(curtainTex.map, curtainTex.emissiveMap, curtainMat);
  ctx.registerEmissive(curtainMat, 0.1, 1.35);

  // Build full super-ellipsoid geometry with 2 material groups (0 = titanium shell, 1 = parted glass curtain!)
  const lonSegs = 48;
  const latSegs = 22;
  const dPos: number[] = [];
  const dUvs: number[] = [];
  const titIdx: number[] = [];
  const glassIdx: number[] = [];

  for (let lat = 0; lat <= latSegs; lat++) {
    const phi = (lat / latSegs) * (Math.PI * 0.5); // 0 = base waterline, PI/2 = apex
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);
    // Super-ellipsoid vertical profile (gently fuller shoulders like Paul Andreu's real egg!)
    const y = domeRY * Math.pow(sinPhi, 0.88);
    const rScale = Math.pow(cosPhi, 0.92);

    for (let lon = 0; lon <= lonSegs; lon++) {
      const u = lon / lonSegs;
      const theta = u * Math.PI * 2;
      const x = domeRX * rScale * Math.cos(theta);
      const z = domeRZ * rScale * Math.sin(theta);
      dPos.push(x, y, z);
      dUvs.push(u * 2, 1 - lat / latSegs);
    }
  }

  const stride = lonSegs + 1;
  for (let lat = 0; lat < latSegs; lat++) {
    const latNorm = (lat + 0.5) / latSegs; // 0 at bottom, 1 at top
    for (let lon = 0; lon < lonSegs; lon++) {
      const thetaMid = ((lon + 0.5) / lonSegs) * Math.PI * 2;
      // Parted-curtain silhouette centered at North (3PI/2) & South (PI/2):
      // Wide at waterline, curving inward gracefully toward apex!
      const distFromSouth = Math.abs(Math.atan2(Math.sin(thetaMid - Math.PI * 0.5), Math.cos(thetaMid - Math.PI * 0.5)));
      const distFromNorth = Math.abs(Math.atan2(Math.sin(thetaMid - Math.PI * 1.5), Math.cos(thetaMid - Math.PI * 1.5)));
      const curtainHalfWidth = 0.62 * Math.pow(1 - latNorm, 0.72);
      const isGlassCurtain =
        latNorm < 0.88 &&
        (distFromSouth < curtainHalfWidth || distFromNorth < curtainHalfWidth);

      const a = lat * stride + lon;
      const b = a + 1;
      const c = (lat + 1) * stride + lon;
      const d = c + 1;
      const target = isGlassCurtain ? glassIdx : titIdx;
      target.push(a, c, b, b, c, d);
    }
  }

  const domeGeo = new THREE.BufferGeometry();
  domeGeo.setAttribute('position', new THREE.Float32BufferAttribute(dPos, 3));
  domeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(dUvs, 2));
  domeGeo.setIndex([...titIdx, ...glassIdx]);
  domeGeo.addGroup(0, titIdx.length, 0);
  domeGeo.addGroup(titIdx.length, glassIdx.length, 1);
  domeGeo.computeVertexNormals();
  ctx.disposables.push(domeGeo);

  const domeMesh = new THREE.Mesh(domeGeo, [titaniumMat, curtainMat]);
  domeMesh.position.y = 0.45;
  domeMesh.castShadow = true;
  domeMesh.receiveShadow = true;
  ncpa.add(domeMesh);

  // Subtle night shimmer on NCPA reflecting pool
  ctx.registerUpdate((elapsed, nightFactor) => {
    ncpaWaterMat.roughness = 0.06 + 0.025 * Math.sin(elapsed * 1.4);
    if (nightFactor > 0.02) {
      ncpaLedMat.emissiveIntensity =
        0.05 + nightFactor * (1.35 + 0.12 * Math.sin(elapsed * 2.1));
    }
  });

  root.add(ncpa);

  // Add all instanced park trees (Temple of Heaven & Beihai)
  addImperialTreeGrove(root, ctx, trees);

  return root;
}
