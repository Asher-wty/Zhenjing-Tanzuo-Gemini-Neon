import * as THREE from 'three';
import { getTerrainHeight } from '../../core/worldConfig';
import {
  addImperialTreeGrove,
  addMarbleBalustradeRect,
  createArchedMarbleBridge,
  createCornerWatchtower,
  createGateBastion,
  createImperialHall,
  createImperialPavilion,
  createStoneLion,
  createSumeruTerrace,
  type ImperialContext,
  type TreeSpec,
} from './helpers';

/**
 * Helper to create a battered crimson palace wall segment capped with golden glazed tiles.
 */
function createPalaceWallRun(
  ctx: ImperialContext,
  length: number,
  height: number,
  thickness: number
): THREE.Group {
  const g = new THREE.Group();
  const wall = new THREE.Mesh(
    new THREE.BoxGeometry(length, height, thickness),
    ctx.materials.crimsonWall
  );
  wall.position.y = height * 0.5;
  wall.castShadow = true;
  wall.receiveShadow = true;
  g.add(wall);

  // White marble dado base trim
  const dado = new THREE.Mesh(
    new THREE.BoxGeometry(length + 0.1, 0.9, thickness + 0.5),
    ctx.materials.whiteMarble
  );
  dado.position.y = 0.45;
  g.add(dado);

  // Golden glazed wall coping crest (琉璃瓦墙顶)
  const cap = new THREE.Mesh(
    new THREE.BoxGeometry(length + 0.2, 0.72, thickness + 0.65),
    ctx.materials.roofGold
  );
  cap.position.y = height + 0.36;
  cap.castShadow = true;
  g.add(cap);

  return g;
}

/**
 * Builds one authentic walled quadrangle courtyard for the East/West Six Palaces (东西六宫).
 */
function createSixPalaceCourtyard(
  ctx: ImperialContext,
  width: number,
  depth: number,
  roofColor: 'gold' | 'green' = 'gold'
): THREE.Group {
  const g = new THREE.Group();
  const wallH = 3.2;

  // Enclosed crimson courtyard walls
  const northW = new THREE.Mesh(new THREE.BoxGeometry(width, wallH, 0.85), ctx.materials.crimsonWall);
  northW.position.set(0, wallH * 0.5, -depth * 0.5);
  g.add(northW);

  const southW = new THREE.Mesh(new THREE.BoxGeometry(width, wallH, 0.85), ctx.materials.crimsonWall);
  southW.position.set(0, wallH * 0.5, depth * 0.5);
  g.add(southW);

  for (const side of [-1, 1]) {
    const sideW = new THREE.Mesh(new THREE.BoxGeometry(0.85, wallH, depth), ctx.materials.crimsonWall);
    sideW.position.set(side * width * 0.5, wallH * 0.5, 0);
    g.add(sideW);
  }

  // Courtyard entry gate on south wall
  const gate = createImperialHall(ctx, {
    width: 6.2,
    depth: 3.4,
    wallHeight: 2.8,
    roofHeight: 1.9,
    roofStyle: 'xieshan',
    roofColor,
    bays: 3,
    plinthHeight: 0.45,
    lanterns: false,
    windows: false,
  });
  gate.position.set(0, 0, depth * 0.5);
  g.add(gate);

  // Main Imperial Consort Hall in center
  const mainHall = createImperialHall(ctx, {
    width: width * 0.62,
    depth: 6.0,
    wallHeight: 3.4,
    roofHeight: 2.8,
    roofStyle: 'xieshan',
    roofColor,
    bays: 5,
    plinthHeight: 0.75,
    lanterns: false,
    windows: true,
  });
  mainHall.position.set(0, 0, -depth * 0.1);
  g.add(mainHall);

  // Flanking side halls (东西配殿)
  for (const side of [-1, 1]) {
    const wing = createImperialHall(ctx, {
      width: 6.2,
      depth: 3.2,
      wallHeight: 2.6,
      roofHeight: 1.75,
      roofStyle: 'xieshan',
      roofColor: 'gold',
      bays: 3,
      plinthHeight: 0.45,
      lanterns: false,
      windows: false,
    });
    wing.rotation.y = Math.PI * 0.5;
    wing.position.set(side * (width * 0.5 - 2.6), 0, depth * 0.14);
    g.add(wing);
  }

  return g;
}

