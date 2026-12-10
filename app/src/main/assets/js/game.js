import * as THREE from '../vendor/three.module.min.js';
import {
  CROUCH_SPEED,
  EYE_CROUCH,
  EYE_STAND,
  GRAVITY,
  JUMP_VELOCITY,
  MAX_HP,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  SKIN_PALETTE,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  WEAPON_ORDER,
  WEAPONS
} from './config.js';
import { WeaponModelLibrary } from './assets.js';
import { SoundEngine } from './audio.js';
import { ArenaMap } from './arena.js';
import {
  CharacterModel,
  FirstPersonViewModel,
  LootManager,
  PooledProjectileSystem
} from './entities.js';
import { FpsControls } from './controls.js';
import { BotManager } from './ai.js';
import { NetworkManager } from './network.js';
import { HudManager } from './hud.js';

class StrikeZoneFpsGame {
  constructor() {
    this.stageEl = document.getElementById('game-stage');
    this.canvas = document.getElementById('game-canvas');
    this.sound = new SoundEngine();
    this.controls = new FpsControls();
    this.hud = new HudManager();
    this.network = new NetworkManager();

    this.quality = localStorage.getItem('sz_quality') || 'low';
    this._initThree();

    this.weaponLib = new WeaponModelLibrary();
    this.arena = new ArenaMap(this.scene);
    this.projectiles = new PooledProjectileSystem(this.scene, this.arena);
    this.loot = new LootManager(this.scene, this.arena.lootSpots, this.weaponLib);
    this.bots = new BotManager(this.scene, this.arena, this.weaponLib);
    this.viewModel = new FirstPersonViewModel(this.camera, SKIN_PALETTE[0].hex, this.weaponLib);
    this.viewModel.root.visible = false;

    // Load online 3D weapons & arena map asynchronously with built-in fallbacks
    this.weaponLib.onWeaponLoaded = (weaponId) => {
      this.viewModel.refreshIfCurrent(weaponId);
      this.loot.refreshWeaponPickups(weaponId);
      this.bots.refreshWeaponModels(weaponId);
      for (const rp of this.remotePlayers.values()) {
        rp.model.refreshIfCurrent(weaponId);
      }
    };
    this.weaponLib.loadOnlineModels();
    this.arena.loadOnlineMap(() => {
      this.loot.spots = this.arena.lootSpots;
      if (this.state === 'PLAYING') {
        this.loot.spawnAll(this.arena);
        if (this.localPlayer) {
          this.localPlayer.pos.y = this.arena.getFloorHeight(
            this.localPlayer.pos.x,
            this.localPlayer.pos.z,
            2.5
          );
        }
      }
    });

    this.state = 'LOBBY';
    this.matchType = 'solo';
    this.matchTimer = 180;

    this.selectedSkin = SKIN_PALETTE[0];
    this.nickname = localStorage.getItem('sz_nick') || 'مقاتل';
    this.remotePlayers = new Map();
    this.localPlayer = null;

    this._lastTime = performance.now();
    this._netSyncAccum = 0;
    this._recoilPitch = 0;
    this._eyeHeight = EYE_STAND;
    this._deferredPrompt = null;

    this._forwardVec = new THREE.Vector3();
    this._rightVec = new THREE.Vector3();
    this._shotOrigin = new THREE.Vector3();
    this._shotDir = new THREE.Vector3();

    this._fitStage();
    this._initLobbyUI();
    this._bindControls();
    this._bindNetwork();
    this._setupPWA();

    window.addEventListener('resize', () => this._fitStage());
    window.addEventListener('orientationchange', () => setTimeout(() => this._fitStage(), 80));
    window.strikeZoneHandleBack = () => this._handleBackButton();

    this._loop(performance.now());
  }

