import * as THREE from '../vendor/three.module.min.js';
import {
  ARENA_HALF_SIZE,
  BOT_PROFILES,
  GRAVITY,
  JUMP_VELOCITY,
  MAX_HP,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  WEAPONS
} from './config.js';
import { CharacterModel } from './entities.js';

export class BotManager {
  constructor(scene, arena, weaponLib) {
    this.scene = scene;
    this.arena = arena;
    this.weaponLib = weaponLib;
    this.bots = [];
    this._tmpDir = new THREE.Vector3();
    this._tmpOrigin = new THREE.Vector3();
    this._tmpTarget = new THREE.Vector3();
  }

  spawnBots(count = 5) {
    this.clear();
    const spawns = this.arena.spawnPoints;
    for (let i = 0; i < count; i++) {
      const profile = BOT_PROFILES[i % BOT_PROFILES.length];
      const sp = spawns[(i + 1) % spawns.length].clone();
      sp.y = this.arena.getFloorHeight(sp.x, sp.z, 2.5);
      const model = new CharacterModel(this.scene, `bot_${i}`, profile.name, profile.skin.hex, this.weaponLib);
      const startWeapon = i % 3 === 1 ? 'shotgun' : i % 3 === 2 ? 'pistol' : 'ar';
      model.setWeaponVisual(startWeapon);

      this.bots.push({
        id: `bot_${i}`,
        name: profile.name,
        skinHex: profile.skin.hex,
        isBot: true,
        alive: true,
        hp: MAX_HP,
        pos: sp,
        velY: 0,
        rotY: Math.random() * Math.PI * 2,
        pitch: 0,
        crouched: false,
        speed: 0,
        weaponId: startWeapon,
        fireTimer: 0.6 + Math.random() * 0.6,
        kills: 0,
        deaths: 0,
        damageDealt: 0,
        model,
        strafeDir: Math.random() < 0.5 ? 1 : -1,
        strafeTimer: 1.4,
        jumpTimer: 3 + Math.random() * 4,
        wanderTarget: this._randomPoint(),
        respawnTimer: 0
      });
    }
  }

  refreshWeaponModels(weaponId) {
    for (const bot of this.bots) {
      bot.model.refreshIfCurrent(weaponId);
    }
  }

  _randomPoint() {
    const r = ARENA_HALF_SIZE - 8;
    return new THREE.Vector3((Math.random() * 2 - 1) * r, 0, (Math.random() * 2 - 1) * r);
  }

