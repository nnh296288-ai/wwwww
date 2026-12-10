export class NetworkManager {
  constructor() {
    this.peer = null;
    this.isHost = false;
    this.roomCode = '';
    this.localId = '';
    this.connections = new Map();
    this.hostConn = null;
    this.roster = [];

    this.onStatus = () => {};
    this.onRosterUpdate = () => {};
    this.onMatchStart = () => {};
    this.onRemoteState = () => {};
    this.onRemoteShot = () => {};
    this.onRemoteDamage = () => {};
    this.onRemoteKill = () => {};
    this.onRemoteLoot = () => {};
    this.onDisconnected = () => {};
  }

  createRoom(nickname, skinHex) {
    this.disconnect();
    if (typeof window.Peer !== 'function') {
      this.onStatus('PeerJS غير متاح بدون إنترنت. جرّب اللعب ضد البوتات!', true);
      return;
    }

    const code = String(Math.floor(1000 + Math.random() * 9000));
    this.roomCode = code;
    this.isHost = true;
    const peerId = `strikezone-fps-${code}`;
    this.onStatus(`إنشاء ${code}...`);

    this.peer = new window.Peer(peerId, { debug: 1 });

    this.peer.on('open', (id) => {
      this.localId = id;
      this.roster = [{ id, name: nickname, skinHex, isHost: true }];
      this.onStatus(`الغرفة ${code} جاهزة`);
      this.onRosterUpdate(this.roster);
    });

    this.peer.on('connection', (conn) => {
      conn.on('open', () => {
        this.connections.set(conn.peer, conn);
      });
      conn.on('data', (msg) => this._handleHostMessage(conn, msg));
      conn.on('close', () => {
        this.connections.delete(conn.peer);
        this.roster = this.roster.filter((p) => p.id !== conn.peer);
        this._broadcast({ type: 'roster', roster: this.roster });
        this.onRosterUpdate(this.roster);
      });
    });

    this.peer.on('error', (err) => {
      if (err.type === 'unavailable-id') {
        this.createRoom(nickname, skinHex);
      } else {
        this.onStatus(`خطأ اتصال: ${err.type || 'تأكد من الشبكة'}`, true);
      }
    });
  }

  joinRoom(code, nickname, skinHex) {
    this.disconnect();
    if (typeof window.Peer !== 'function') {
      this.onStatus('PeerJS غير متاح بدون إنترنت. جرّب اللعب ضد البوتات!', true);
      return;
    }
    const cleanCode = String(code).trim();
    if (!/^\d{4}$/.test(cleanCode)) {
      this.onStatus('أدخل رمز غرفة مكوناً من 4 أرقام.', true);
      return;
    }

    this.roomCode = cleanCode;
    this.isHost = false;
    this.onStatus(`اتصال ${cleanCode}...`);

    this.peer = new window.Peer(undefined, { debug: 1 });
    this.peer.on('open', (id) => {
      this.localId = id;
      const conn = this.peer.connect(`strikezone-fps-${cleanCode}`, { reliable: false });
      this.hostConn = conn;

      conn.on('open', () => {
        this.onStatus(`متصل (${cleanCode})`);
        conn.send({ type: 'hello', id, name: nickname, skinHex });
      });

      conn.on('data', (msg) => this._handleClientMessage(msg));
      conn.on('close', () => {
        this.onStatus('قام المضيف بإغلاق الغرفة.', true);
        this.onDisconnected();
      });
      conn.on('error', () => {
        this.onStatus('فشل الاتصال بالمضيف.', true);
      });
    });

    this.peer.on('error', (err) => {
      const msg = err.type === 'peer-unavailable'
        ? `الغرفة ${cleanCode} غير موجودة.`
        : `خطأ اتصال: ${err.type || 'تأكد من الواي فاي'}`;
      this.onStatus(msg, true);
    });
  }

  startMatch() {
    if (!this.isHost) return;
    this._broadcast({ type: 'start', roster: this.roster });
    this.onMatchStart(this.roster);
  }

  sendState(packet) {
    const payload = { type: 'state', id: this.localId, ...packet };
    if (this.isHost) this._broadcast(payload);
    else if (this.hostConn && this.hostConn.open) this.hostConn.send(payload);
  }

  sendShot(packet) {
    const payload = { type: 'shot', id: this.localId, ...packet };
    if (this.isHost) this._broadcast(payload);
    else if (this.hostConn && this.hostConn.open) this.hostConn.send(payload);
  }

  sendDamage(targetId, amount, attackerId, weaponId, isHeadshot) {
    const payload = { type: 'damage', targetId, amount, attackerId, weaponId, isHeadshot };
    if (this.isHost) this._broadcast(payload);
    else if (this.hostConn && this.hostConn.open) this.hostConn.send(payload);
  }

  sendKill(killerId, victimId, weaponId) {
    const payload = { type: 'kill', killerId, victimId, weaponId };
    if (this.isHost) this._broadcast(payload);
    else if (this.hostConn && this.hostConn.open) this.hostConn.send(payload);
  }

  sendLoot(itemId) {
    const payload = { type: 'loot', itemId };
    if (this.isHost) this._broadcast(payload);
    else if (this.hostConn && this.hostConn.open) this.hostConn.send(payload);
  }

  _handleHostMessage(conn, msg) {
    if (!msg || !msg.type) return;
    if (msg.type === 'hello') {
      if (!this.roster.find((p) => p.id === conn.peer)) {
        this.roster.push({
          id: conn.peer,
          name: (msg.name || 'لاعب').slice(0, 14),
          skinHex: msg.skinHex || '#FF6D00',
          isHost: false
        });
      }
      this._broadcast({ type: 'roster', roster: this.roster });
      this.onRosterUpdate(this.roster);
    } else if (msg.type === 'state') {
      this._broadcastExcept(conn.peer, msg);
      this.onRemoteState(msg);
    } else if (msg.type === 'shot') {
      this._broadcastExcept(conn.peer, msg);
      this.onRemoteShot(msg);
    } else if (msg.type === 'damage') {
      this._broadcastExcept(conn.peer, msg);
      this.onRemoteDamage(msg);
    } else if (msg.type === 'kill') {
      this._broadcastExcept(conn.peer, msg);
      this.onRemoteKill(msg);
    } else if (msg.type === 'loot') {
      this._broadcastExcept(conn.peer, msg);
      this.onRemoteLoot(msg);
    }
  }

  _handleClientMessage(msg) {
    if (!msg || !msg.type) return;
    if (msg.type === 'roster') {
      this.roster = msg.roster || [];
      this.onRosterUpdate(this.roster);
    } else if (msg.type === 'start') {
      this.roster = msg.roster || this.roster;
      this.onMatchStart(this.roster);
    } else if (msg.type === 'state' && msg.id !== this.localId) {
      this.onRemoteState(msg);
    } else if (msg.type === 'shot' && msg.id !== this.localId) {
      this.onRemoteShot(msg);
    } else if (msg.type === 'damage') {
      this.onRemoteDamage(msg);
    } else if (msg.type === 'kill') {
      this.onRemoteKill(msg);
    } else if (msg.type === 'loot') {
      this.onRemoteLoot(msg);
    }
  }

  _broadcast(data) {
    for (const conn of this.connections.values()) {
      if (conn.open) conn.send(data);
    }
  }

  _broadcastExcept(excludeId, data) {
    for (const [pid, conn] of this.connections.entries()) {
      if (pid !== excludeId && conn.open) conn.send(data);
    }
  }

  disconnect() {
    for (const conn of this.connections.values()) {
      try { conn.close(); } catch (_) {}
    }
    this.connections.clear();
    if (this.hostConn) {
      try { this.hostConn.close(); } catch (_) {}
      this.hostConn = null;
    }
    if (this.peer) {
      try { this.peer.destroy(); } catch (_) {}
      this.peer = null;
    }
    this.isHost = false;
    this.roster = [];
  }
}