/**
 * Builds the complete Forbidden City (紫禁城) inside its moat perimeter (x ∈ [-101, 101], z ∈ [-247, -68])
 * PLUS Jingshan Park & all 5 summit pavilions (景山万春亭) sitting accurately on getTerrainHeight(x, z).
 */
export function buildForbiddenCityAndJingshan(ctx: ImperialContext): THREE.Group {
  const root = new THREE.Group();
  root.name = 'imperial-forbidden-city-jingshan';

  const wallW = 101; // half-width (x = -101 to +101, safely inside moat inner banks at ±108)
  const wallNorthZ = -247; // safely inside north moat inner bank at -254
  const wallSouthZ = -68; // safely inside south moat inner bank at -62
  const wallH = 10.0;
  const wallT = 5.2;

  // ==========================================================================
  // 1. ENCLOSED CRIMSON PALACE WALLS & 4 ICONIC CORNER WATCHTOWERS (紫禁城墙与角楼)
  // ==========================================================================

  // North wall (split around Shenwumen gate at x = 0, width = 30)
  for (const side of [-1, 1]) {
    const segLen = wallW - 15;
    const nw = createPalaceWallRun(ctx, segLen, wallH, wallT);
    nw.position.set(side * (15 + segLen * 0.5), 0, wallNorthZ);
    root.add(nw);
  }

  // South wall (split around Meridian Gate wings at x = ±26)
  for (const side of [-1, 1]) {
    const segLen = wallW - 26;
    const sw = createPalaceWallRun(ctx, segLen, wallH, wallT);
    sw.position.set(side * (26 + segLen * 0.5), 0, wallSouthZ);
    root.add(sw);
  }

  // East & West walls (split around Donghuamen & Xihuamen gates at z = -152)
  const gateCenterZ = -152;
  const northSideLen = gateCenterZ - wallNorthZ - 11; // 84
  const southSideLen = wallSouthZ - gateCenterZ - 11; // 73
  for (const side of [-1, 1]) {
    const segN = createPalaceWallRun(ctx, northSideLen, wallH, wallT);
    segN.rotation.y = Math.PI * 0.5;
    segN.position.set(side * wallW, 0, wallNorthZ + northSideLen * 0.5);
    root.add(segN);

    const segS = createPalaceWallRun(ctx, southSideLen, wallH, wallT);
    segS.rotation.y = Math.PI * 0.5;
    segS.position.set(side * wallW, 0, wallSouthZ - southSideLen * 0.5);
    root.add(segS);

    // East Glorious Gate (东华门) & West Glorious Gate (西华门)
    const sideGate = new THREE.Group();
    sideGate.position.set(side * wallW, 0, gateCenterZ);
    sideGate.rotation.y = side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    const sgBastion = createGateBastion(ctx, {
      width: 22,
      depth: 9.5,
      height: wallH,
      arches: 3,
      material: ctx.materials.crimsonWall,
      parapet: true,
    });
    sideGate.add(sgBastion);

    const sgHall = createImperialHall(ctx, {
      width: 17,
      depth: 7.5,
      wallHeight: 4.2,
      roofHeight: 4.0,
      roofStyle: 'xieshan',
      roofColor: 'gold',
      doubleEave: true,
      bays: 5,
      plinthHeight: 0.5,
    });
    sgHall.position.y = wallH;
    sideGate.add(sgHall);
    root.add(sideGate);

    // Stone bridges crossing East & West Forbidden City Moat (x = ±108 to ±126)
    const moatBridge = createArchedMarbleBridge(ctx, {
      length: 22,
      width: 6.5,
      arches: 3,
      maxRise: 0.85,
      baseY: 0.25,
      pierDepth: 2.8,
    });
    moatBridge.rotation.y = Math.PI * 0.5;
    moatBridge.position.set(side * 117, 0, gateCenterZ);
    root.add(moatBridge);
  }

  // 4 Exquisite Cross-Gabled Corner Watchtowers (角楼)
  const corners: Array<[number, number]> = [
    [-wallW, wallSouthZ],
    [wallW, wallSouthZ],
    [-wallW, wallNorthZ],
    [wallW, wallNorthZ],
  ];
  for (const [cx, cz] of corners) {
    const tower = createCornerWatchtower(ctx, wallH);
    tower.position.set(cx, 0, cz);
    root.add(tower);
  }

  // ==========================================================================
  // 2. UPRIGHT GATE (端门) ON SOUTH CAUSEWAY & U-SHAPED MERIDIAN GATE (午门五凤楼)
  // ==========================================================================

  // Upright Gate (端门) cleanly inside the dry causeway (x ∈ [-20, 20]) between Tiananmen & Meridian Gate
  const duanmen = new THREE.Group();
  duanmen.position.set(0, 0, -49);
  duanmen.add(
    createGateBastion(ctx, {
      width: 32,
      depth: 10.5,
      height: 7.4,
      arches: 3,
      material: ctx.materials.crimsonWall,
      parapet: true,
    })
  );
  const duanHall = createImperialHall(ctx, {
    width: 24,
    depth: 8.2,
    wallHeight: 4.5,
    roofHeight: 4.4,
    roofStyle: 'xieshan',
    roofColor: 'gold',
    doubleEave: true,
    bays: 7,
    plinthHeight: 0.5,
  });
  duanHall.position.y = 7.4;
  duanmen.add(duanHall);
  root.add(duanmen);

  // U-shaped Meridian Gate (午门) — main north bastion at z = -76, wings extending south to z = -64 (north of moat!)
  const wumen = new THREE.Group();
  wumen.position.set(0, 0, -76);

  const wumenH = 10.2;
  const wumenMain = createGateBastion(ctx, {
    width: 52,
    depth: 12.5,
    height: wumenH,
    arches: 3,
    material: ctx.materials.crimsonWall,
    parapet: true,
  });
  wumen.add(wumenMain);

  // Central grand 9-bay Wudian Gate Hall (午门正楼)
  const wumenHall = createImperialHall(ctx, {
    width: 40,
    depth: 10.0,
    wallHeight: 5.8,
    roofHeight: 6.4,
    roofStyle: 'wudian',
    roofColor: 'gold',
    doubleEave: true,
    bays: 9,
    plinthHeight: 0.8,
  });
  wumenHall.position.y = wumenH;
  wumen.add(wumenHall);

  // Flanking U-shaped wing bastions & Four Square Pyramidal Corner Pavilions (五凤楼)
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(
      new THREE.BoxGeometry(9.5, wumenH, 16.5),
      ctx.materials.crimsonWall
    );
    wing.position.set(side * 26.2, wumenH * 0.5, 4.5);
    wing.castShadow = true;
    wing.receiveShadow = true;
    wumen.add(wing);

    addMarbleBalustradeRect(wumen, ctx, 9.2, 16.0, wumenH, { height: 0.85, postSpacing: 3.0 });

    // Wing corridor gallery connecting the two corner pavilions
    const wingGal = createImperialHall(ctx, {
      width: 11.5,
      depth: 5.4,
      wallHeight: 3.6,
      roofHeight: 2.8,
      roofStyle: 'xieshan',
      roofColor: 'gold',
      bays: 3,
      plinthHeight: 0.5,
      lanterns: false,
    });
    wingGal.rotation.y = Math.PI * 0.5;
    wingGal.position.set(side * 26.2, wumenH, 4.8);
    wumen.add(wingGal);

    // Pair of square golden pyramidal corner pavilions on each wing
    for (const pz of [-2.2, 10.8]) {
      const pav = createImperialPavilion(ctx, {
        radius: 3.4,
        sides: 4,
        tiers: 2,
        baseHeight: 0.6,
        storyHeight: 3.2,
        roofColor: 'gold',
        lanterns: false,
      });
      pav.position.set(side * 26.2, wumenH, pz);
      wumen.add(pav);
    }
  }
  root.add(wumen);

  // ==========================================================================
  // 3. INNER GOLDEN WATER RIVER (内金水河) & 5 CURVED WHITE MARBLE BRIDGES
  // ==========================================================================
  const innerRiverGroup = new THREE.Group();
  innerRiverGroup.position.set(0, 0, -90);

  const innerWaterMat = new THREE.MeshStandardMaterial({
    color: 0x1a5160,
    roughness: 0.14,
    metalness: 0.32,
  });
  ctx.disposables.push(innerWaterMat);

  // Bow-shaped Inner Golden Water River made of 5 smoothly overlapping angled segments (zero seams!)
  const riverSegs: Array<[number, number, number, number]> = [
    [-50, 2.2, 26.2, -0.24],
    [-26, -0.3, 26.2, -0.07],
    [0, -1.0, 29.8, 0],
    [26, -0.3, 26.2, 0.07],
    [50, 2.2, 26.2, 0.24],
  ];
  for (const [rx, rz, len, rotY] of riverSegs) {
    const seg = new THREE.Group();
    seg.position.set(rx, 0, rz);
    seg.rotation.y = rotY;

    const water = new THREE.Mesh(new THREE.BoxGeometry(len, 0.28, 3.8), innerWaterMat);
    water.position.y = 0.16;
    seg.add(water);

    for (const bSide of [-1, 1]) {
      const curb = new THREE.Mesh(
        new THREE.BoxGeometry(len, 0.52, 0.55),
        ctx.materials.carvedMarble
      );
      curb.position.set(0, 0.28, bSide * 2.1);
      seg.add(curb);
    }
    innerRiverGroup.add(seg);
  }

  // 5 Arched White Marble Inner Golden Water Bridges
  const innerBridges = [
    { x: 0, w: 3.6, rise: 1.05 },
    { x: -7.5, w: 2.6, rise: 0.92 },
    { x: 7.5, w: 2.6, rise: 0.92 },
    { x: -15.0, w: 2.4, rise: 0.85 },
    { x: 15.0, w: 2.4, rise: 0.85 },
  ];
  for (const b of innerBridges) {
    const br = createArchedMarbleBridge(ctx, {
      length: 7.4,
      width: b.w,
      arches: 1,
      maxRise: b.rise,
      baseY: 0.3,
      pierDepth: 0.4,
    });
    br.position.set(b.x, 0, -1.0);
    innerRiverGroup.add(br);
  }
  root.add(innerRiverGroup);

  // ==========================================================================
  // 4. GATE OF SUPREME HARMONY (太和门) & COURTYARD GALLERIES
  // ==========================================================================
  const taihemen = new THREE.Group();
  taihemen.position.set(0, 0, -104);

  const thmTerrace = createSumeruTerrace(ctx, {
    width: 38,
    depth: 16,
    tiers: 1,
    tierHeight: 2.1,
    southStairs: true,
    northStairs: true,
    dragonRamp: true,
  });
  taihemen.add(thmTerrace.group);

  const thmHall = createImperialHall(ctx, {
    width: 30,
    depth: 11.5,
    wallHeight: 5.2,
    roofHeight: 5.5,
    roofStyle: 'xieshan',
    roofColor: 'gold',
    doubleEave: true,
    bays: 7,
    plinthHeight: 0.6,
  });
  thmHall.position.y = thmTerrace.topY;
  taihemen.add(thmHall);

  // Flanking Imperial Bronze Lions guarding Taihemen
  for (const side of [-1, 1]) {
    const lion = createStoneLion(ctx, 1.15);
    lion.position.set(side * 10.5, 0, 10.5);
    taihemen.add(lion);
  }
  root.add(taihemen);

  // East & West Courtyard Cloister Galleries (体仁阁 & 弘义阁 + 廊庑)
  for (const side of [-1, 1]) {
    const sidePav = createImperialHall(ctx, {
      width: 24,
      depth: 9.2,
      wallHeight: 4.8,
      roofHeight: 4.4,
      roofStyle: 'wudian',
      roofColor: 'gold',
      doubleEave: true,
      bays: 7,
      plinthHeight: 1.4,
    });
    sidePav.rotation.y = Math.PI * 0.5;
    sidePav.position.set(side * 68, 0, -134);
    root.add(sidePav);

    // Connecting cloister galleries north & south of Tiren/Hongyi pavilions
    for (const gz of [-114, -156]) {
      const gal = createImperialHall(ctx, {
        width: 18,
        depth: 5.6,
        wallHeight: 3.4,
        roofHeight: 2.3,
        roofStyle: 'xieshan',
        roofColor: 'gold',
        bays: 5,
        plinthHeight: 0.7,
        lanterns: false,
      });
      gal.rotation.y = Math.PI * 0.5;
      gal.position.set(side * 68, 0, gz);
      root.add(gal);
    }

    // Outer East & West Imperial Study Halls (文华殿 — green roof! & 武英殿 — gold roof!)
    const studyHall = createImperialHall(ctx, {
      width: 18,
      depth: 9.5,
      wallHeight: 4.0,
      roofHeight: 3.6,
      roofStyle: 'xieshan',
      roofColor: side > 0 ? 'green' : 'gold',
      bays: 5,
      plinthHeight: 1.1,
      lanterns: false,
    });
    studyHall.position.set(side * 82, 0, -104);
    root.add(studyHall);

    // Southern Palace Annex Halls (箭亭 / 南薰殿 symmetry enriching SE & SW quadrants)
    const southAnnex = createImperialHall(ctx, {
      width: 14,
      depth: 7.4,
      wallHeight: 3.4,
      roofHeight: 2.8,
      roofStyle: 'xieshan',
      roofColor: 'gold',
      bays: 5,
      plinthHeight: 0.85,
      lanterns: false,
    });
    southAnnex.position.set(side * 78, 0, -84);
    root.add(southAnnex);
  }

  // ==========================================================================
  // 5. THREE GREAT HALLS (太和殿 / 中和殿 / 保和殿) ON 3-TIERED WHITE MARBLE SUMERU PLATFORM
  // ==========================================================================

  // 5A. HALL OF SUPREME HARMONY (太和殿) at (0, 0, -134)
  const taihedian = new THREE.Group();
  taihedian.position.set(0, 0, -134);

  const thdTerrace = createSumeruTerrace(ctx, {
    width: 62,
    depth: 36,
    tiers: 3,
    tierHeight: 1.75,
    stepInset: 3.3,
    southStairs: true,
    northStairs: false,
    dragonRamp: true,
  });
  taihedian.add(thdTerrace.group);

  const thdTopY = thdTerrace.topY; // 5.25m

  // Majestic 11-Bay Hall of Supreme Harmony — Double-Eaved Golden Wudian Roof (重檐庑殿顶)
  const thdHall = createImperialHall(ctx, {
    width: 46,
    depth: 21.5,
    wallHeight: 7.4,
    roofHeight: 8.6,
    roofStyle: 'wudian',
    roofColor: 'gold',
    doubleEave: true,
    bays: 11,
    plinthHeight: 0.85,
    lanterns: true,
    windows: true,
  });
  thdHall.position.y = thdTopY;
  taihedian.add(thdHall);

  // Ceremonial Imperial Bronze Cauldrons (铜鼎), Cranes, Sundial & Grain Measure on the terrace!
  for (const sx of [-1, 1]) {
    for (const bx of [8.5, 14.5, 20.5]) {
      const cauldron = new THREE.Mesh(
        new THREE.CylinderGeometry(0.65, 0.48, 1.35, 10),
        ctx.materials.bronzePatina
      );
      cauldron.position.set(sx * bx, thdTopY + 0.68, 12.2);
      taihedian.add(cauldron);
    }
    // Sundial (east) & Grain Measure (west) on marble pedestals
    const markerPed = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65, 0.78, 1.6, 8),
      ctx.materials.carvedMarble
    );
    markerPed.position.set(sx * 11.5, thdTopY + 0.8, 14.5);
    taihedian.add(markerPed);
  }

  root.add(taihedian);

  // 5B. HALL OF CENTRAL HARMONY (中和殿) at (0, 0, -155)
  const zhonghedian = new THREE.Group();
  zhonghedian.position.set(0, 0, -155);

  // Central marble waist bridge connecting Taihedian & Baohedian into the iconic 工-shape!
  const waistDeck = new THREE.Mesh(
    new THREE.BoxGeometry(24, thdTopY, 16),
    ctx.materials.whiteMarble
  );
  waistDeck.position.y = thdTopY * 0.5;
  waistDeck.castShadow = true;
  waistDeck.receiveShadow = true;
  zhonghedian.add(waistDeck);
  addMarbleBalustradeRect(zhonghedian, ctx, 23.4, 15.6, thdTopY, {
    height: 0.95,
    southGap: 14,
    northGap: 14,
    postSpacing: 3.4,
  });

  const zhdPavilion = createImperialPavilion(ctx, {
    radius: 7.4,
    sides: 4,
    tiers: 1,
    baseHeight: 0.7,
    storyHeight: 4.8,
    roofColor: 'gold',
    lanterns: true,
  });
  zhdPavilion.position.y = thdTopY;
  zhonghedian.add(zhdPavilion);
  root.add(zhonghedian);

  // 5C. HALL OF PRESERVING HARMONY (保和殿) at (0, 0, -172)
  const baohedian = new THREE.Group();
  baohedian.position.set(0, 0, -172);

  const bhdTerrace = createSumeruTerrace(ctx, {
    width: 50,
    depth: 26,
    tiers: 3,
    tierHeight: 1.75,
    stepInset: 2.9,
    southStairs: false,
    northStairs: true,
    dragonRamp: true,
  });
  baohedian.add(bhdTerrace.group);

  const bhdHall = createImperialHall(ctx, {
    width: 36,
    depth: 16.5,
    wallHeight: 6.4,
    roofHeight: 7.0,
    roofStyle: 'xieshan',
    roofColor: 'gold',
    doubleEave: true,
    bays: 9,
    plinthHeight: 0.75,
    lanterns: true,
  });
  bhdHall.position.y = bhdTerrace.topY;
  baohedian.add(bhdHall);
  root.add(baohedian);

  // ==========================================================================
  // 6. INNER COURT (乾清门 / 乾清宫 / 交泰殿 / 坤宁宫) & EAST/WEST SIX PALACES (东西六宫)
  // ==========================================================================

  // Gate of Heavenly Purity (乾清门) at (0, 0, -187)
  const qqm = createImperialHall(ctx, {
    width: 19,
    depth: 8.5,
    wallHeight: 4.2,
    roofHeight: 3.6,
    roofStyle: 'xieshan',
    roofColor: 'gold',
    bays: 5,
    plinthHeight: 1.4,
  });
  qqm.position.set(0, 0, -187);
  root.add(qqm);

  // Palace of Heavenly Purity (乾清宫) at (0, 0, -200)
  const qqg = new THREE.Group();
  qqg.position.set(0, 0, -200);
  const qqgTerrace = createSumeruTerrace(ctx, {
    width: 38,
    depth: 22,
    tiers: 2,
    tierHeight: 1.35,
    stepInset: 2.4,
    southStairs: true,
    northStairs: true,
    dragonRamp: true,
  });
  qqg.add(qqgTerrace.group);
  const qqgHall = createImperialHall(ctx, {
    width: 30,
    depth: 14.2,
    wallHeight: 5.6,
    roofHeight: 6.0,
    roofStyle: 'wudian',
    roofColor: 'gold',
    doubleEave: true,
    bays: 9,
    plinthHeight: 0.6,
  });
  qqgHall.position.y = qqgTerrace.topY;
  qqg.add(qqgHall);
  root.add(qqg);

  // Hall of Union (交泰殿) at (0, 0, -212)
  const jiaotai = createImperialPavilion(ctx, {
    radius: 5.8,
    sides: 4,
    tiers: 1,
    baseHeight: 1.6,
    storyHeight: 4.2,
    roofColor: 'gold',
    lanterns: false,
  });
  jiaotai.position.set(0, 0, -212);
  root.add(jiaotai);

  // Palace of Earthly Tranquility (坤宁宫) at (0, 0, -222)
  const kng = new THREE.Group();
  kng.position.set(0, 0, -222);
  const kngTerrace = createSumeruTerrace(ctx, {
    width: 34,
    depth: 18,
    tiers: 1,
    tierHeight: 1.8,
    southStairs: true,
    northStairs: true,
    dragonRamp: false,
  });
  kng.add(kngTerrace.group);
  const kngHall = createImperialHall(ctx, {
    width: 28,
    depth: 12.6,
    wallHeight: 5.0,
    roofHeight: 5.2,
    roofStyle: 'wudian',
    roofColor: 'gold',
    doubleEave: true,
    bays: 9,
    plinthHeight: 0.55,
  });
  kngHall.position.y = kngTerrace.topY;
  kng.add(kngHall);
  root.add(kng);

  // East & West Six Palaces (东西六宫) — 12 rhythmic golden/green courtyard compounds!
  const sixPalaceCols = [-76, -48, 48, 76];
  const sixPalaceRows = [-192, -211, -230];
  for (let c = 0; c < sixPalaceCols.length; c++) {
    for (let r = 0; r < sixPalaceRows.length; r++) {
      // Mix occasional emerald-green princely/palace roof among imperial golden roofs
      const roofCol: 'gold' | 'green' = (c === 0 || c === 3) && r === 0 ? 'green' : 'gold';
      const yard = createSixPalaceCourtyard(ctx, 22.5, 16.2, roofCol);
      yard.position.set(sixPalaceCols[c], 0, sixPalaceRows[r]);
      root.add(yard);
    }
  }

  // ==========================================================================
  // 7. IMPERIAL GARDEN (御花园) & GATE OF DIVINE PROWESS (神武门)
  // ==========================================================================
  // Hall of Imperial Peace (钦安殿)
  const qinandian = createImperialHall(ctx, {
    width: 12,
    depth: 8.5,
    wallHeight: 3.6,
    roofHeight: 3.2,
    roofStyle: 'xieshan',
    roofColor: 'gold',
    bays: 5,
    plinthHeight: 0.9,
  });
  qinandian.position.set(0, 0, -234);
  root.add(qinandian);

  // Twin Imperial Garden Pavilions: Wanchun (East) & Qianqiu (West)
  for (const side of [-1, 1]) {
    const gardenPav = createImperialPavilion(ctx, {
      radius: 3.4,
      sides: 8,
      tiers: 2,
      baseHeight: 0.9,
      storyHeight: 2.8,
      roofColor: 'gold',
      lanterns: false,
    });
    gardenPav.position.set(side * 16.5, 0, -234);
    root.add(gardenPav);
  }

  // Ancient cypress trees in the Imperial Garden
  const gardenTrees: TreeSpec[] = [];
  for (const gx of [-25, -20, -10, 10, 20, 25]) {
    for (const gz of [-231, -238]) {
      gardenTrees.push({ x: gx, y: 0, z: gz, scale: 0.85 + Math.abs(gx) * 0.01, kind: 'cypress' });
    }
  }

  // Gate of Divine Prowess (神武门) at (0, 0, -247)
  const shenwumen = new THREE.Group();
  shenwumen.position.set(0, 0, wallNorthZ);
  shenwumen.add(
    createGateBastion(ctx, {
      width: 30,
      depth: 12,
      height: wallH,
      arches: 3,
      material: ctx.materials.crimsonWall,
      parapet: true,
    })
  );
  const swmHall = createImperialHall(ctx, {
    width: 23,
    depth: 9.2,
    wallHeight: 5.0,
    roofHeight: 5.2,
    roofStyle: 'xieshan',
    roofColor: 'gold',
    doubleEave: true,
    bays: 5,
    plinthHeight: 0.6,
  });
  swmHall.position.y = wallH;
  shenwumen.add(swmHall);
  root.add(shenwumen);

  // North Moat Stone Bridge connecting Shenwumen directly to Jingshan Park
  const northMoatBridge = createArchedMarbleBridge(ctx, {
    length: 21,
    width: 8.5,
    arches: 3,
    maxRise: 0.9,
    baseY: 0.25,
    pierDepth: 2.8,
  });
  northMoatBridge.position.set(0, 0, -262.5);
  root.add(northMoatBridge);

  // ==========================================================================
  // 8. JINGSHAN PARK & FIVE SUMMIT PAVILIONS (景山公园与万春亭, z = -315)
  // ==========================================================================
  const jingshanGroup = new THREE.Group();
  jingshanGroup.name = 'jingshan-park';

  // Central Summit: Wanchun Pavilion (万春亭 — Triple-Eaved Golden Pavilion at exact hill peak!)
  const peakY = getTerrainHeight(0, -315);
  const wanchun = createImperialPavilion(ctx, {
    radius: 6.4,
    sides: 4,
    tiers: 3,
    baseHeight: 2.4,
    storyHeight: 3.6,
    roofColor: 'gold',
    foundationDepth: 7.5,
    lanterns: true,
  });
  wanchun.position.set(0, peakY, -315);
  jingshanGroup.add(wanchun);

  // Mid-ridge Pavilions: Guanmiao (East +24) & Jifang (West -24) — Emerald-Green Octagonal
  for (const sx of [-24, 24]) {
    const py = getTerrainHeight(sx, -315);
    const midPav = createImperialPavilion(ctx, {
      radius: 4.5,
      sides: 8,
      tiers: 2,
      baseHeight: 1.8,
      storyHeight: 3.1,
      roofColor: 'green',
      foundationDepth: 7.0,
      lanterns: true,
    });
    midPav.position.set(sx, py, -315);
    jingshanGroup.add(midPav);
  }

  // Outer-ridge Pavilions: Zhoushang (East +43) & Fulan (West -43) — Cobalt-Blue Round/Octagonal
  for (const sx of [-43, 43]) {
    const py = getTerrainHeight(sx, -315);
    const outPav = createImperialPavilion(ctx, {
      radius: 3.8,
      sides: 8,
      tiers: 2,
      baseHeight: 1.6,
      storyHeight: 2.7,
      roofColor: 'blue',
      foundationDepth: 6.0,
      lanterns: false,
    });
    outPav.position.set(sx, py, -315);
    jingshanGroup.add(outPav);
  }

  // Qiwang Pavilion (绮望楼) at the southern foot of Jingshan facing Shenwumen
  const qiwangY = getTerrainHeight(0, -280);
  const qiwang = createImperialHall(ctx, {
    width: 15,
    depth: 8.2,
    wallHeight: 4.2,
    roofHeight: 3.8,
    roofStyle: 'xieshan',
    roofColor: 'gold',
    doubleEave: true,
    bays: 5,
    plinthHeight: 1.2,
    foundationDepth: 3.5,
  });
  qiwang.position.set(0, qiwangY, -280);
  jingshanGroup.add(qiwang);

  // Lush Jingshan Park ancient cypresses & autumn maples hugging the hill slopes
  for (let i = 0; i < 64; i++) {
    const ang = i * 2.39996; // golden angle spiral
    const rad = 12 + Math.sqrt(i / 64) * 48;
    const tx = Math.cos(ang) * rad * 1.18;
    const tz = -315 + Math.sin(ang) * rad * 0.68;
    // Keep clear of the 5 ridge pavilions & Qiwang Pavilion
    if (Math.abs(tz + 315) < 9.5 && Math.abs(tx) < 50) continue;
    if (Math.hypot(tx, tz + 280) < 12) continue;
    if (tz > -275) continue;
    const ty = getTerrainHeight(tx, tz);
    gardenTrees.push({
      x: tx,
      y: ty,
      z: tz,
      scale: 0.78 + (i % 5) * 0.14,
      kind: i % 4 === 0 ? 'maple' : 'cypress',
    });
  }

  addImperialTreeGrove(root, ctx, gardenTrees);
  root.add(jingshanGroup);

  return root;
}
