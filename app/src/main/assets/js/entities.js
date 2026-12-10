import * as THREE from '../vendor/three.module.min.js';
import { LOOT_TYPES, MAX_HP, PLAYER_RADIUS, WEAPONS } from './config.js';

/**
 * First-Person 3D Viewmodel (Hands + Online/Fallback Weapon Model)
 */
export class FirstPersonViewModel {
  constructor(camera, skinHex, weaponLib) {
    this.camera = camera;
    this.weaponLib = weaponLib;
    this.currentWeaponId = 'ar';
    this.root = new THREE.Group();
    this.camera.add(this.root);

    this.basePos = new THREE.Vector3(0.27, -0.25, -0.46);
    this.root.position.copy(this.basePos);

    this.sleeveMat = new THREE.MeshLambertMaterial({ color: new THREE.Color(skinHex) });
    const gloveMat = new THREE.MeshLambertMaterial({ color: 0x131922 });

    // Right Forearm & Glove
    const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.4), this.sleeveMat);
    rightArm.position.set(0.06, -0.09, 0.22);
    rightArm.rotation.set(0.14, -0.1, 0);
    const rightHand = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.09, 0.1), gloveMat);
    rightHand.position.set(0.01, -0.045, 0.02);

    // Left Support Forearm & Glove
    this.leftArmGroup = new THREE.Group();
    const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.095, 0.36), this.sleeveMat);
    leftArm.position.set(-0.15, -0.1, 0.04);
    leftArm.rotation.set(0.24, 0.56, 0);
    const leftHand = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.082, 0.1), gloveMat);
    leftHand.position.set(-0.02, -0.04, -0.16);
    this.leftArmGroup.add(leftArm, leftHand);

    // Dynamic Weapon Mount (swaps GLTF / fallback mesh)
    this.weaponMount = new THREE.Group();
    this.weaponMount.position.set(0, 0.02, -0.14);

    // Muzzle Flash
    this.muzzleFlash = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.1, 0),
      new THREE.MeshBasicMaterial({ color: 0xfff59d, transparent: true, opacity: 0 })
    );
    this.muzzleFlash.position.set(0, 0.05, -0.58);

    this.root.add(rightArm, rightHand, this.leftArmGroup, this.weaponMount, this.muzzleFlash);

    this._walkBob = 0;
    this._recoilZ = 0;
    this._recoilRotX = 0;
    this._flashTimer = 0;
    this._swayX = 0;
    this._swayY = 0;

    this.setWeapon('ar');
  }

  setSkinColor(hex) {
    this.sleeveMat.color.set(hex);
  }

  setWeapon(weaponId) {
    this.currentWeaponId = weaponId;
    while (this.weaponMount.children.length > 0) {
      this.weaponMount.remove(this.weaponMount.children[0]);
    }
    const mesh = this.weaponLib.cloneModel(weaponId);
    this.weaponMount.add(mesh);
    this.leftArmGroup.visible = weaponId !== 'pistol';
    this.muzzleFlash.position.z = weaponId === 'pistol' ? -0.38 : -0.58;
  }

  refreshIfCurrent(weaponId) {
    if (this.currentWeaponId === weaponId) {
      this.setWeapon(weaponId);
    }
  }

  triggerRecoil(weapon) {
    this._recoilZ = weapon.recoilKick;
    this._recoilRotX = weapon.recoilKick * 1.65;
    this._flashTimer = 0.05;
    this.muzzleFlash.material.color.setHex(weapon.color);
    this.muzzleFlash.material.opacity = 0.95;
    this.muzzleFlash.rotation.z = Math.random() * Math.PI;
  }

  addLookSway(dx, dy) {
    this._swayX = Math.max(-0.045, Math.min(0.045, this._swayX - dx * 0.085));
    this._swayY = Math.max(-0.045, Math.min(0.045, this._swayY + dy * 0.085));
  }

  update(dt, moveSpeed, reloading, crouched) {
    this._walkBob += dt * (moveSpeed > 0.6 ? moveSpeed * 1.2 : 1.7);
    const bobAmt = moveSpeed > 0.6 ? 0.017 : 0.004;
    const bobX = Math.cos(this._walkBob) * bobAmt;
    const bobY = Math.abs(Math.sin(this._walkBob)) * bobAmt * 1.45;

    this._recoilZ *= Math.pow(0.001, dt);
    this._recoilRotX *= Math.pow(0.001, dt);
    this._swayX *= Math.pow(0.002, dt);
    this._swayY *= Math.pow(0.002, dt);

    const crouchY = crouched ? -0.025 : 0;
    const reloadTilt = reloading ? -0.62 : 0;
    const reloadDrop = reloading ? -0.1 : 0;

    this.root.position.set(
      this.basePos.x + bobX + this._swayX,
      this.basePos.y - bobY + crouchY + reloadDrop + this._swayY,
      this.basePos.z + this._recoilZ
    );
    this.root.rotation.x = this._recoilRotX + reloadTilt;
    this.root.rotation.y = this._swayX * 1.2;

    if (this._flashTimer > 0) {
      this._flashTimer -= dt;
      if (this._flashTimer <= 0) this.muzzleFlash.material.opacity = 0;
    }
  }
}

