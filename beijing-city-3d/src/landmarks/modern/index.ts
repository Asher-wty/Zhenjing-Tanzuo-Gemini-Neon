import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CityModuleHandle, Season, UpdateState } from '../../core/types';
import { buildGuomaoCBD } from './guomaoCBD';
import { buildOlympicPark } from './olympicPark';
import { buildAirportsAndHubs } from './airportsAndHubs';
import { buildIconicDistricts } from './iconicDistricts';

/**
 * Merges static non-animated meshes inside `root` grouped by (material, castShadow, receiveShadow)
 * to slash draw calls from ~900+ down to ~50 while preserving every InstancedMesh, Light,
 * ShaderMaterial (which relies on local object coordinates), and `userData.dynamic` rotating group.
 */
function mergeStaticModernMeshes(root: THREE.Group): void {
  root.updateMatrixWorld(true);

  const isDynamicSubtree = (obj: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur && cur !== root) {
      if (cur.userData && cur.userData.dynamic) return true;
      cur = cur.parent;
    }
    return false;
  };

  interface Bucket {
    material: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
    meshes: THREE.Mesh[];
  }

  const buckets = new Map<string, Bucket>();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj instanceof THREE.InstancedMesh) return;
    if (Array.isArray(obj.material)) return;
    // Preserve custom GLSL ShaderMaterials that read local object-space vertex positions (Water Cube, China Zun LED, Ice Ribbon)
    if (obj.material instanceof THREE.ShaderMaterial) return;
    if (isDynamicSubtree(obj)) return;

    const key = `${obj.material.uuid}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        material: obj.material,
        castShadow: obj.castShadow,
        receiveShadow: obj.receiveShadow,
        meshes: [],
      };
      buckets.set(key, bucket);
    }
    bucket.meshes.push(obj);
  });

  const mergedGroup = new THREE.Group();
  mergedGroup.name = 'ModernLandmarksStaticMerged';
  const geomsToDispose = new Set<THREE.BufferGeometry>();

  const matUsesUv = (m: THREE.Material): boolean => {
    const std = m as THREE.MeshStandardMaterial;
    return Boolean(std.map || std.emissiveMap || std.bumpMap || std.roughnessMap || std.normalMap || std.alphaMap);
  };

  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < 2) continue;

    const needUv = matUsesUv(bucket.material);
    const prepared: THREE.BufferGeometry[] = [];

    for (const mesh of bucket.meshes) {
      const cloned = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      cloned.applyMatrix4(mesh.matrixWorld);

      if (!cloned.attributes.normal) {
        cloned.computeVertexNormals();
      }

      const posCount = cloned.attributes.position.count;
      if (needUv && !cloned.attributes.uv) {
        cloned.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(posCount * 2), 2));
      }

      // Normalize attribute keys strictly so mergeGeometries never fails on mismatched optional attributes
      for (const attrName of Object.keys(cloned.attributes)) {
        if (attrName === 'position' || attrName === 'normal') continue;
        if (attrName === 'uv' && needUv) continue;
        cloned.deleteAttribute(attrName);
      }

      // Remove morph attributes / groups if any
      cloned.clearGroups();
      prepared.push(cloned);
    }

    const mergedGeom = mergeGeometries(prepared, false);
    for (const g of prepared) g.dispose();
    if (!mergedGeom) continue;

    mergedGeom.computeBoundingSphere();
    const mergedMesh = new THREE.Mesh(mergedGeom, bucket.material);
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    mergedGroup.add(mergedMesh);

    // Detach original fragmented meshes and defer geometry disposal until all buckets finish!
    for (const mesh of bucket.meshes) {
      if (mesh.parent) mesh.parent.remove(mesh);
      geomsToDispose.add(mesh.geometry);
    }
  }

  for (const g of geomsToDispose) {
    g.dispose();
  }

  root.add(mergedGroup);
}

export function buildModernLandmarks(): CityModuleHandle {
  const group = new THREE.Group();
  group.name = 'ModernLandmarks';

  const cbd = buildGuomaoCBD();
  const olympic = buildOlympicPark();
  const airports = buildAirportsAndHubs();
  const districts = buildIconicDistricts();

  group.add(cbd.group, olympic.group, airports.group, districts.group);

  // Merge all static non-animated meshes by material/shadow state for blazing 60 FPS performance!
  mergeStaticModernMeshes(group);

  return {
    group,
    update(state: UpdateState) {
      cbd.update(state);
      olympic.update(state);
      airports.update(state);
      districts.update(state);
    },
    setSeason(season: Season) {
      districts.setSeason(season);
    },
    setSnow(amount: number) {
      cbd.setSnow(amount);
      olympic.setSnow(amount);
      airports.setSnow(amount);
      districts.setSnow(amount);
    },
    setSubwayXray(on: boolean) {
      cbd.setSubwayXray(on);
      olympic.setSubwayXray(on);
      airports.setSubwayXray(on);
      districts.setSubwayXray(on);
    },
    dispose() {
      const disposedMats = new Set<THREE.Material>();
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
          obj.geometry.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (!disposedMats.has(m)) {
              m.dispose();
              disposedMats.add(m);
            }
          }
        }
      });
      cbd.dispose();
      olympic.dispose();
      airports.dispose();
      districts.dispose();
    },
  };
}
