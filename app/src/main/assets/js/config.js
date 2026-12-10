export const STAGE_WIDTH = 1080;
export const STAGE_HEIGHT = 720;
export const ARENA_HALF_SIZE = 38;

export const SKIN_PALETTE = [
  { id: 'cyan', name: 'سماوي', hex: '#00E5FF' },
  { id: 'orange', name: 'برتقالي', hex: '#FF6D00' },
  { id: 'crimson', name: 'قرمزي', hex: '#FF1744' },
  { id: 'lime', name: 'أخضر', hex: '#76FF03' },
  { id: 'plasma', name: 'بنفسجي', hex: '#D500F9' },
  { id: 'gold', name: 'ذهبي', hex: '#FFD600' }
];

export const ONLINE_ASSETS = {
  mapUrl: 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/models/gltf/collision-world.glb',
  weapons: {
    pistol: 'https://cdn.jsdelivr.net/gh/Sirpixelalittle/Vector-3d@main/pistol.glb',
    shotgun: 'https://cdn.jsdelivr.net/gh/Sirpixelalittle/Vector-3d@main/shotgun.glb',
    ar: 'https://cdn.jsdelivr.net/gh/KenneyNL/Starter-Kit-FPS@main/models/blaster-repeater.glb'
  }
};

export const WEAPONS = {
  pistol: {
    id: 'pistol',
    name: 'مسدس',
    shortName: 'مسدس',
    damage: 26,
    fireRate: 0.28,
    magSize: 12,
    reserveMax: 72,
    reloadTime: 1.1,
    projectileSpeed: 92,
    range: 52,
    spread: 0.012,
    pellets: 1,
    color: 0xffd600,
    recoilPitch: 0.032,
    recoilKick: 0.085
  },
  shotgun: {
    id: 'shotgun',
    name: 'شوتغان',
    shortName: 'شوتغان',
    damage: 15, // x 6 pellets = 90 burst
    fireRate: 0.76,
    magSize: 6,
    reserveMax: 30,
    reloadTime: 1.65,
    projectileSpeed: 80,
    range: 25,
    spread: 0.115,
    pellets: 6,
    color: 0xff6d00,
    recoilPitch: 0.068,
    recoilKick: 0.145
  },
  ar: {
    id: 'ar',
    name: 'رشاش',
    shortName: 'رشاش',
    damage: 19,
    fireRate: 0.115,
    magSize: 30,
    reserveMax: 150,
    reloadTime: 1.45,
    projectileSpeed: 100,
    range: 68,
    spread: 0.022,
    pellets: 1,
    color: 0x00e5ff,
    recoilPitch: 0.022,
    recoilKick: 0.07
  }
};

export const WEAPON_ORDER = ['ar', 'shotgun', 'pistol'];

export const LOOT_TYPES = {
  medkit: { id: 'medkit', label: 'إسعاف +45', color: 0x00e676, kind: 'heal', amount: 45 },
  pistol: { id: 'pistol', label: 'مسدس', color: 0xffd600, kind: 'weapon', weaponId: 'pistol' },
  shotgun: { id: 'shotgun', label: 'شوتغان', color: 0xff6d00, kind: 'weapon', weaponId: 'shotgun' },
  ar: { id: 'ar', label: 'رشاش', color: 0x00e5ff, kind: 'weapon', weaponId: 'ar' },
  ammo: { id: 'ammo', label: 'ذخيرة', color: 0x76ff03, kind: 'ammo', amount: 40 }
};

export const BOT_PROFILES = [
  { name: 'صقر', skin: SKIN_PALETTE[2] },
  { name: 'برق', skin: SKIN_PALETTE[1] },
  { name: 'نوفا', skin: SKIN_PALETTE[4] },
  { name: 'فهد', skin: SKIN_PALETTE[3] },
  { name: 'شبح', skin: SKIN_PALETTE[5] }
];

export const PLAYER_RADIUS = 0.65;
export const PLAYER_SPEED = 9.5;
export const CROUCH_SPEED = 5.4;
export const JUMP_VELOCITY = 8.4;
export const GRAVITY = 22.0;
export const EYE_STAND = 1.65;
export const EYE_CROUCH = 1.06;
export const MAX_HP = 100;