/**
 * Lightweight Two-Part 3D Character (Head + Rounded Spherical Body)
 */
export class CharacterModel {
  constructor(scene, id, name, skinHex, weaponLib) {
    this.scene = scene;
    this.id = id;
    this.name = name;
    this.skinHex = skinHex;
    this.weaponLib = weaponLib;
    this.currentWeaponId = 'ar';

    this.root = new THREE.Group();
    this.bodyGroup = new THREE.Group();
    this.root.add(this.bodyGroup);

    this.bodyMat = new THREE.MeshLambertMaterial({ color: new THREE.Color(skinHex) });
    this.headMat = new THREE.MeshLambertMaterial({ color: new THREE.Color(skinHex) });
    this.visorMat = new THREE.MeshBasicMaterial({ color: 0x0b1220 });
    this.visorGlowMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    // Part 1: Rounded/Spherical 3D Body
    this.roundedBody = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), this.bodyMat);
    this.roundedBody.scale.set(1.0, 1.38, 0.92);
    this.roundedBody.position.set(0, 0.7, 0);

    // Part 2: Spherical Head + Front Visor
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 1.58, 0);
    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), this.headMat);
    const visorBand = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.11, 0.12), this.visorMat);
    visorBand.position.set(0, 0.02, 0.22);
    const visorEye = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.045, 0.04), this.visorGlowMat);
    visorEye.position.set(0, 0.02, 0.27);
    this.headGroup.add(headMesh, visorBand, visorEye);

    // Held Weapon Mount
    this.weaponMount = new THREE.Group();
    this.weaponMount.position.set(0.38, 0.95, 0.34);
    this.weaponMount.rotation.y = Math.PI; // Flip -Z weapon forward to +Z character forward

    this.muzzleFlash = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.15, 0),
      new THREE.MeshBasicMaterial({ color: 0xfff59d, transparent: true, opacity: 0 })
    );
    this.muzzleFlash.position.set(0.38, 0.98, 0.85);

    this.bodyGroup.add(this.roundedBody, this.headGroup, this.weaponMount, this.muzzleFlash);

    // Floating Semi-Transparent Nickname & Crisp Health Bar
    this.labelCanvas = document.createElement('canvas');
    this.labelCanvas.width = 256;
    this.labelCanvas.height = 60;
    this.labelCtx = this.labelCanvas.getContext('2d');
    this.labelTex = new THREE.CanvasTexture(this.labelCanvas);
    this.labelTex.minFilter = THREE.LinearFilter;
    this.labelSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.labelTex, transparent: true, depthTest: false })
    );
    this.labelSprite.position.set(0, 2.25, 0);
    this.labelSprite.scale.set(2.25, 0.54, 1);
    this.labelSprite.renderOrder = 10;
    this.root.add(this.labelSprite);

    this.scene.add(this.root);

    this._lastHp = -1;
    this._lastName = '';
    this._bobCycle = 0;
    this._flashTimer = 0;
    this._hitTimer = 0;
    this._crouchLerp = 0;

    this.setWeaponVisual('ar');
    this.updateLabel(MAX_HP, name);
  }

  setWeaponVisual(weaponId) {
    this.currentWeaponId = weaponId;
    while (this.weaponMount.children.length > 0) {
      this.weaponMount.remove(this.weaponMount.children[0]);
    }
    if (this.weaponLib) {
      const wMesh = this.weaponLib.cloneModel(weaponId);
      wMesh.scale.setScalar(1.1);
      this.weaponMount.add(wMesh);
    }
  }

  refreshIfCurrent(weaponId) {
    if (this.currentWeaponId === weaponId) {
      this.setWeaponVisual(weaponId);
    }
  }

  triggerMuzzleFlash(colorHex) {
    this._flashTimer = 0.06;
    this.muzzleFlash.material.color.setHex(colorHex);
    this.muzzleFlash.material.opacity = 0.95;
  }

  triggerHitReaction() {
    this._hitTimer = 0.13;
    this.bodyMat.color.setHex(0xffffff);
    this.headMat.color.setHex(0xffffff);
  }

  updateLabel(hp, name = this.name) {
    if (hp === this._lastHp && name === this._lastName) return;
    this._lastHp = hp;
    this._lastName = name;

    const ctx = this.labelCtx;
    ctx.clearRect(0, 0, 256, 60);

    ctx.fillStyle = 'rgba(7, 11, 20, 0.45)';
    this._roundRect(ctx, 22, 6, 212, 48, 10);
    ctx.fill();

    ctx.font = '700 19px "Noto Sans Arabic", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(244, 247, 251, 0.78)';
    ctx.fillText(name.slice(0, 14), 128, 27);

    const barX = 34;
    const barW = 188;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    this._roundRect(ctx, barX, 35, barW, 10, 4);
    ctx.fill();

    const frac = Math.max(0, Math.min(1, hp / MAX_HP));
    ctx.fillStyle = frac > 0.55 ? '#00E676' : frac > 0.28 ? '#FFD600' : '#FF1744';
    if (frac > 0) {
      this._roundRect(ctx, barX, 35, barW * frac, 10, 4);
      ctx.fill();
    }

    this.labelTex.needsUpdate = true;
  }

  _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  updateVisuals(dt, pos, rotY, pitch, speed, crouched, alive) {
    this.root.visible = alive;
    if (!alive) return;

    this.root.position.copy(pos);
    this.bodyGroup.rotation.y = rotY;

    const targetCrouch = crouched ? 1 : 0;
    this._crouchLerp += (targetCrouch - this._crouchLerp) * Math.min(1, dt * 14);
    this.bodyGroup.scale.y = 1 - this._crouchLerp * 0.28;

    // Gentle movement bounce for rounded body
    if (speed > 0.6) {
      this._bobCycle += dt * speed * 1.4;
      this.bodyGroup.position.y = Math.abs(Math.sin(this._bobCycle)) * 0.09;
    } else {
      this.bodyGroup.position.y *= 0.8;
    }

    if (this._hitTimer > 0) {
      this._hitTimer -= dt;
      this.bodyGroup.rotation.x = -0.18;
      if (this._hitTimer <= 0) {
        this.bodyMat.color.set(this.skinHex);
        this.headMat.color.set(this.skinHex);
        this.bodyGroup.rotation.x = 0;
      }
    } else {
      this.bodyGroup.rotation.x *= 0.8;
    }

    this.headGroup.rotation.x = -pitch * 0.5;
    this.weaponMount.rotation.x = pitch * 0.65;

    if (this._flashTimer > 0) {
      this._flashTimer -= dt;
      if (this._flashTimer <= 0) this.muzzleFlash.material.opacity = 0;
    }
  }

  getMuzzleWorldPos() {
    const v = new THREE.Vector3(0.38, 1.0, 0.85);
    v.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.bodyGroup.rotation.y);
    v.add(this.root.position);
    return v;
  }

  dispose() {
    this.scene.remove(this.root);
    this.labelTex.dispose();
  }
}

