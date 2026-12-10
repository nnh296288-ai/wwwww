import * as THREE from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { ARENA_HALF_SIZE, ONLINE_ASSETS } from './config.js';

export class ArenaMap {
  constructor(scene) {
    this.scene = scene;
    this.fallbackGroup = new THREE.Group();
    this.onlineGroup = null;
    this.onlineMeshes = [];
    this.usingOnlineMap = false;

    this.obstacles = [];
    this.ramps = [];
    this.platforms = [];
    this.spawnPoints = [];
    this.lootSpots = [];

    this._raycaster = new THREE.Raycaster();
    this._rayOrigin = new THREE.Vector3();
    this._rayDir = new THREE.Vector3();
    this._downVec = new THREE.Vector3(0, -1, 0);
    this._probeDirs = [
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(-1, 0, 0),
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(0, 0, -1)
    ];

    this.scene.add(this.fallbackGroup);
    this._buildFallback();
  }

  loadOnlineMap(onReady) {
    const loader = new GLTFLoader();
    let settled = false;
    const timer = setTimeout(() => {
      settled = true;
    }, 4500);

    loader.load(
      ONLINE_ASSETS.mapUrl,
      (gltf) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this._installOnlineMap(gltf.scene);
        if (onReady) onReady();
      },
      undefined,
      () => {
        settled = true;
        clearTimeout(timer);
      }
    );
  }

  _installOnlineMap(root) {
    const meshes = [];
    root.traverse((node) => {
      if (node.isMesh) {
        const old = node.material;
        if (old && !old.isMeshBasicMaterial && !old.isMeshLambertMaterial) {
          node.material = new THREE.MeshLambertMaterial({
            color: old.color ? old.color.clone() : new THREE.Color(0x6b7c93),
            map: old.map || null
          });
        }
        node.updateMatrixWorld(true);
        meshes.push(node);
      }
    });

    if (meshes.length === 0) return;

    const box = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const horizMax = Math.max(size.x, size.z) || 1;
    const scale = (ARENA_HALF_SIZE * 1.85) / horizMax;

    root.scale.setScalar(scale);
    root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
    root.updateMatrixWorld(true);

    // Safety floor under online map so no player can fall out of bounds
    const safetyFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(ARENA_HALF_SIZE * 2 + 12, ARENA_HALF_SIZE * 2 + 12),
      new THREE.MeshLambertMaterial({ color: 0x151d2b })
    );
    safetyFloor.rotation.x = -Math.PI / 2;
    safetyFloor.position.y = -0.05;

    this.onlineGroup = new THREE.Group();
    this.onlineGroup.add(safetyFloor, root);
    this.scene.add(this.onlineGroup);
    this.onlineMeshes = meshes;
    this.usingOnlineMap = true;
    this.fallbackGroup.visible = false;

    // Safe open spawn points inside the scaled arena
    this.spawnPoints = [
      new THREE.Vector3(0, 2, -16),
      new THREE.Vector3(0, 2, 16),
      new THREE.Vector3(-14, 2, 0),
      new THREE.Vector3(14, 2, 0),
      new THREE.Vector3(-12, 2, -12),
      new THREE.Vector3(12, 2, 12),
      new THREE.Vector3(-12, 2, 12),
      new THREE.Vector3(12, 2, -12)
    ];
    this.lootSpots = [
      new THREE.Vector3(0, 2, 0),
      new THREE.Vector3(-10, 2, -8),
      new THREE.Vector3(10, 2, 8),
      new THREE.Vector3(-10, 2, 8),
      new THREE.Vector3(10, 2, -8),
      new THREE.Vector3(0, 2, -12),
      new THREE.Vector3(0, 2, 12)
    ];
  }

  _texFloor() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#141B29';
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#182133';
    g.fillRect(2, 2, 124, 124);
    g.fillRect(130, 130, 124, 124);
    g.strokeStyle = 'rgba(0, 229, 255, 0.14)';
    g.lineWidth = 2;
    g.strokeRect(1, 1, 254, 254);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(16, 16);
    return tex;
  }

  _texWallPanel(baseHex, accentHex) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = baseHex;
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = 'rgba(0, 0, 0, 0.24)';
    g.fillRect(14, 18, 228, 92);
    g.fillRect(14, 132, 228, 106);
    g.fillStyle = accentHex;
    g.fillRect(0, 115, 256, 8);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    return tex;
  }

  _addBox(x, y, z, w, h, d, material, collidable = true) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y + h / 2, z);
    this.fallbackGroup.add(mesh);
    if (collidable) {
      this.obstacles.push({
        minX: x - w / 2,
        maxX: x + w / 2,
        minZ: z - d / 2,
        maxZ: z + d / 2,
        minY: y,
        maxY: y + h,
        blocksBullets: true
      });
    }
    return mesh;
  }

  _addCoverBarrier(x, y, z, len, orient, bodyMat, trimMat) {
    const isZ = orient === 'z';
    this._addBox(x, y, z, isZ ? 1.4 : len, 0.45, isZ ? len : 1.4, bodyMat, true);
    this._addBox(x, y + 0.45, z, isZ ? 0.95 : len * 0.96, 0.95, isZ ? len * 0.96 : 0.95, bodyMat, true);
    this._addBox(x, y + 1.4, z, isZ ? 0.24 : len * 0.84, 0.08, isZ ? len * 0.84 : 0.24, trimMat, false);
  }

  _addGantryArch(x, z, span, height, orient, pillarMat, trimMat) {
    const half = span / 2;
    if (orient === 'x') {
      this._addBox(x - half, 0, z, 1.1, height, 1.1, pillarMat, true);
      this._addBox(x + half, 0, z, 1.1, height, 1.1, pillarMat, true);
      this._addBox(x, height, z, span + 1.4, 0.75, 1.2, pillarMat, false);
      this._addBox(x, height - 0.12, z, span - 1.2, 0.14, 1.28, trimMat, false);
    } else {
      this._addBox(x, 0, z - half, 1.1, height, 1.1, pillarMat, true);
      this._addBox(x, 0, z + half, 1.1, height, 1.1, pillarMat, true);
      this._addBox(x, height, z, 1.2, 0.75, span + 1.4, pillarMat, false);
      this._addBox(x, height - 0.12, z, 1.28, 0.14, span - 1.2, trimMat, false);
    }
  }

  _addRamp(x, z, w, d, topH, axis, dir, material, trimMat) {
    const len = axis === 'z' ? d : w;
    const slope = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.24, Math.hypot(len, topH)),
      material
    );
    const angle = Math.atan2(topH, len);
    slope.position.set(x, topH / 2 - 0.06, z);
    if (axis === 'z') slope.rotation.x = dir === 1 ? -angle : angle;
    else slope.rotation.z = dir === 1 ? angle : -angle;
    this.fallbackGroup.add(slope);

    const fill = new THREE.Mesh(
      new THREE.BoxGeometry(axis === 'z' ? w * 0.92 : w * 0.52, topH * 0.55, axis === 'z' ? d * 0.52 : d * 0.92),
      material
    );
    fill.position.set(
      x + (axis === 'x' ? dir * w * 0.22 : 0),
      topH * 0.275,
      z + (axis === 'z' ? dir * d * 0.22 : 0)
    );
    this.fallbackGroup.add(fill);

    const curbOffset = (axis === 'z' ? w : d) * 0.48;
    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(
        new THREE.BoxGeometry(axis === 'z' ? 0.14 : Math.hypot(len, topH), 0.16, axis === 'z' ? Math.hypot(len, topH) : 0.14),
        trimMat
      );
      curb.position.set(
        x + (axis === 'z' ? side * curbOffset : 0),
        topH / 2 + 0.08,
        z + (axis === 'x' ? side * curbOffset : 0)
      );
      if (axis === 'z') curb.rotation.x = dir === 1 ? -angle : angle;
      else curb.rotation.z = dir === 1 ? angle : -angle;
      this.fallbackGroup.add(curb);
    }

    this.ramps.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      axis,
      dir,
      baseH: 0,
      topH
    });
  }

  _buildFallback() {
    const S = ARENA_HALF_SIZE;
    const floorMat = new THREE.MeshLambertMaterial({ map: this._texFloor() });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(S * 2 + 6, S * 2 + 6), floorMat);
    floor.rotation.x = -Math.PI / 2;
    this.fallbackGroup.add(floor);

    const wallCyanMat = new THREE.MeshLambertMaterial({ map: this._texWallPanel('#222F44', '#00E5FF') });
    const wallOrangeMat = new THREE.MeshLambertMaterial({ map: this._texWallPanel('#282E3F', '#FF6D00') });
    const deckMat = new THREE.MeshLambertMaterial({ color: 0x2a3952 });
    const pillarMat = new THREE.MeshLambertMaterial({ color: 0x1a2333 });
    const barrierMat = new THREE.MeshLambertMaterial({ color: 0x3b4a64 });
    const rampMat = new THREE.MeshLambertMaterial({ color: 0x30415c });
    const neonCyan = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
    const neonOrange = new THREE.MeshBasicMaterial({ color: 0xff6d00 });

    const wh = 6.0;
    this._addBox(0, 0, -S - 1, S * 2 + 4, wh, 2, wallCyanMat);
    this._addBox(0, 0, S + 1, S * 2 + 4, wh, 2, wallOrangeMat);
    this._addBox(-S - 1, 0, 0, 2, wh, S * 2, wallCyanMat);
    this._addBox(S + 1, 0, 0, 2, wh, S * 2, wallOrangeMat);

    const deckH = 2.2;
    this._addBox(0, 0, 0, 11, deckH, 11, deckMat);
    this.platforms.push({ minX: -5.5, maxX: 5.5, minZ: -5.5, maxZ: 5.5, height: deckH });
    this._addRamp(0, -9.5, 4.4, 8.0, deckH, 'z', 1, rampMat, neonCyan);
    this._addRamp(0, 9.5, 4.4, 8.0, deckH, 'z', -1, rampMat, neonOrange);

    this._addCoverBarrier(-4.9, deckH, 0, 6.8, 'z', barrierMat, neonCyan);
    this._addCoverBarrier(4.9, deckH, 0, 6.8, 'z', barrierMat, neonOrange);

    // West Cargo Corridor & East Elevated Catwalk
    this._addBox(-24, 0, -8, 4.2, 2.8, 9.2, wallCyanMat);
    this._addBox(-24, 0, 8, 4.2, 2.8, 9.2, wallOrangeMat);
    this._addGantryArch(-24, 0, 9.5, 5.2, 'x', pillarMat, neonCyan);
    this._addCoverBarrier(-15.5, 0, 0, 6.2, 'z', barrierMat, neonCyan);

    this._addBox(23, 0, 0, 6.4, 2.2, 20, wallOrangeMat);
    this.platforms.push({ minX: 19.8, maxX: 26.2, minZ: -10, maxZ: 10, height: 2.2 });
    this._addRamp(23, -14, 4.2, 8.0, 2.2, 'z', 1, rampMat, neonCyan);
    this._addRamp(23, 14, 4.2, 8.0, 2.2, 'z', -1, rampMat, neonOrange);
    this._addCoverBarrier(14.5, 0, 0, 6.2, 'z', barrierMat, neonOrange);

    this._addGantryArch(0, -24, 11, 5.0, 'x', pillarMat, neonCyan);
    this._addGantryArch(0, 24, 11, 5.0, 'x', pillarMat, neonOrange);
    this._addCoverBarrier(-7, 0, -21, 5.2, 'x', barrierMat, neonCyan);
    this._addCoverBarrier(7, 0, -21, 5.2, 'x', barrierMat, neonCyan);
    this._addCoverBarrier(-7, 0, 21, 5.2, 'x', barrierMat, neonOrange);
    this._addCoverBarrier(7, 0, 21, 5.2, 'x', barrierMat, neonOrange);

    this.spawnPoints = [
      new THREE.Vector3(0, 0, -32),
      new THREE.Vector3(0, 0, 32),
      new THREE.Vector3(-31, 0, -20),
      new THREE.Vector3(31, 0, 20),
      new THREE.Vector3(-31, 0, 20),
      new THREE.Vector3(31, 0, -20),
      new THREE.Vector3(-12, 0, -30),
      new THREE.Vector3(12, 0, 30)
    ];

    this.lootSpots = [
      new THREE.Vector3(0, deckH, 3.5),
      new THREE.Vector3(23, 2.2, 0),
      new THREE.Vector3(-24, 0, 0),
      new THREE.Vector3(0, 0, -24),
      new THREE.Vector3(0, 0, 24),
      new THREE.Vector3(-14, 0, -11),
      new THREE.Vector3(14, 0, 11),
      new THREE.Vector3(-14, 0, 11),
      new THREE.Vector3(14, 0, -11)
    ];
  }

  getFloorHeight(x, z, currentY = 0) {
    if (this.usingOnlineMap && this.onlineMeshes.length > 0) {
      this._rayOrigin.set(x, currentY + 1.1, z);
      this._raycaster.set(this._rayOrigin, this._downVec);
      this._raycaster.far = 16;
      const hits = this._raycaster.intersectObjects(this.onlineMeshes, false);
      if (hits.length > 0) {
        return Math.max(0, hits[0].point.y);
      }
      return 0;
    }

    let h = 0;
    for (const p of this.platforms) {
      if (x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ && currentY >= p.height - 0.95) {
        h = Math.max(h, p.height);
      }
    }
    for (const r of this.ramps) {
      if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
        let t = r.axis === 'z' ? (z - r.minZ) / (r.maxZ - r.minZ) : (x - r.minX) / (r.maxX - r.minX);
        if (r.dir === -1) t = 1 - t;
        t = Math.max(0, Math.min(1, t));
        h = Math.max(h, r.baseH + t * (r.topH - r.baseH));
      }
    }
    return h;
  }

  resolveHorizontal(pos, radius) {
    const limit = ARENA_HALF_SIZE - radius;
    pos.x = Math.max(-limit, Math.min(limit, pos.x));
    pos.z = Math.max(-limit, Math.min(limit, pos.z));

    if (this.usingOnlineMap && this.onlineMeshes.length > 0) {
      this._rayOrigin.set(pos.x, pos.y + 0.9, pos.z);
      this._raycaster.far = radius;
      for (const dir of this._probeDirs) {
        this._raycaster.set(this._rayOrigin, dir);
        const hits = this._raycaster.intersectObjects(this.onlineMeshes, false);
        if (hits.length > 0 && hits[0].distance < radius) {
          const push = radius - hits[0].distance;
          pos.x -= dir.x * push;
          pos.z -= dir.z * push;
          this._rayOrigin.set(pos.x, pos.y + 0.9, pos.z);
        }
      }
      return;
    }

    for (let pass = 0; pass < 2; pass++) {
      for (const b of this.obstacles) {
        if (pos.y >= b.maxY - 0.35 || pos.y + 1.7 <= b.minY) continue;
        const cx = Math.max(b.minX, Math.min(pos.x, b.maxX));
        const cz = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
        const dx = pos.x - cx;
        const dz = pos.z - cz;
        const distSq = dx * dx + dz * dz;
        if (distSq < radius * radius) {
          const dist = Math.sqrt(distSq);
          if (dist > 0.0001) {
            const push = radius - dist;
            pos.x += (dx / dist) * push;
            pos.z += (dz / dist) * push;
          }
        }
      }
    }
  }

  raycast(origin, dir, maxDist) {
    if (this.usingOnlineMap && this.onlineMeshes.length > 0) {
      this._raycaster.set(origin, dir);
      this._raycaster.far = maxDist;
      const hits = this._raycaster.intersectObjects(this.onlineMeshes, false);
      if (hits.length > 0) {
        return { dist: hits[0].distance, point: hits[0].point };
      }
      return null;
    }

    let closestT = maxDist;
    let hitPoint = null;
    const invX = dir.x !== 0 ? 1 / dir.x : 1e9;
    const invY = dir.y !== 0 ? 1 / dir.y : 1e9;
    const invZ = dir.z !== 0 ? 1 / dir.z : 1e9;

    for (const b of this.obstacles) {
      if (!b.blocksBullets) continue;
      const t1 = (b.minX - origin.x) * invX;
      const t2 = (b.maxX - origin.x) * invX;
      const t3 = (b.minY - origin.y) * invY;
      const t4 = (b.maxY - origin.y) * invY;
      const t5 = (b.minZ - origin.z) * invZ;
      const t6 = (b.maxZ - origin.z) * invZ;
      const tmin = Math.max(Math.min(t1, t2), Math.min(t3, t4), Math.min(t5, t6));
      const tmax = Math.min(Math.max(t1, t2), Math.max(t3, t4), Math.max(t5, t6));
      if (tmax >= 0 && tmin <= tmax && tmin >= 0 && tmin < closestT) {
        closestT = tmin;
        hitPoint = new THREE.Vector3(
          origin.x + dir.x * tmin,
          origin.y + dir.y * tmin,
          origin.z + dir.z * tmin
        );
      }
    }

    return hitPoint ? { dist: closestT, point: hitPoint } : null;
  }
}
