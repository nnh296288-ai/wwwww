import * as THREE from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { ONLINE_ASSETS } from './config.js';

export class WeaponModelLibrary {
  constructor() {
    this.loader = new GLTFLoader();
    this.models = new Map(); // weaponId -> THREE.Group (normalized facing -Z, length ~0.65m)
    this.onWeaponLoaded = () => {};
    this._initFallbacks();
  }

  _initFallbacks() {
    this.models.set('pistol', this._buildFallback('pistol'));
    this.models.set('shotgun', this._buildFallback('shotgun'));
    this.models.set('ar', this._buildFallback('ar'));
  }

  _buildFallback(weaponId) {
    const g = new THREE.Group();
    const darkMat = new THREE.MeshLambertMaterial({ color: 0x1a2230 });
    const metalMat = new THREE.MeshLambertMaterial({ color: 0x35445c });

    if (weaponId === 'pistol') {
      const accent = new THREE.MeshBasicMaterial({ color: 0xffd600 });
      const slide = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.07, 0.28), metalMat);
      slide.position.set(0, 0.04, -0.04);
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.14, 0.075), darkMat);
      grip.position.set(0, -0.055, 0.05);
      grip.rotation.x = 0.24;
      const sight = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.016, 0.03), accent);
      sight.position.set(0, 0.082, -0.15);
      g.add(slide, grip, sight);
    } else if (weaponId === 'shotgun') {
      const accent = new THREE.MeshBasicMaterial({ color: 0xff6d00 });
      const woodMat = new THREE.MeshLambertMaterial({ color: 0x6d4226 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.1, 0.42), metalMat);
      body.position.set(0, 0.02, -0.05);
      const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.05, 0.42), darkMat);
      barrel.position.set(0, 0.055, -0.34);
      const pump = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.065, 0.18), woodMat);
      pump.position.set(0, -0.005, -0.28);
      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.11, 0.22), woodMat);
      stock.position.set(0, -0.02, 0.22);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.02, 0.14), accent);
      stripe.position.set(0, 0.04, -0.06);
      g.add(body, barrel, pump, stock, stripe);
    } else {
      const accent = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
      const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.11, 0.44), metalMat);
      receiver.position.set(0, 0.02, -0.08);
      const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.3), darkMat);
      barrel.position.set(0, 0.04, -0.42);
      const mag = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.15, 0.075), darkMat);
      mag.position.set(0, -0.1, -0.12);
      mag.rotation.x = 0.22;
      const optic = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, 0.09), darkMat);
      optic.position.set(0, 0.095, -0.06);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.02, 0.26), accent);
      rail.position.set(0, 0.035, -0.15);
      g.add(receiver, barrel, mag, optic, rail);
    }

    return g;
  }

  loadOnlineModels() {
    for (const [weaponId, url] of Object.entries(ONLINE_ASSETS.weapons)) {
      this._loadWithTimeout(url, 4500)
        .then((gltf) => {
          const normalized = this._normalizeWeaponScene(gltf.scene, weaponId);
          this.models.set(weaponId, normalized);
          this.onWeaponLoaded(weaponId);
        })
        .catch(() => {
          // Built-in fallback stays active
        });
    }
  }

  _loadWithTimeout(url, timeoutMs) {
    return new Promise((resolve, reject) => {
      let done = false;
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          reject(new Error('timeout'));
        }
      }, timeoutMs);

      this.loader.load(
        url,
        (gltf) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve(gltf);
        },
        undefined,
        (err) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          reject(err);
        }
      );
    });
  }

  _normalizeWeaponScene(root, weaponId) {
    // Convert PBR materials to lightweight MeshLambertMaterial for low-end mobile phones
    root.traverse((node) => {
      if (node.isMesh) {
        const old = node.material;
        if (old && !old.isMeshBasicMaterial && !old.isMeshLambertMaterial) {
          node.material = new THREE.MeshLambertMaterial({
            color: old.color ? old.color.clone() : new THREE.Color(0x8899aa),
            map: old.map || null
          });
        }
      }
    });

    const box = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxDim = Math.max(size.x, size.y, size.z) || 1;
    const targetLen = weaponId === 'pistol' ? 0.34 : weaponId === 'shotgun' ? 0.72 : 0.68;
    const scale = targetLen / maxDim;

    const wrapper = new THREE.Group();
    root.position.sub(center);
    root.scale.setScalar(scale);

    // Ensure longest horizontal axis points forward (-Z)
    if (size.x > size.z) {
      root.rotation.y = Math.PI / 2;
    }
    wrapper.add(root);
    return wrapper;
  }

  cloneModel(weaponId) {
    const src = this.models.get(weaponId) || this.models.get('ar');
    return src.clone(true);
  }
}