/**
 * Object-Pooled Projectiles & Impact Sparks
 */
export class PooledProjectileSystem {
  constructor(scene, arena, maxBullets = 64, maxSparks = 72) {
    this.scene = scene;
    this.arena = arena;
    this.bullets = [];
    this.sparks = [];

    const bulletGeo = new THREE.BoxGeometry(0.11, 0.11, 1.15);
    const sparkGeo = new THREE.BoxGeometry(0.1, 0.1, 0.1);

    for (let i = 0; i < maxBullets; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
      const mesh = new THREE.Mesh(bulletGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.bullets.push({
        active: false,
        mesh,
        ownerId: '',
        pos: new THREE.Vector3(),
        dir: new THREE.Vector3(),
        speed: 80,
        traveled: 0,
        maxRange: 50,
        damage: 18,
        color: 0x00e5ff,
        isRemoteVisual: false
      });
    }

    for (let i = 0; i < maxSparks; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffd600 });
      const mesh = new THREE.Mesh(sparkGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.sparks.push({ active: false, mesh, vel: new THREE.Vector3(), life: 0 });
    }

    this._nextPos = new THREE.Vector3();
    this._lookTarget = new THREE.Vector3();
  }

  spawnBullet(ownerId, origin, dir, weapon, isRemoteVisual = false) {
    const slot = this.bullets.find((b) => !b.active);
    if (!slot) return;

    slot.active = true;
    slot.ownerId = ownerId;
    slot.pos.copy(origin);
    slot.dir.copy(dir).normalize();
    slot.speed = weapon.projectileSpeed;
    slot.traveled = 0;
    slot.maxRange = weapon.range;
    slot.damage = weapon.damage;
    slot.color = weapon.color;
    slot.isRemoteVisual = isRemoteVisual;

    slot.mesh.material.color.setHex(weapon.color);
    slot.mesh.position.copy(origin);
    this._lookTarget.copy(origin).add(slot.dir);
    slot.mesh.lookAt(this._lookTarget);
    slot.mesh.visible = true;
  }