  update(dt, allActors, lootManager, onFireShot) {
    for (const bot of this.bots) {
      if (!bot.alive) {
        bot.respawnTimer -= dt;
        if (bot.respawnTimer <= 0) {
          const sp = this.arena.spawnPoints[Math.floor(Math.random() * this.arena.spawnPoints.length)];
          bot.pos.copy(sp);
          bot.pos.y = this.arena.getFloorHeight(bot.pos.x, bot.pos.z, 2.5);
          bot.velY = 0;
          bot.hp = MAX_HP;
          bot.alive = true;
          bot.model.updateLabel(bot.hp);
        }
        bot.model.updateVisuals(dt, bot.pos, bot.rotY, bot.pitch, 0, false, false);
        continue;
      }

      bot.fireTimer = Math.max(0, bot.fireTimer - dt);
      bot.strafeTimer -= dt;
      if (bot.strafeTimer <= 0) {
        bot.strafeTimer = 1.1 + Math.random() * 1.4;
        bot.strafeDir *= -1;
      }

      for (const item of lootManager.items) {
        if (!item.active) continue;
        if (bot.pos.distanceTo(item.pos) < 1.8) {
          if (item.def.kind === 'heal' && bot.hp < MAX_HP) {
            lootManager.consume(item.id);
            bot.hp = Math.min(MAX_HP, bot.hp + item.def.amount);
          } else if (item.def.kind === 'weapon') {
            lootManager.consume(item.id);
            bot.weaponId = item.def.weaponId;
            bot.model.setWeaponVisual(bot.weaponId);
          }
        }
      }

      let nearest = null;
      let nearestDist = 42;

      for (const other of allActors) {
        if (!other.alive || other.id === bot.id) continue;
        const d = bot.pos.distanceTo(other.pos);
        if (d < nearestDist) {
          this._tmpOrigin.set(bot.pos.x, bot.pos.y + 1.45, bot.pos.z);
          this._tmpTarget.set(other.pos.x, other.pos.y + 1.3, other.pos.z);
          this._tmpDir.subVectors(this._tmpTarget, this._tmpOrigin);
          const len = this._tmpDir.length();
          this._tmpDir.normalize();
          if (!this.arena.raycast(this._tmpOrigin, this._tmpDir, len)) {
            nearestDist = d;
            nearest = other;
          }
        }
      }

      let moveX = 0;
      let moveZ = 0;

      if (nearest) {
        const dx = nearest.pos.x - bot.pos.x;
        const dy = (nearest.pos.y + (nearest.crouched ? 0.9 : 1.3)) - (bot.pos.y + 1.4);
        const dz = nearest.pos.z - bot.pos.z;
        const horiz = Math.hypot(dx, dz) || 0.001;

        const desiredYaw = Math.atan2(dx, dz);
        bot.rotY = this._lerpAngle(bot.rotY, desiredYaw, Math.min(1, dt * 8));
        bot.pitch = Math.atan2(dy, horiz);

        const preferred = bot.weaponId === 'shotgun' ? 8 : bot.weaponId === 'pistol' ? 12 : 15;
        const dirX = dx / horiz;
        const dirZ = dz / horiz;
        const strafeX = -dirZ * bot.strafeDir;
        const strafeZ = dirX * bot.strafeDir;

        if (horiz > preferred + 3) {
          moveX += dirX;
          moveZ += dirZ;
        } else if (horiz < preferred - 3) {
          moveX -= dirX;
          moveZ -= dirZ;
        }
        moveX += strafeX * 0.9;
        moveZ += strafeZ * 0.9;

        bot.jumpTimer -= dt;
        const floorH = this.arena.getFloorHeight(bot.pos.x, bot.pos.z, bot.pos.y);
        if (bot.jumpTimer <= 0 && bot.pos.y <= floorH + 0.05) {
          bot.jumpTimer = 3.5 + Math.random() * 4;
          bot.velY = JUMP_VELOCITY * 0.85;
        }

        if (bot.fireTimer <= 0) {
          const w = WEAPONS[bot.weaponId];
          bot.fireTimer = w.fireRate * (1.35 + Math.random() * 0.45);
          const yawErr = (Math.random() - 0.5) * (w.spread + 0.075);
          const pitchErr = (Math.random() - 0.5) * 0.06;
          const p = bot.pitch + pitchErr;
          const y = bot.rotY + yawErr;
          const cosP = Math.cos(p);
          const shotDir = new THREE.Vector3(Math.sin(y) * cosP, Math.sin(p), Math.cos(y) * cosP).normalize();
          onFireShot(bot, shotDir, w);
        }
      } else {
        let obj = bot.wanderTarget;
        if (bot.hp < 55) {
          const med = lootManager.items.find((it) => it.active && it.def.kind === 'heal');
          if (med) obj = med.pos;
        }
        const dx = obj.x - bot.pos.x;
        const dz = obj.z - bot.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 2.2) {
          bot.wanderTarget = this._randomPoint();
        } else {
          moveX = dx / dist;
          moveZ = dz / dist;
          bot.rotY = this._lerpAngle(bot.rotY, Math.atan2(moveX, moveZ), Math.min(1, dt * 5));
          bot.pitch *= 0.9;
        }
      }

      const mLen = Math.hypot(moveX, moveZ);
      if (mLen > 0.01) {
        moveX /= mLen;
        moveZ /= mLen;
      }

      const spd = PLAYER_SPEED * 0.78;
      const px = bot.pos.x;
      const pz = bot.pos.z;
      bot.pos.x += moveX * spd * dt;
      bot.pos.z += moveZ * spd * dt;
      this.arena.resolveHorizontal(bot.pos, PLAYER_RADIUS);

      bot.velY -= GRAVITY * dt;
      bot.pos.y += bot.velY * dt;
      const floorY = this.arena.getFloorHeight(bot.pos.x, bot.pos.z, bot.pos.y);
      if (bot.pos.y <= floorY) {
        bot.pos.y = floorY;
        bot.velY = 0;
      }

      const moved = Math.hypot(bot.pos.x - px, bot.pos.z - pz);
      if (moved < spd * dt * 0.2 && !nearest) {
        bot.wanderTarget = this._randomPoint();
      }
      bot.speed = moved / Math.max(dt, 0.001);

      bot.model.updateLabel(Math.ceil(bot.hp));
      bot.model.updateVisuals(dt, bot.pos, bot.rotY, bot.pitch, bot.speed, bot.crouched, true);
    }
  }

  _lerpAngle(a, b, t) {
    let diff = b - a;
    while (diff < -Math.PI) diff += Math.PI * 2;
    while (diff > Math.PI) diff -= Math.PI * 2;
    return a + diff * t;
  }

  clear() {
    for (const b of this.bots) b.model.dispose();
    this.bots = [];
  }
}