  _initThree() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      powerPreference: 'high-performance'
    });
    this.renderer.shadowMap.enabled = false;
    this.renderer.setSize(STAGE_WIDTH, STAGE_HEIGHT, false);
    this._applyQualitySettings();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0a101d);
    this.scene.fog = new THREE.Fog(0x0a101d, 26, 85);

    this.camera = new THREE.PerspectiveCamera(72, STAGE_WIDTH / STAGE_HEIGHT, 0.1, 120);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    const hemi = new THREE.HemisphereLight(0xa8d5ff, 0x1b2438, 1.1);
    this.scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xfff4e0, 0.85);
    dir.position.set(24, 42, 18);
    this.scene.add(dir);
  }

  _applyQualitySettings() {
    const rawDpr = window.devicePixelRatio || 1;
    const cap = this.quality === 'low' ? 1.0 : 1.25;
    this.renderer.setPixelRatio(Math.min(rawDpr, cap));
    const label = this.quality === 'low' ? 'منخفض' : 'متوسط';
    const lobbyBtn = document.getElementById('btn-quality-lobby');
    const hudBtn = document.getElementById('btn-quality-hud');
    if (lobbyBtn) lobbyBtn.textContent = label;
    if (hudBtn) hudBtn.textContent = label;
  }

  _toggleQuality() {
    this.quality = this.quality === 'low' ? 'medium' : 'low';
    localStorage.setItem('sz_quality', this.quality);
    this._applyQualitySettings();
  }

  _fitStage() {
    const scale = Math.min(window.innerWidth / STAGE_WIDTH, window.innerHeight / STAGE_HEIGHT);
    this.stageEl.style.transform = `translate(-50%, -50%) scale(${scale})`;
    this.controls.setStageScale(scale);
  }

  _initLobbyUI() {
    const nickInput = document.getElementById('nick-input');
    nickInput.value = this.nickname;
    nickInput.addEventListener('input', () => {
      this.nickname = nickInput.value.trim() || 'مقاتل';
      localStorage.setItem('sz_nick', this.nickname);
    });

    const swatchRow = document.getElementById('skin-swatches');
    SKIN_PALETTE.forEach((skin, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `skin-swatch ${i === 0 ? 'selected' : ''}`;
      btn.style.background = skin.hex;
      btn.setAttribute('aria-label', skin.name);
      btn.addEventListener('click', () => {
        this.sound.unlock();
        this.selectedSkin = skin;
        this.viewModel.setSkinColor(skin.hex);
        swatchRow.querySelectorAll('.skin-swatch').forEach((el) => el.classList.remove('selected'));
        btn.classList.add('selected');
      });
      swatchRow.appendChild(btn);
    });

    document.getElementById('btn-quality-lobby').addEventListener('click', () => {
      this.sound.unlock();
      this._toggleQuality();
    });
    document.getElementById('btn-quality-hud').addEventListener('click', () => this._toggleQuality());

    document.getElementById('btn-solo').addEventListener('click', () => {
      this.sound.unlock();
      this._tryFullscreenLandscape();
      this.matchType = 'solo';
      this.startMatch([]);
    });

    document.getElementById('btn-create-room').addEventListener('click', () => {
      this.sound.unlock();
      this._showRoomPanel(true);
      this.network.createRoom(this.nickname, this.selectedSkin.hex);
    });

    document.getElementById('btn-join-room').addEventListener('click', () => {
      this.sound.unlock();
      const code = document.getElementById('room-code-input').value;
      this._showRoomPanel(false);
      this.network.joinRoom(code, this.nickname, this.selectedSkin.hex);
    });

    document.getElementById('btn-start-multi').addEventListener('click', () => {
      this.sound.unlock();
      this._tryFullscreenLandscape();
      this.network.startMatch();
    });

    document.getElementById('btn-leave-room').addEventListener('click', () => {
      this.network.disconnect();
      document.getElementById('room-panel').classList.add('hidden');
      document.getElementById('lobby-actions').classList.remove('hidden');
    });

    document.getElementById('btn-mute').addEventListener('click', () => {
      const next = !this.sound.muted;
      this.sound.setMuted(next);
      document.getElementById('btn-mute').textContent = next ? 'صامت' : 'الصوت';
    });

    document.getElementById('btn-scoreboard').addEventListener('click', () => this._toggleScoreboard());
    document.getElementById('btn-close-scoreboard').addEventListener('click', () => {
      document.getElementById('scoreboard-modal').classList.add('hidden');
    });
    document.getElementById('btn-exit-match').addEventListener('click', () => this.returnToLobby());
    document.getElementById('btn-play-again').addEventListener('click', () => {
      if (this.matchType === 'solo') this.startMatch([]);
      else if (this.network.isHost) this.network.startMatch();
      else this.returnToLobby();
    });
    document.getElementById('btn-back-lobby').addEventListener('click', () => this.returnToLobby());

    this._applyQualitySettings();
  }

  _showRoomPanel(isHost) {
    document.getElementById('lobby-actions').classList.add('hidden');
    document.getElementById('room-panel').classList.remove('hidden');
    document.getElementById('btn-start-multi').classList.toggle('hidden', !isHost);
  }

  _bindNetwork() {
    const statusEl = document.getElementById('room-status');
    const codeEl = document.getElementById('room-code-display');
    const rosterEl = document.getElementById('room-roster');

    this.network.onStatus = (msg, isErr) => {
      statusEl.textContent = msg;
      statusEl.classList.toggle('error', !!isErr);
      codeEl.textContent = this.network.roomCode ? `الرمز: ${this.network.roomCode}` : '';
    };

    this.network.onRosterUpdate = (roster) => {
      rosterEl.innerHTML = roster.map((p) =>
        `<div class="roster-pill"><span class="swatch-dot" style="background:${p.skinHex}"></span>${p.name}${p.isHost ? ' (المضيف)' : ''}</div>`
      ).join('');
    };

    this.network.onMatchStart = (roster) => {
      this.matchType = 'multi';
      this.startMatch(roster);
    };

    this.network.onRemoteState = (msg) => {
      const rp = this.remotePlayers.get(msg.id);
      if (!rp) return;
      rp.targetPos.set(msg.x, msg.y, msg.z);
      rp.targetRotY = msg.rotY;
      rp.pitch = msg.pitch || 0;
      rp.crouched = !!msg.crouched;
      rp.hp = msg.hp;
      rp.alive = msg.alive;
      rp.kills = msg.kills || 0;
      rp.deaths = msg.deaths || 0;
      rp.damageDealt = msg.damageDealt || 0;
      if (rp.weaponId !== msg.weaponId) {
        rp.weaponId = msg.weaponId;
        rp.model.setWeaponVisual(msg.weaponId);
      }
    };

    this.network.onRemoteShot = (msg) => {
      const rp = this.remotePlayers.get(msg.id);
      const w = WEAPONS[msg.weaponId] || WEAPONS.ar;
      const origin = new THREE.Vector3(msg.ox, msg.oy, msg.oz);
      const dir = new THREE.Vector3(msg.dx, msg.dy, msg.dz).normalize();
      if (rp) rp.model.triggerMuzzleFlash(w.color);
      this.projectiles.spawnBullet(msg.id, origin, dir, w, true);
      if (this.localPlayer) this.sound.playShot(w.id, origin.distanceTo(this.localPlayer.pos));
    };

    this.network.onRemoteDamage = (msg) => {
      if (this.localPlayer && msg.targetId === this.localPlayer.id && this.localPlayer.alive) {
        this._applyDamage(this.localPlayer, msg.amount, msg.attackerId, msg.weaponId, msg.isHeadshot);
      }
    };

    this.network.onRemoteKill = (msg) => {
      const actors = this._allActors();
      const killer = actors.find((a) => a.id === msg.killerId);
      const victim = actors.find((a) => a.id === msg.victimId);
      if (killer && killer.id !== msg.victimId) {
        killer.kills = (killer.kills || 0) + 1;
      }
      if (killer && killer.isLocal) {
        this.sound.playHitMarker(true, false);
        this.hud.showHitMarker(true);
        this.hud.showBanner(`إقصاء ${victim ? victim.name : ''}`, true);
      }
      this.hud.addKillFeed(
        killer ? killer.name : 'لاعب',
        victim ? victim.name : 'لاعب',
        WEAPONS[msg.weaponId]?.shortName || 'رشاش'
      );
    };

    this.network.onRemoteLoot = (msg) => this.loot.consume(msg.itemId);
    this.network.onDisconnected = () => {
      if (this.state === 'PLAYING') this.returnToLobby();
    };
  }

  _bindControls() {
    this.controls.onJump = () => {
      if (this.state !== 'PLAYING' || !this.localPlayer || !this.localPlayer.alive) return;
      const p = this.localPlayer;
      const floorY = this.arena.getFloorHeight(p.pos.x, p.pos.z, p.pos.y);
      if (p.pos.y <= floorY + 0.08) {
        p.velY = JUMP_VELOCITY;
        this.sound.playJump();
      }
    };

    this.controls.onToggleCrouch = (crouched) => {
      if (this.localPlayer) this.localPlayer.crouched = crouched;
    };

    this.controls.onReload = () => {
      if (this.state !== 'PLAYING' || !this.localPlayer || !this.localPlayer.alive) return;
      this._startReload(this.localPlayer);
    };

    this.controls.onSwitchWeapon = (keyCode) => {
      if (this.state !== 'PLAYING' || !this.localPlayer || !this.localPlayer.alive) return;
      const p = this.localPlayer;
      let nextId = p.weaponId;
      if (keyCode === 'Digit1') nextId = 'ar';
      else if (keyCode === 'Digit2') nextId = 'shotgun';
      else if (keyCode === 'Digit3') nextId = 'pistol';
      else {
        const idx = WEAPON_ORDER.indexOf(p.weaponId);
        nextId = WEAPON_ORDER[(idx + 1) % WEAPON_ORDER.length];
      }
      if (nextId !== p.weaponId) {
        p.weaponId = nextId;
        p.reloading = false;
        this.viewModel.setWeapon(nextId);
        this.sound.playReload(false);
      }
    };
  }

  startMatch(roster) {
    this.matchTimer = 180;
    this.projectiles.clear();
    this.loot.spots = this.arena.lootSpots;
    this.loot.spawnAll(this.arena);

    for (const rp of this.remotePlayers.values()) rp.model.dispose();
    this.remotePlayers.clear();
    this.bots.clear();

    const spawns = this.arena.spawnPoints;
    const localId = this.matchType === 'multi' ? this.network.localId : 'local_player';

    let myIdx = 0;
    if (this.matchType === 'multi' && roster.length > 0) {
      myIdx = Math.max(0, roster.findIndex((r) => r.id === localId));
      roster.forEach((peerInfo, idx) => {
        if (peerInfo.id === localId) return;
        const sp = spawns[idx % spawns.length].clone();
        sp.y = this.arena.getFloorHeight(sp.x, sp.z, 2.5);
        const model = new CharacterModel(this.scene, peerInfo.id, peerInfo.name, peerInfo.skinHex, this.weaponLib);
        this.remotePlayers.set(peerInfo.id, {
          id: peerInfo.id,
          name: peerInfo.name,
          skinHex: peerInfo.skinHex,
          isLocal: false,
          alive: true,
          hp: MAX_HP,
          pos: sp.clone(),
          targetPos: sp.clone(),
          rotY: 0,
          targetRotY: 0,
          pitch: 0,
          crouched: false,
          weaponId: 'ar',
          kills: 0,
          deaths: 0,
          damageDealt: 0,
          model
        });
      });
    } else {
      this.bots.spawnBots(5);
    }

    const mySpawn = spawns[myIdx % spawns.length].clone();
    mySpawn.y = this.arena.getFloorHeight(mySpawn.x, mySpawn.z, 2.5);
    this.controls.crouched = false;
    document.getElementById('btn-crouch').classList.remove('active');
    this.viewModel.setSkinColor(this.selectedSkin.hex);
    this.viewModel.setWeapon('ar');
    this.viewModel.root.visible = true;

    this.localPlayer = {
      id: localId,
      name: this.nickname,
      skinHex: this.selectedSkin.hex,
      isLocal: true,
      alive: true,
      hp: MAX_HP,
      pos: mySpawn,
      velY: 0,
      yaw: Math.atan2(mySpawn.x, mySpawn.z),
      pitch: 0,
      crouched: false,
      speed: 0,
      weaponId: 'ar',
      ammo: {
        ar: { mag: WEAPONS.ar.magSize, reserve: 120 },
        shotgun: { mag: WEAPONS.shotgun.magSize, reserve: 24 },
        pistol: { mag: WEAPONS.pistol.magSize, reserve: 48 }
      },
      fireTimer: 0,
      reloading: false,
      reloadTimer: 0,
      kills: 0,
      deaths: 0,
      damageDealt: 0,
      respawnTimer: 0
    };

    this.state = 'PLAYING';
    document.getElementById('lobby-screen').classList.add('hidden');
    document.getElementById('gameover-modal').classList.add('hidden');
    document.getElementById('scoreboard-modal').classList.add('hidden');
    document.getElementById('hud-root').classList.remove('hidden');
    this.hud.showBanner('الهدف: 15', true);
  }

  returnToLobby() {
    this.state = 'LOBBY';
    this.network.disconnect();
    this.projectiles.clear();
    this.loot.clear();
    this.bots.clear();
    this.viewModel.root.visible = false;
    this.localPlayer = null;
    for (const rp of this.remotePlayers.values()) rp.model.dispose();
    this.remotePlayers.clear();

    document.getElementById('hud-root').classList.add('hidden');
    document.getElementById('gameover-modal').classList.add('hidden');
    document.getElementById('scoreboard-modal').classList.add('hidden');
    document.getElementById('room-panel').classList.add('hidden');
    document.getElementById('lobby-actions').classList.remove('hidden');
    document.getElementById('lobby-screen').classList.remove('hidden');
  }

  _allActors() {
    const list = [];
    if (this.localPlayer) list.push(this.localPlayer);
    for (const b of this.bots.bots) list.push(b);
    for (const rp of this.remotePlayers.values()) list.push(rp);
    return list;
  }

  _startReload(p) {
    const w = WEAPONS[p.weaponId];
    const ammo = p.ammo[p.weaponId];
    if (p.reloading || ammo.mag >= w.magSize || ammo.reserve <= 0) return;
    p.reloading = true;
    p.reloadTimer = w.reloadTime;
    this.sound.playReload(true);
  }

  _fireLocalWeapon(p) {
    const w = WEAPONS[p.weaponId];
    const ammo = p.ammo[p.weaponId];
    if (p.reloading || p.fireTimer > 0) return;
    if (ammo.mag <= 0) {
      this._startReload(p);
      return;
    }

    ammo.mag--;
    p.fireTimer = w.fireRate;
    this._recoilPitch = Math.min(0.14, this._recoilPitch + w.recoilPitch);
    this.viewModel.triggerRecoil(w);
    this.sound.playShot(w.id, 0);

    const cosP = Math.cos(p.pitch);
    const baseDir = this._shotDir.set(
      -Math.sin(p.yaw) * cosP,
      Math.sin(p.pitch),
      -Math.cos(p.yaw) * cosP
    ).normalize();
    this._shotOrigin.copy(this.camera.position).addScaledVector(baseDir, 0.55);

    for (let i = 0; i < w.pellets; i++) {
      const sy = (Math.random() - 0.5) * w.spread;
      const sp = (Math.random() - 0.5) * w.spread;
      const dir = new THREE.Vector3(
        baseDir.x + sy * Math.cos(p.yaw),
        baseDir.y + sp,
        baseDir.z - sy * Math.sin(p.yaw)
      ).normalize();

      this.projectiles.spawnBullet(p.id, this._shotOrigin, dir, w, false);
      if (this.matchType === 'multi') {
        this.network.sendShot({
          weaponId: w.id,
          ox: this._shotOrigin.x,
          oy: this._shotOrigin.y,
          oz: this._shotOrigin.z,
          dx: dir.x,
          dy: dir.y,
          dz: dir.z
        });
      }
    }

    if (ammo.mag === 0 && ammo.reserve > 0) this._startReload(p);
  }

  _fireBotWeapon(bot, dir, w) {
    bot.model.triggerMuzzleFlash(w.color);
    const origin = bot.model.getMuzzleWorldPos();
    if (this.localPlayer) {
      this.sound.playShot(w.id, origin.distanceTo(this.localPlayer.pos));
    }
    for (let i = 0; i < w.pellets; i++) {
      const shotDir = new THREE.Vector3(
        dir.x + (Math.random() - 0.5) * w.spread,
        dir.y + (Math.random() - 0.5) * w.spread * 0.6,
        dir.z + (Math.random() - 0.5) * w.spread
      ).normalize();
      this.projectiles.spawnBullet(bot.id, origin, shotDir, w, false);
    }
  }

  _applyDamage(target, amount, attackerId, weaponId = 'ar', isHeadshot = false) {
    if (!target.alive) return;
    target.hp = Math.max(0, target.hp - amount);
    if (target.model) target.model.triggerHitReaction();

    const actors = this._allActors();
    const attacker = actors.find((a) => a.id === attackerId);
    if (attacker) attacker.damageDealt = (attacker.damageDealt || 0) + amount;

    if (target.isLocal) {
      this.sound.playDamageTaken();
      this.hud.showDamageFlash();
    }

    if (target.hp <= 0) {
      target.alive = false;
      target.deaths = (target.deaths || 0) + 1;
      target.respawnTimer = 2.8;
      if (attacker && attacker.id !== target.id) {
        attacker.kills = (attacker.kills || 0) + 1;
      }
      this.hud.addKillFeed(
        attacker ? attacker.name : 'لاعب',
        target.name,
        WEAPONS[weaponId]?.shortName || 'رشاش'
      );

      if (attacker && attacker.isLocal) {
        this.sound.playHitMarker(true, isHeadshot);
        this.hud.showHitMarker(true);
        this.hud.showBanner(isHeadshot ? `رأس! ${target.name}` : `إقصاء ${target.name}`, true);
      }
      if (this.matchType === 'multi' && target.isLocal) {
        this.network.sendKill(attackerId, target.id, weaponId);
      }
    } else if (attacker && attacker.isLocal) {
      this.sound.playHitMarker(false, isHeadshot);
      this.hud.showHitMarker(false);
    }
  }

  _updateLocalPlayer(dt, nowMs) {
    const p = this.localPlayer;
    if (!p) return;

    if (!p.alive) {
      p.respawnTimer -= dt;
      this.viewModel.root.visible = false;
      if (p.respawnTimer <= 0) {
        const sp = this.arena.spawnPoints[Math.floor(Math.random() * this.arena.spawnPoints.length)];
        p.pos.copy(sp);
        p.pos.y = this.arena.getFloorHeight(p.pos.x, p.pos.z, 2.5);
        p.velY = 0;
        p.hp = MAX_HP;
        p.alive = true;
        this.viewModel.root.visible = true;
      }
      return;
    }

    p.fireTimer = Math.max(0, p.fireTimer - dt);

    if (p.reloading) {
      p.reloadTimer -= dt;
      if (p.reloadTimer <= 0) {
        const w = WEAPONS[p.weaponId];
        const ammo = p.ammo[p.weaponId];
        const take = Math.min(w.magSize - ammo.mag, ammo.reserve);
        ammo.mag += take;
        ammo.reserve -= take;
        p.reloading = false;
        this.sound.playReload(false);
      }
    }

    const look = this.controls.consumeLookDelta();
    const sens = 0.0052;
    p.yaw -= look.dx * sens;
    p.pitch = Math.max(-1.22, Math.min(1.22, p.pitch - look.dy * sens));
    this.viewModel.addLookSway(look.dx * sens, look.dy * sens);

    this._recoilPitch *= Math.pow(0.0008, dt);

    const mv = this.controls.getMovementInput();
    this._forwardVec.set(-Math.sin(p.yaw), 0, -Math.cos(p.yaw));
    this._rightVec.set(Math.cos(p.yaw), 0, -Math.sin(p.yaw));

    const moveSpd = p.crouched ? CROUCH_SPEED : PLAYER_SPEED;
    const vx = (this._rightVec.x * mv.x + this._forwardVec.x * -mv.y) * moveSpd;
    const vz = (this._rightVec.z * mv.x + this._forwardVec.z * -mv.y) * moveSpd;

    const px = p.pos.x;
    const pz = p.pos.z;
    p.pos.x += vx * dt;
    p.pos.z += vz * dt;
    this.arena.resolveHorizontal(p.pos, PLAYER_RADIUS);

    p.velY -= GRAVITY * dt;
    p.pos.y += p.velY * dt;
    const floorY = this.arena.getFloorHeight(p.pos.x, p.pos.z, p.pos.y);
    if (p.pos.y <= floorY) {
      p.pos.y = floorY;
      p.velY = 0;
    }

    p.speed = Math.hypot(p.pos.x - px, p.pos.z - pz) / Math.max(dt, 0.001);
    if (p.speed > 2.0 && p.pos.y <= floorY + 0.05) {
      this.sound.playFootstep(nowMs);
    }

    if (this.controls.firePressed) {
      this._fireLocalWeapon(p);
    }

    for (const item of this.loot.items) {
      if (!item.active) continue;
      if (p.pos.distanceTo(item.pos) < 1.85) {
        const def = item.def;
        let used = false;
        if (def.kind === 'heal' && p.hp < MAX_HP) {
          p.hp = Math.min(MAX_HP, p.hp + def.amount);
          used = true;
        } else if (def.kind === 'weapon') {
          p.ammo[def.weaponId].reserve = Math.min(
            WEAPONS[def.weaponId].reserveMax,
            p.ammo[def.weaponId].reserve + WEAPONS[def.weaponId].magSize * 2
          );
          p.weaponId = def.weaponId;
          this.viewModel.setWeapon(def.weaponId);
          used = true;
        } else if (def.kind === 'ammo') {
          for (const wid of WEAPON_ORDER) {
            p.ammo[wid].reserve = Math.min(
              WEAPONS[wid].reserveMax,
              p.ammo[wid].reserve + WEAPONS[wid].magSize * 2
            );
          }
          used = true;
        }
        if (used) {
          this.loot.consume(item.id);
          this.sound.playPickup();
          this.hud.showBanner(def.label);
          if (this.matchType === 'multi') this.network.sendLoot(item.id);
        }
      }
    }

    const targetEye = p.crouched ? EYE_CROUCH : EYE_STAND;
    this._eyeHeight += (targetEye - this._eyeHeight) * Math.min(1, dt * 14);

    this.camera.position.set(p.pos.x, p.pos.y + this._eyeHeight, p.pos.z);
    this.camera.rotation.y = p.yaw;
    this.camera.rotation.x = Math.max(-1.35, Math.min(1.35, p.pitch + this._recoilPitch));

    this.viewModel.update(dt, p.speed, p.reloading, p.crouched);
  }

  _updateRemotePlayers(dt) {
    for (const rp of this.remotePlayers.values()) {
      const prev = rp.pos.clone();
      rp.pos.lerp(rp.targetPos, Math.min(1, dt * 12));
      let diff = rp.targetRotY - rp.rotY;
      while (diff < -Math.PI) diff += Math.PI * 2;
      while (diff > Math.PI) diff -= Math.PI * 2;
      rp.rotY += diff * Math.min(1, dt * 14);
      const spd = rp.pos.distanceTo(prev) / Math.max(dt, 0.001);
      rp.model.updateLabel(Math.ceil(rp.hp));
      rp.model.updateVisuals(dt, rp.pos, rp.rotY, rp.pitch, spd, rp.crouched, rp.alive);
    }
  }

  _checkWinConditions(actors) {
    if (this.state !== 'PLAYING') return;
    const top = [...actors].sort((a, b) => b.kills - a.kills)[0];
    if ((top && top.kills >= 15) || this.matchTimer <= 0) {
      this.state = 'GAMEOVER';
      const won = top && top.id === this.localPlayer.id;
      const titleEl = document.getElementById('gameover-title');
      titleEl.textContent = won ? 'فوز مستحق!' : `الفائز: ${top ? top.name : ''}`;
      titleEl.classList.toggle('victory', won);
      document.getElementById('gameover-sub').textContent =
        `قتلت ${this.localPlayer.kills} • الضرر ${Math.round(this.localPlayer.damageDealt)}`;
      this.hud.renderScoreboard(actors);
      document.getElementById('gameover-modal').classList.remove('hidden');
    }
  }

  _toggleScoreboard() {
    const modal = document.getElementById('scoreboard-modal');
    if (modal.classList.contains('hidden')) this.hud.renderScoreboard(this._allActors());
    modal.classList.toggle('hidden');
  }

  _handleBackButton() {
    const sb = document.getElementById('scoreboard-modal');
    if (!sb.classList.contains('hidden')) {
      sb.classList.add('hidden');
      return true;
    }
    if (this.state === 'PLAYING' || this.state === 'GAMEOVER') {
      this._toggleScoreboard();
      return true;
    }
    return false;
  }

  _tryFullscreenLandscape() {
    const el = document.documentElement;
    if (el.requestFullscreen && !document.fullscreenElement) {
      el.requestFullscreen().catch(() => {});
    }
    if (screen.orientation && screen.orientation.lock) {
      screen.orientation.lock('landscape').catch(() => {});
    }
  }

  _setupPWA() {
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
    const installBtn = document.getElementById('btn-install-pwa');
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this._deferredPrompt = e;
      installBtn.classList.remove('hidden');
    });
    installBtn.addEventListener('click', async () => {
      if (this._deferredPrompt) {
        this._deferredPrompt.prompt();
        await this._deferredPrompt.userChoice;
        this._deferredPrompt = null;
        installBtn.classList.add('hidden');
      }
    });
  }

  _loop(nowMs) {
    requestAnimationFrame((t) => this._loop(t));
    const dt = Math.min(0.05, (nowMs - this._lastTime) / 1000);
    this._lastTime = nowMs;

    if (this.state === 'LOBBY') {
      const ang = nowMs * 0.00022;
      this.camera.position.set(Math.sin(ang) * 28, 13, Math.cos(ang) * 28);
      this.camera.lookAt(0, 1.8, 0);
      this.loot.update(dt, nowMs / 1000);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.state === 'PLAYING') {
      this.matchTimer = Math.max(0, this.matchTimer - dt);
      this.loot.update(dt, nowMs / 1000);
      this._updateLocalPlayer(dt, nowMs);
      this._updateRemotePlayers(dt);

      const actors = this._allActors();
      if (this.matchType === 'solo') {
        this.bots.update(dt, actors, this.loot, (bot, dir, w) => this._fireBotWeapon(bot, dir, w));
      }

      this.projectiles.update(dt, actors, (attackerId, victim, damage, isHeadshot) => {
        if (this.matchType === 'multi') {
          if (attackerId === this.localPlayer.id) {
            this.network.sendDamage(victim.id, damage, attackerId, this.localPlayer.weaponId, isHeadshot);
            this.sound.playHitMarker(false, isHeadshot);
            this.hud.showHitMarker(false);
          }
        } else {
          const attacker = actors.find((a) => a.id === attackerId);
          this._applyDamage(victim, damage, attackerId, attacker ? attacker.weaponId : 'ar', isHeadshot);
        }
      });

      if (this.matchType === 'multi') {
        this._netSyncAccum += dt;
        if (this._netSyncAccum >= 0.05) {
          this._netSyncAccum = 0;
          const p = this.localPlayer;
          this.network.sendState({
            x: p.pos.x,
            y: p.pos.y,
            z: p.pos.z,
            rotY: p.yaw + Math.PI,
            pitch: p.pitch,
            crouched: p.crouched,
            hp: p.hp,
            alive: p.alive,
            weaponId: p.weaponId,
            kills: p.kills,
            deaths: p.deaths,
            damageDealt: p.damageDealt
          });
        }
      }

      const others = actors.filter((a) => !a.isLocal);
      this.hud.updateStats(dt, this.localPlayer, this.matchTimer);
      this.hud.updateEffects(dt);
      this.hud.renderMinimap(this.arena, this.localPlayer, others);
      this._checkWinConditions(actors);
    }

    this.renderer.render(this.scene, this.camera);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new StrikeZoneFpsGame();
});