  spawnSparks(pos, colorHex, count = 4) {
    let spawned = 0;
    for (const s of this.sparks) {
      if (s.active) continue;
      s.active = true;
      s.life = 0.2 + Math.random() * 0.12;
      s.mesh.material.color.setHex(colorHex);
      s.mesh.position.copy(pos);
      s.mesh.scale.setScalar(1);
      s.mesh.visible = true;
      s.vel.set((Math.random() - 0.5) * 8, Math.random() * 4 + 1, (Math.random() - 0.5) * 8);
      spawned++;
      if (spawned >= count) break;
    }
  }

  update(dt, actors, onHitActor) {
    for (const b of this.bullets) {
      if (!b.active) continue;
      const step = b.speed * dt;
      this._nextPos.copy(b.pos).addScaledVector(b.dir, step);

      const wallHit = this.arena.raycast(b.pos, b.dir, step + 0.15);
      if (wallHit) {
        this.spawnSparks(wallHit.point, b.color, 3);
        b.active = false;
        b.mesh.visible = false;
        continue;
      }

      let hitActor = false;
      if (!b.isRemoteVisual) {
        for (const actor of actors) {
          if (!actor.alive || actor.id === b.ownerId) continue;
          const topY = actor.pos.y + (actor.crouched ? 1.4 : 1.9);
          if (this._nextPos.y < actor.pos.y || this._nextPos.y > topY) continue;

          const segX = this._nextPos.x - b.pos.x;
          const segZ = this._nextPos.z - b.pos.z;
          const lenSq = segX * segX + segZ * segZ || 0.0001;
          const t = Math.max(0, Math.min(1, ((actor.pos.x - b.pos.x) * segX + (actor.pos.z - b.pos.z) * segZ) / lenSq));
          const cx = b.pos.x + t * segX;
          const cz = b.pos.z + t * segZ;
          const dx = cx - actor.pos.x;
          const dz = cz - actor.pos.z;
          const hitR = PLAYER_RADIUS + 0.18;

          if (dx * dx + dz * dz <= hitR * hitR) {
            const isHeadshot = this._nextPos.y >= actor.pos.y + (actor.crouched ? 1.0 : 1.35);
            const dmg = isHeadshot ? Math.round(b.damage * 1.45) : b.damage;
            this.spawnSparks(this._nextPos, 0xff1744, 5);
            onHitActor(b.ownerId, actor, dmg, isHeadshot);
            hitActor = true;
            break;
          }
        }
      }

      b.pos.copy(this._nextPos);
      b.mesh.position.copy(this._nextPos);
      b.traveled += step;

      if (hitActor || b.traveled >= b.maxRange) {
        b.active = false;
        b.mesh.visible = false;
      }
    }

    for (const s of this.sparks) {
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      s.vel.y -= 16 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.scale.setScalar(Math.max(0.1, s.life * 3.5));
    }
  }

