import * as THREE from 'three';
import { getTerrainHeight } from '../../core/worldConfig';
import {
  addImperialTreeGrove,
  addMarbleBalustradeRect,
  createArchedMarbleBridge,
  createCurvedConicalRoofGeometry,
  createImperialHall,
  createImperialPavilion,
  createImperialRoof,
  createPaifang,
  type ImperialContext,
  type TreeSpec,
} from './helpers';

/**
 * Builds the complete Summer Palace (颐和园) around Longevity Hill (-960, -1055)
 * & Kunming Lake (-960, -920):
 * - Soaring 3-story, 4-eaved octagonal Tower of Buddhist Incense (佛香阁) on stone bastion
 * - Summit Sea of Wisdom (智慧海)
 * - Cascading Paiyun Hall (排云殿), Paiyun Gate & Cloud-Dispelling Paifang
 * - Curved painted lakeside Long Corridor (长廊) with 4 octagonal pavilions
 * - Marble Boat (石舫 / 清晏舫)
 * - Iconic 17-Arch White Stone Bridge (十七孔桥) spanning Kunming Lake to Nanhu Island
 * - Nanhu Island Pavilions & East Embankment Kuoru Pavilion (廓如亭 / 铜牛)
 */
export function buildSummerPalace(ctx: ImperialContext): THREE.Group {
  const root = new THREE.Group();
  root.name = 'imperial-summer-palace';

  const cx = -960;

  // ==========================================================================
  // 1. TOWER OF BUDDHIST INCENSE (佛香阁) — Perched on Longevity Hill (-960, y, -1032)
  // ==========================================================================
  const fxgZ = -1032;
  const fxgY = getTerrainHeight(cx, fxgZ); // ~32.5m on Longevity Hill south slope
  const fxg = new THREE.Group();
  fxg.position.set(cx, fxgY, fxgZ);

  // Towering 15.5m tapered stone retaining bastion (石砌高台) sinking -15m into cliffside!
  const bastionH = 15.5;
  const sinkDepth = 16.0;
  const totalStoneH = bastionH + sinkDepth;

  const bastionGeo = new THREE.CylinderGeometry(13.5, 16.8, totalStoneH, 4);
  bastionGeo.rotateY(Math.PI * 0.25);
  ctx.disposables.push(bastionGeo);
  const bastion = new THREE.Mesh(bastionGeo, ctx.materials.graniteGrey);
  bastion.position.y = bastionH - totalStoneH * 0.5;
  bastion.castShadow = true;
  bastion.receiveShadow = true;
  fxg.add(bastion);

  // Decorative recessed arched stone niches on the south face of the bastion
  for (const ox of [-5.2, 0, 5.2]) {
    const niche = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 4.2, 0.5),
      ctx.materials.darkVoid
    );
    niche.position.set(ox, bastionH * 0.45, 10.6);
    fxg.add(niche);
  }

  // White marble platform terrace & balustrade crowning the stone bastion
  const platCap = new THREE.Mesh(
    new THREE.BoxGeometry(20.2, 1.1, 20.2),
    ctx.materials.whiteMarble
  );
  platCap.position.y = bastionH + 0.55;
  platCap.receiveShadow = true;
  fxg.add(platCap);
  addMarbleBalustradeRect(fxg, ctx, 19.6, 19.6, bastionH + 1.1, {
    height: 1.0,
    southGap: 5.5,
    postSpacing: 3.1,
  });

  // Symmetrical East & West ascending covered retaining stairs flanking Foxiangge
  for (const side of [-1, 1]) {
    const stairRun = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 2.2, 18),
      ctx.materials.carvedMarble
    );
    stairRun.position.set(side * 12.2, bastionH * 0.46, 5.5);
    stairRun.rotation.x = 0.62;
    fxg.add(stairRun);
  }

  // Soaring 3-Story, 4-Eaved Octagonal Wooden Tower (八面三层四重檐佛香阁)
  const towerY = bastionH + 1.1;
  const rotOff = Math.PI / 8;

  // Lower octagonal veranda & sweeping 1st eave skirt
  const lowerEaveGeo = createCurvedConicalRoofGeometry(11.6, 8.2, 2.5, 8, 0.58, 6, 2);
  ctx.disposables.push(lowerEaveGeo);
  const lowerEave = new THREE.Mesh(lowerEaveGeo, ctx.materials.roofGold);
  lowerEave.position.y = towerY + 3.4;
  lowerEave.castShadow = true;
  fxg.add(lowerEave);

  // Core 3-story octagonal golden pavilion rising above the lower eave skirt
  const towerBody = createImperialPavilion(ctx, {
    radius: 8.4,
    sides: 8,
    tiers: 3,
    baseHeight: 0.8,
    storyHeight: 4.5,
    roofColor: 'gold',
    lanterns: true,
  });
  towerBody.position.y = towerY;
  fxg.add(towerBody);

  // Extra golden octagonal corner pillars framing the broad veranda
  const verColGeo = new THREE.CylinderGeometry(0.24, 0.28, 3.6, 6);
  ctx.disposables.push(verColGeo);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + rotOff;
    const col = new THREE.Mesh(verColGeo, ctx.materials.crimsonColumn);
    col.position.set(Math.cos(a) * 9.2, towerY + 1.8, Math.sin(a) * 9.2);
    fxg.add(col);
  }

  root.add(fxg);

  // ==========================================================================
  // 2. HALL OF THE SEA OF WISDOM (智慧海) — Summit of Longevity Hill (-960, 48, -1056)
  // ==========================================================================
  const zhhZ = -1056;
  const zhhY = getTerrainHeight(cx, zhhZ);
  const zhh = createImperialHall(ctx, {
    width: 17,
    depth: 10.5,
    wallHeight: 5.4,
    roofHeight: 4.8,
    roofStyle: 'wudian',
    roofColor: 'gold',
    greenTrim: true,
    bays: 5,
    plinthHeight: 1.4,
    foundationDepth: 8.5,
    lanterns: true,
  });
  zhh.position.set(cx, zhhY, zhhZ);
  root.add(zhh);

  // ==========================================================================
  // 3. PAIYUN HALL TERRACES (排云殿 / 排云门 / 云辉玉宇牌坊) DESCENDING TO KUNMING LAKE
  // ==========================================================================
  const pydZ = -1013;
  const pydY = getTerrainHeight(cx, pydZ);
  const paiyunHall = createImperialHall(ctx, {
    width: 24,
    depth: 11.2,
    wallHeight: 5.0,
    roofHeight: 5.2,
    roofStyle: 'xieshan',
    roofColor: 'gold',
    doubleEave: true,
    bays: 7,
    plinthHeight: 1.6,
    foundationDepth: 9.0,
    lanterns: true,
  });
  paiyunHall.position.set(cx, pydY, pydZ);
  root.add(paiyunHall);

  // East & West flanking Paiyun courtyard side halls
  for (const side of [-1, 1]) {
    const sx = cx + side * 20;
    const sy = getTerrainHeight(sx, -1011);
    const wing = createImperialHall(ctx, {
      width: 12,
      depth: 6.4,
      wallHeight: 3.4,
      roofHeight: 2.8,
      roofStyle: 'xieshan',
      roofColor: 'gold',
      bays: 3,
      plinthHeight: 1.0,
      foundationDepth: 6.5,
      lanterns: false,
    });
    wing.rotation.y = Math.PI * 0.5;
    wing.position.set(sx, sy, -1011);
    root.add(wing);
  }

  // Paiyun Gate (排云门) near lakefront at z = -999
  const pymY = Math.max(0.2, getTerrainHeight(cx, -999));
  const paiyunGate = createImperialHall(ctx, {
    width: 14.5,
    depth: 6.8,
    wallHeight: 3.8,
    roofHeight: 3.2,
    roofStyle: 'xieshan',
    roofColor: 'gold',
    bays: 5,
    plinthHeight: 0.9,
    foundationDepth: 4.0,
  });
  paiyunGate.position.set(cx, pymY, -999);
  root.add(paiyunGate);

  // Iconic Cloud-Dispelling Lakeside Archway (云辉玉宇牌坊) on the marble quay facing Kunming Lake
  const quay = new THREE.Mesh(
    new THREE.BoxGeometry(16, 1.4, 8),
    ctx.materials.whiteMarble
  );
  quay.position.set(cx, 0.25, -990);
  root.add(quay);

  const lakesidePaifang = createPaifang(ctx, 11.5, 7.6, 'gold');
  lakesidePaifang.position.set(cx, 0.95, -989);
  root.add(lakesidePaifang);

  // ==========================================================================
  // 4. PAINTED LAKESIDE LONG CORRIDOR (长廊) & 4 OCTAGONAL PAVILIONS + MARBLE BOAT (石舫)
  // ==========================================================================
  // Graceful arc hugging the northern shore of Kunming Lake just above water level
  const corridorWaypoints: Array<[number, number]> = [
    [-1056, -982],
    [-1030, -994],
    [-1000, -1001],
    [-972, -1002], // west of Paiyun Gate
    [-948, -1002], // east of Paiyun Gate
    [-918, -1000],
    [-888, -992],
    [-862, -979],
  ];

  // Build painted timber gallery runs between consecutive waypoints (skipping gap across Paiyun Gate)
  for (let i = 0; i < corridorWaypoints.length - 1; i++) {
    if (i === 3) continue; // opening for Paiyun Gate axis
    const [x0, z0] = corridorWaypoints[i];
    const [x1, z1] = corridorWaypoints[i + 1];
    const mx = (x0 + x1) * 0.5;
    const mz = (z0 + z1) * 0.5;
    const len = Math.hypot(x1 - x0, z1 - z0);
    const angle = Math.atan2(x1 - x0, z1 - z0);
    const baseY = Math.max(0.35, getTerrainHeight(mx, mz));

    const seg = new THREE.Group();
    seg.position.set(mx, baseY, mz);
    seg.rotation.y = angle + Math.PI * 0.5;

    // Stone shoreline terrace foundation dipping into bank
    const stoneBase = new THREE.Mesh(
      new THREE.BoxGeometry(len + 0.5, 3.0, 4.2),
      ctx.materials.whiteMarble
    );
    stoneBase.position.y = -1.2;
    seg.add(stoneBase);

    // Paired crimson colonnade along length of Long Corridor
    const colCount = Math.max(3, Math.round(len / 4.2));
    const colGeo = new THREE.CylinderGeometry(0.16, 0.19, 3.1, 6);
    ctx.disposables.push(colGeo);
    for (let c = 0; c <= colCount; c++) {
      const lx = -len * 0.5 + (len * c) / colCount;
      for (const lz of [-1.45, 1.45]) {
        const col = new THREE.Mesh(colGeo, ctx.materials.crimsonColumn);
        col.position.set(lx, 1.85, lz);
        seg.add(col);
      }
    }

    // Painted colorful Suzhou-style frieze lintel (苏式彩画枋)
    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(len + 0.4, 0.65, 3.3),
      ctx.materials.dougongFrieze
    );
    beam.position.y = 3.25;
    seg.add(beam);

    // Curved grey-tile-with-green-trim gallery roof
    const galRoof = createImperialRoof(ctx, {
      width: len + 0.8,
      depth: 3.6,
      height: 1.55,
      style: 'xieshan',
      color: 'grey',
      greenTrim: true,
      ridgeScale: 0.42,
    });
    galRoof.position.y = 3.55;
    seg.add(galRoof);

    root.add(seg);
  }

  // 4 Famous Octagonal Pavilions punctuating the Long Corridor (留佳 / 寄澜 / 秋水 / 清遥)
  const corridorPavilions: Array<[number, number]> = [
    [-1030, -994],
    [-986, -1002],
    [-932, -1001],
    [-888, -992],
  ];
  for (const [px, pz] of corridorPavilions) {
    const py = Math.max(0.35, getTerrainHeight(px, pz));
    const pav = createImperialPavilion(ctx, {
      radius: 3.4,
      sides: 8,
      tiers: 2,
      baseHeight: 0.7,
      storyHeight: 2.8,
      roofColor: 'green',
      foundationDepth: 3.5,
      lanterns: true,
    });
    pav.position.set(px, py, pz);
    root.add(pav);
  }

  // Iconic Marble Boat (石舫 / 清晏舫) in NW Kunming Lake cove (-1058, -0.35, -962)
  const boat = new THREE.Group();
  boat.position.set(-1058, -0.35, -962);
  boat.rotation.y = 0.25;

  const hull = new THREE.Mesh(
    new THREE.BoxGeometry(16.5, 2.5, 5.0),
    ctx.materials.whiteMarble
  );
  hull.position.y = 0.45;
  hull.castShadow = true;
  boat.add(hull);

  // Pointed prow stone bow
  const bow = new THREE.Mesh(
    new THREE.ConeGeometry(2.6, 4.2, 4),
    ctx.materials.carvedMarble
  );
  bow.rotation.z = -Math.PI * 0.5;
  bow.rotation.x = Math.PI * 0.25;
  bow.position.set(10.0, 0.55, 0);
  boat.add(bow);

  // 2-story painted lakeside pavilion cabin atop marble hull
  const cabin = createImperialHall(ctx, {
    width: 13.5,
    depth: 4.2,
    wallHeight: 3.6,
    roofHeight: 2.2,
    roofStyle: 'xieshan',
    roofColor: 'blue',
    bays: 5,
    plinthHeight: 0.3,
    lanterns: true,
  });
  cabin.position.y = 1.7;
  boat.add(cabin);
  root.add(boat);

  // ==========================================================================
  // 5. ICONIC SEVENTEEN-ARCH BRIDGE (十七孔桥) & NANHU ISLAND (南湖岛)
  // ==========================================================================
  // Spans Kunming Lake cleanly from East Embankment (-836, -882) to Nanhu Island (-900, -876)
  const bStartX = -836;
  const bStartZ = -882;
  const bEndX = -900;
  const bEndZ = -876;
  const bDx = bEndX - bStartX;
  const bDz = bEndZ - bStartZ;
  const bridgeLen = Math.hypot(bDx, bDz) + 4.0; // 68 units anchoring cleanly into both shores!

  const seventeenArchBridge = createArchedMarbleBridge(ctx, {
    length: bridgeLen,
    width: 4.8,
    arches: 17,
    maxRise: 3.3,
    baseY: 0.38,
    pierDepth: 3.6,
  });
  seventeenArchBridge.position.set((bStartX + bEndX) * 0.5, 0, (bStartZ + bEndZ) * 0.5);
  seventeenArchBridge.rotation.y = Math.atan2(bDx, bDz);
  root.add(seventeenArchBridge);

  // East Bridgehead: Kuoru Octagonal Pavilion (廓如亭 — largest pavilion in China!) & Bronze Ox
  const kuoru = createImperialPavilion(ctx, {
    radius: 5.4,
    sides: 8,
    tiers: 2,
    baseHeight: 1.2,
    storyHeight: 3.6,
    roofColor: 'gold',
    foundationDepth: 3.5,
    lanterns: true,
  });
  kuoru.position.set(-831, Math.max(0.2, getTerrainHeight(-831, -894)), -894);
  root.add(kuoru);

  // Iconic Bronze Ox (铜牛) pedestal on the eastern embankment beside the bridge
  const oxBase = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 1.4, 3.6),
    ctx.materials.carvedMarble
  );
  oxBase.position.set(-834, 0.7, -875);
  root.add(oxBase);
  const oxBody = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 1.1, 2.2),
    ctx.materials.bronzePatina
  );
  oxBody.position.set(-834, 1.9, -875);
  root.add(oxBody);

  // Nanhu Island (南湖岛, peak around -918, -875) — Hanxu Hall (涵虚堂) & Dragon King Shrine
  const nhX = -918;
  const nhZ = -875;
  const nhY = Math.max(1.2, getTerrainHeight(nhX, nhZ));

  const hanxu = createImperialHall(ctx, {
    width: 15,
    depth: 9.2,
    wallHeight: 4.2,
    roofHeight: 3.8,
    roofStyle: 'xieshan',
    roofColor: 'gold',
    doubleEave: true,
    bays: 5,
    plinthHeight: 1.2,
    foundationDepth: 5.5,
    lanterns: true,
  });
  hanxu.position.set(nhX, nhY, nhZ);
  root.add(hanxu);

  // Moon-Viewing Pavilion on Nanhu Island west point
  const nhPav = createImperialPavilion(ctx, {
    radius: 3.2,
    sides: 6,
    tiers: 1,
    baseHeight: 0.9,
    storyHeight: 2.6,
    roofColor: 'green',
    foundationDepth: 4.2,
    lanterns: false,
  });
  nhPav.position.set(-932, Math.max(0.6, getTerrainHeight(-932, -878)), -878);
  root.add(nhPav);

  // ==========================================================================
  // 6. LONGEVITY HILL IMPERIAL PINES, AUTUMN MAPLES & LAKESIDE WILLOWS
  // ==========================================================================
  const spTrees: TreeSpec[] = [];

  // Pines & fiery autumn maples blanketing Longevity Hill
  for (let i = 0; i < 82; i++) {
    const ang = i * 2.39996;
    const rad = 18 + Math.sqrt(i / 82) * 86;
    const tx = cx + Math.cos(ang) * rad * 1.15;
    const tz = -1055 + Math.sin(ang) * rad * 0.56;
    // Keep clear of central axis (Zhh -> Fxg -> Paiyun Hall -> Paiyun Gate)
    if (Math.abs(tx - cx) < 18 && tz > -1068 && tz < -992) continue;
    if (tz > -998) continue;
    const ty = getTerrainHeight(tx, tz);
    if (ty < 1.2) continue;
    spTrees.push({
      x: tx,
      y: ty,
      z: tz,
      scale: 0.95 + (i % 5) * 0.18,
      kind: i % 3 === 0 ? 'maple' : 'cypress',
    });
  }

  // Graceful weeping willows lining East Embankment & Nanhu Island shoreline
  for (let i = 0; i < 16; i++) {
    const wz = -962 + i * 9.5;
    const wx = -828 + Math.sin(i * 0.4) * 5;
    if (Math.abs(wz + 882) < 14) continue; // clear bridgehead
    const wy = getTerrainHeight(wx, wz);
    if (wy < -0.1) continue;
    spTrees.push({
      x: wx,
      y: wy,
      z: wz,
      scale: 0.92 + (i % 3) * 0.15,
      kind: 'willow',
    });
  }

  // Nanhu Island cypresses & willows
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const tx = nhX + Math.cos(a) * 14;
    const tz = nhZ + Math.sin(a) * 11;
    if (tx > nhX + 8 && Math.abs(tz - nhZ) < 5) continue; // clear 17-arch bridge landing
    const ty = getTerrainHeight(tx, tz);
    if (ty < 0.3) continue;
    spTrees.push({
      x: tx,
      y: ty,
      z: tz,
      scale: 0.78 + (i % 3) * 0.12,
      kind: i % 2 === 0 ? 'willow' : 'cypress',
    });
  }

  addImperialTreeGrove(root, ctx, spTrees);

  return root;
}
