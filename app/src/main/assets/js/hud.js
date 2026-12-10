import { ARENA_HALF_SIZE, MAX_HP, WEAPONS } from './config.js';

export class HudManager {
  constructor() {
    this.minimapCanvas = document.getElementById('minimap');
    this.minimapCtx = this.minimapCanvas.getContext('2d');

    this.scoreEl = document.getElementById('hud-score');
    this.timerEl = document.getElementById('hud-timer');
    this.fpsEl = document.getElementById('hud-fps');
    this.hpFillEl = document.getElementById('hp-fill');
    this.hpTextEl = document.getElementById('hp-text');
    this.weaponNameEl = document.getElementById('weapon-name');
    this.weaponAmmoEl = document.getElementById('weapon-ammo');
    this.reloadOverlayEl = document.getElementById('reload-overlay');
    this.killFeedEl = document.getElementById('kill-feed');
    this.hitMarkerEl = document.getElementById('hit-marker');
    this.damageVignetteEl = document.getElementById('damage-vignette');
    this.bannerEl = document.getElementById('center-banner');

    this._hitTimer = 0;
    this._dmgTimer = 0;
    this._bannerTimer = 0;
    this._fpsFrames = 0;
    this._fpsAccum = 0;
    this._currentFps = 60;
  }

  updateStats(dt, player, matchTimer) {
    this._fpsFrames++;
    this._fpsAccum += dt;
    if (this._fpsAccum >= 0.5) {
      this._currentFps = Math.round(this._fpsFrames / this._fpsAccum);
      this._fpsFrames = 0;
      this._fpsAccum = 0;
      this.fpsEl.textContent = `${this._currentFps} FPS`;
    }

    this.scoreEl.textContent = `القتل ${player.kills}/15`;
    const m = Math.floor(matchTimer / 60);
    const s = Math.floor(matchTimer % 60).toString().padStart(2, '0');
    this.timerEl.textContent = `${m}:${s}`;

    const hpPct = Math.max(0, Math.min(100, (player.hp / MAX_HP) * 100));
    this.hpFillEl.style.width = `${hpPct}%`;
    this.hpFillEl.style.background = hpPct > 55 ? '#00E676' : hpPct > 28 ? '#FFD600' : '#FF1744';
    this.hpTextEl.textContent = Math.ceil(player.hp);

    const w = WEAPONS[player.weaponId];
    const ammo = player.ammo[player.weaponId];
    this.weaponNameEl.textContent = w.shortName;
    this.weaponAmmoEl.textContent = player.reloading
      ? 'تعبئة...'
      : `${ammo.mag} / ${ammo.reserve}`;

    if (player.reloading) {
      this.reloadOverlayEl.style.opacity = '1';
      const pct = Math.round((1 - player.reloadTimer / w.reloadTime) * 100);
      this.reloadOverlayEl.textContent = `${pct}%`;
    } else {
      this.reloadOverlayEl.style.opacity = '0';
    }
  }

  updateEffects(dt) {
    if (this._hitTimer > 0) {
      this._hitTimer -= dt;
      if (this._hitTimer <= 0) this.hitMarkerEl.classList.remove('show', 'elim');
    }
    if (this._dmgTimer > 0) {
      this._dmgTimer -= dt;
      this.damageVignetteEl.style.opacity = String(Math.max(0, this._dmgTimer * 1.4));
    }
    if (this._bannerTimer > 0) {
      this._bannerTimer -= dt;
      if (this._bannerTimer <= 0) this.bannerEl.classList.add('hidden');
    }
  }

  showHitMarker(isElim = false) {
    this._hitTimer = isElim ? 0.26 : 0.14;
    this.hitMarkerEl.classList.add('show');
    this.hitMarkerEl.classList.toggle('elim', isElim);
  }

  showDamageFlash() {
    this._dmgTimer = 0.38;
  }

  showBanner(text, accent = false) {
    this.bannerEl.textContent = text;
    this.bannerEl.classList.toggle('elim', accent);
    this.bannerEl.classList.remove('hidden');
    this._bannerTimer = 1.9;
  }

  addKillFeed(killerName, victimName, weaponShort) {
    const item = document.createElement('div');
    item.className = 'kill-item';
    item.innerHTML = `<span class="k-name">${this._esc(killerName)}</span> <span class="k-wpn">[${this._esc(weaponShort)}]</span> <span class="v-name">${this._esc(victimName)}</span>`;
    this.killFeedEl.prepend(item);
    while (this.killFeedEl.children.length > 4) this.killFeedEl.lastChild.remove();
    setTimeout(() => {
      if (item.parentNode) item.remove();
    }, 4200);
  }

  _esc(s) {
    return String(s).replace(/[<>&"]/g, '');
  }

  renderMinimap(arena, player, others) {
    const ctx = this.minimapCtx;
    const size = this.minimapCanvas.width;
    const scale = size / (ARENA_HALF_SIZE * 2);
    const toPx = (wx, wz) => ({
      x: (wx + ARENA_HALF_SIZE) * scale,
      y: (wz + ARENA_HALF_SIZE) * scale
    });

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = 'rgba(11, 16, 32, 0.86)';
    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = 'rgba(84, 110, 145, 0.72)';
    for (const b of arena.obstacles) {
      const p = toPx(b.minX, b.minZ);
      ctx.fillRect(p.x, p.y, Math.max(2, (b.maxX - b.minX) * scale), Math.max(2, (b.maxZ - b.minZ) * scale));
    }

    for (const o of others) {
      if (!o.alive) continue;
      const p = toPx(o.pos.x, o.pos.z);
      ctx.fillStyle = o.skinHex || '#FF1744';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }

    if (player.alive) {
      const p = toPx(player.pos.x, player.pos.z);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(-player.yaw);
      ctx.fillStyle = '#00E5FF';
      ctx.beginPath();
      ctx.moveTo(0, -5.5);
      ctx.lineTo(4, 4.5);
      ctx.lineTo(0, 2);
      ctx.lineTo(-4, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  renderScoreboard(actors) {
    const tables = document.querySelectorAll('.scoreboard-body');
    const sorted = [...actors].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    const html = sorted.map((a) => `
      <tr class="${a.isLocal ? 'me-row' : ''}">
        <td><span class="swatch-dot" style="background:${a.skinHex}"></span>${this._esc(a.name)}</td>
        <td>${a.kills}</td>
        <td>${a.deaths}</td>
        <td>${Math.round(a.damageDealt || 0)}</td>
      </tr>
    `).join('');
    tables.forEach((tb) => { tb.innerHTML = html; });
  }
}