  clear() {
    for (const b of this.bullets) {
      b.active = false;
      b.mesh.visible = false;
    }
    for (const s of this.sparks) {
      s.active = false;
      s.mesh.visible = false;
    }
  }
}

export class LootManager {
  constructor(scene, spots, weaponLib) {
    this.scene = scene;
    this.spots = spots;
    this.weaponLib = weaponLib;
    this.items = [];
    this._padGeo = new THREE.BoxGeometry(0.95, 0.2, 0.95);
    this._orbGeo = new THREE.OctahedronGeometry(0.3, 0);
  }

  spawnAll(arena) {
    this.clear();
    const keys = ['medkit', 'shotgun', 'pistol', 'ar', 'ammo'];
    this.spots.forEach((spot, idx) => {
      const def = LOOT_TYPES[keys[idx % keys.length]];
      const pos = spot.clone();
      if (arena) {
        pos.y = arena.getFloorHeight(pos.x, pos.z, 2.5);
      }

      const group = new THREE.Group();
      group.position.copy(pos);

      const pad = new THREE.Mesh(this._padGeo, new THREE.MeshLambertMaterial({ color: 0x1e293d }));
      pad.position.y = 0.1;
      group.add(pad);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.45, 0.56, 16),
        new THREE.MeshBasicMaterial({ color: def.color, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.21;
      group.add(ring);

      const pickupHolder = new THREE.Group();
      pickupHolder.position.y = 0.82;
      this._populatePickupMesh(pickupHolder, def);
      group.add(pickupHolder);

      this.scene.add(group);
      this.items.push({ id: idx, pos, def, group, pickupHolder, active: true, respawnTimer: 0 });
    });
  }

  _populatePickupMesh(holder, def) {
    while (holder.children.length > 0) holder.remove(holder.children[0]);
    if (def.kind === 'weapon' && this.weaponLib) {
      const wMesh = this.weaponLib.cloneModel(def.weaponId);
      wMesh.scale.setScalar(1.35);
      holder.add(wMesh);
    } else {
      const orb = new THREE.Mesh(this._orbGeo, new THREE.MeshBasicMaterial({ color: def.color }));
      holder.add(orb);
    }
  }

  refreshWeaponPickups(weaponId) {
    for (const item of this.items) {
      if (item.def.kind === 'weapon' && item.def.weaponId === weaponId) {
        this._populatePickupMesh(item.pickupHolder, item.def);
      }
    }
  }

  update(dt, timeSec) {
    for (const item of this.items) {
      if (!item.active) {
        item.respawnTimer -= dt;
        if (item.respawnTimer <= 0) {
          item.active = true;
          item.pickupHolder.visible = true;
        }
        continue;
      }
      item.pickupHolder.rotation.y = timeSec * 2.2 + item.id;
      item.pickupHolder.position.y = 0.82 + Math.sin(timeSec * 3.0 + item.id) * 0.11;
    }
  }

  consume(itemId, respawnSec = 16) {
    const item = this.items.find((it) => it.id === itemId);
    if (!item || !item.active) return null;
    item.active = false;
    item.pickupHolder.visible = false;
    item.respawnTimer = respawnSec;
    return item.def;
  }

  clear() {
    for (const item of this.items) this.scene.remove(item.group);
    this.items = [];
  }
}
