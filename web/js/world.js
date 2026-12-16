const NEIGHBORS = [
  [-1, -1], [0, -1], [1, -1],
  [-1, 0],           [1, 0],
  [-1, 1],  [0, 1],  [1, 1],
];

const NUM_COLORS = {
  1: "#3b82f6",
  2: "#22c55e",
  3: "#ef4444",
  4: "#6366f1",
  5: "#f97316",
  6: "#14b8a6",
  7: "#ffffff",
  8: "#9ca3af",
};

function hash2D(seed, x, z) {
  let h = (seed ^ (x * 374761393) ^ (z * 668265263)) >>> 0;
  h = ((h ^ (h >> 13)) * 1274126177) >>> 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

export class OpenWorld3D {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.cb = callbacks;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x6ba3be);
    this.scene.fog = new THREE.Fog(0x6ba3be, 14, 34);

    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 80);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Освещение как в Кубезумии (яркое солнце + мягкий небесный свет)
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x3f4d36, 0.72);
    this.scene.add(hemi);

    this.sun = new THREE.DirectionalLight(0xfffbeb, 1.05);
    this.sun.position.set(12, 22, 10);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.width = 1024;
    this.sun.shadow.mapSize.height = 1024;
    const d = 16;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.materials = this._createMaterials();
    this.numberTextures = this._createNumberTextures();
    this.geometries = {
      tile: new THREE.BoxGeometry(0.98, 0.5, 0.98),
      treeTrunk: new THREE.BoxGeometry(0.32, 1.2, 0.32),
      treeCrown1: new THREE.BoxGeometry(1.05, 0.75, 1.05),
      treeCrown2: new THREE.BoxGeometry(0.65, 0.5, 0.65),
      rock: new THREE.BoxGeometry(0.75, 0.55, 0.72),
      crate: new THREE.BoxGeometry(0.68, 0.62, 0.68),
      mine: new THREE.BoxGeometry(0.55, 0.22, 0.55),
      bone: new THREE.BoxGeometry(0.46, 0.16, 0.16),
      numPlane: new THREE.PlaneGeometry(0.7, 0.7),
      particle: new THREE.BoxGeometry(0.22, 0.22, 0.22),
      beacon: new THREE.BoxGeometry(0.22, 4.5, 0.22),
    };

    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    this.patronGroup = this._buildPatronMesh();
    this.scene.add(this.patronGroup);

    this.beaconMesh = new THREE.Mesh(
      this.geometries.beacon,
      new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.75 })
    );
    this.beaconMesh.visible = false;
    this.scene.add(this.beaconMesh);

    this.pressed = new Set();
    this.camYaw = 0.0;
    this.camPitch = 0.55;
    this.camDist = 8.0;
    this.isDragging = false;
    this.lastMouse = { x: 0, y: 0 };

    this.running = false;
    this.resetWorld();
    this._bindInputs();
  }

  _createMaterials() {
    return {
      grass1: new THREE.MeshLambertMaterial({ color: 0x4d7c3f }),
      grass2: new THREE.MeshLambertMaterial({ color: 0x447037 }),
      dirt: new THREE.MeshLambertMaterial({ color: 0x6b5842 }),
      road: new THREE.MeshLambertMaterial({ color: 0x7c7464 }),
      revealed: new THREE.MeshLambertMaterial({ color: 0xc5bc9e }),
      revealedRoad: new THREE.MeshLambertMaterial({ color: 0x9c9482 }),
      crater: new THREE.MeshLambertMaterial({ color: 0x3b2f26 }),
      trunk: new THREE.MeshLambertMaterial({ color: 0x6e4726 }),
      leaves1: new THREE.MeshLambertMaterial({ color: 0x2f8539 }),
      leaves2: new THREE.MeshLambertMaterial({ color: 0x3ca347 }),
      rock: new THREE.MeshLambertMaterial({ color: 0x71787e }),
      crate: new THREE.MeshLambertMaterial({ color: 0xa8763e }),
      minePrimed: new THREE.MeshBasicMaterial({ color: 0xef4444 }),
      mineWarn: new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
      bone: new THREE.MeshLambertMaterial({ color: 0xfef3c7 }),
      pWhite: new THREE.MeshLambertMaterial({ color: 0xf8f6f0 }),
      pSoot: new THREE.MeshLambertMaterial({ color: 0x78716c }),
      pGinger: new THREE.MeshLambertMaterial({ color: 0xc8742e }),
      pVest: new THREE.MeshLambertMaterial({ color: 0x3e5434 }),
      pBlue: new THREE.MeshBasicMaterial({ color: 0x2563eb }),
      pYellow: new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
      pBlack: new THREE.MeshLambertMaterial({ color: 0x18181b }),
    };
  }

  _createNumberTextures() {
    const map = {};
    for (let i = 1; i <= 8; i++) {
      const c = document.createElement("canvas");
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext("2d");
      ctx.font = "bold 48px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 6;
      ctx.strokeStyle = "#111827";
      ctx.strokeText(String(i), 32, 34);
      ctx.fillStyle = NUM_COLORS[i];
      ctx.fillText(String(i), 32, 34);
      const tex = new THREE.CanvasTexture(c);
      map[i] = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
    }
    return map;
  }

  _buildPatronMesh() {
    const g = new THREE.Group();
    const box = (w, h, d, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
      return m;
    };

    // Лапы (сохраняем для анимации бега)
    this.patronLegs = [
      box(0.14, 0.30, 0.14, this.materials.pWhite, -0.15, 0.15, 0.18),
      box(0.14, 0.30, 0.14, this.materials.pWhite, 0.15, 0.15, 0.18),
      box(0.14, 0.30, 0.14, this.materials.pWhite, -0.15, 0.15, -0.18),
      box(0.14, 0.30, 0.14, this.materials.pWhite, 0.15, 0.15, -0.18),
    ];

    // Тело и тактический жилет
    this.patronBody = box(0.44, 0.32, 0.60, this.materials.pWhite, 0, 0.42, 0);
    box(0.48, 0.30, 0.36, this.materials.pVest, 0, 0.44, 0.02);
    box(0.04, 0.08, 0.10, this.materials.pBlue, 0.25, 0.48, 0.02);
    box(0.04, 0.08, 0.10, this.materials.pYellow, 0.25, 0.40, 0.02);

    // Хвостик
    this.patronTail = box(0.10, 0.24, 0.10, this.materials.pWhite, 0, 0.56, -0.34);

    // Голова джек-рассела
    this.patronHead = box(0.38, 0.32, 0.34, this.materials.pWhite, 0, 0.70, 0.24);
    box(0.40, 0.14, 0.28, this.materials.pGinger, 0, 0.80, 0.22);
    box(0.08, 0.20, 0.14, this.materials.pGinger, -0.22, 0.72, 0.22);
    box(0.08, 0.20, 0.14, this.materials.pGinger, 0.22, 0.72, 0.22);
    box(0.18, 0.14, 0.14, this.materials.pWhite, 0, 0.66, 0.44);
    box(0.08, 0.06, 0.06, this.materials.pBlack, 0, 0.69, 0.51);
    // Глаза
    box(0.05, 0.06, 0.04, this.materials.pBlack, -0.11, 0.73, 0.41);
    box(0.05, 0.06, 0.04, this.materials.pBlack, 0.11, 0.73, 0.41);

    return g;
  }

  _buildDroneMesh() {
    const g = new THREE.Group();
    const frameMat = new THREE.MeshLambertMaterial({ color: 0x2d3339 });
    const rotorMat = new THREE.MeshBasicMaterial({ color: 0xd1d5db });
    const redMat = new THREE.MeshLambertMaterial({ color: 0xdc2626 });
    const lensMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

    const add = (w, h, d, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      g.add(m);
      return m;
    };

    add(0.62, 0.08, 0.12, frameMat, 0, 0, 0).rotation.y = Math.PI / 4;
    add(0.62, 0.08, 0.12, frameMat, 0, 0, 0).rotation.y = -Math.PI / 4;
    add(0.24, 0.14, 0.28, frameMat, 0, 0.06, 0);
    add(0.12, 0.10, 0.06, lensMat, 0, 0.06, 0.15);
    add(0.22, 0.18, 0.30, redMat, 0, -0.14, 0);

    const rotors = [
      add(0.36, 0.03, 0.07, rotorMat, -0.26, 0.08, -0.26),
      add(0.36, 0.03, 0.07, rotorMat, 0.26, 0.08, -0.26),
      add(0.36, 0.03, 0.07, rotorMat, -0.26, 0.08, 0.26),
      add(0.36, 0.03, 0.07, rotorMat, 0.26, 0.08, 0.26),
    ];
    g.userData.rotors = rotors;
    return g;
  }

  resetWorld() {
    while (this.worldGroup.children.length > 0) {
      this.worldGroup.remove(this.worldGroup.children[0]);
    }
    if (this.drones) {
      this.drones.forEach((d) => this.scene.remove(d.mesh));
    }
    if (this.particles) {
      this.particles.forEach((p) => this.scene.remove(p.mesh));
    }

    this.seed = Math.floor(Math.random() * 999999) + 1;
    this.tiles = new Map();
    this.px = 0;
    this.py = 0;
    this.pz = 0;
    this.vy = 0;
    this.patronYaw = 0;
    this.walkPhase = 0;
    this.sootTimer = 0;

    this.hp = 3;
    this.maxHp = 3;
    this.score = 0;
    this.safeStreak = 0;
    this.minesDefused = 0;
    this.dronesDestroyed = 0;
    this.status = "playing";

    this.drones = [];
    this.particles = [];
    this.droneSpawnTimer = 8.5;
    this.radarCooldown = 0;
    this.radarTarget = null;
    this.beaconMesh.visible = false;
    this.shakeTimer = 0;
    this.lastTileKey = "0,0";
    this.comboCount = 0;
    this.comboWindow = 0;

    this._syncVisibleTiles(0, 0);
    const startTile = this.getTile(0, 0);
    startTile.revealed = true;
    this._refreshTileVisual(startTile);
    this._refreshNumbersAround(0, 0);
    this._emitHud();
  }

  getTile(gx, gz) {
    const key = `${gx},${gz}`;
    let t = this.tiles.get(key);
    if (!t) {
      t = this._generateTile(gx, gz);
      this.tiles.set(key, t);
    }
    return t;
  }

  _generateTile(gx, gz) {
    const dist = Math.abs(gx) + Math.abs(gz);
    const r1 = hash2D(this.seed, gx, gz);
    const r2 = hash2D(this.seed + 77, gx, gz);

    const isRoad = (Math.abs(gx % 11) === 0 && r1 < 0.85) || (Math.abs(gz % 13) === 0 && r1 < 0.85);
    const terrain = isRoad ? "road" : r1 < 0.2 ? "dirt" : "grass";

    let prop = "";
    let hasMine = false;
    let hasBone = false;

    if (dist > 2) {
      if (!isRoad && r2 < 0.06) {
        prop = r1 < 0.55 ? "tree" : r1 < 0.8 ? "rock" : "crate";
      } else if (r2 < 0.22) {
        hasMine = true;
      } else if (r2 < 0.245) {
        hasBone = true;
      }
    }

    return {
      gx,
      gz,
      terrain,
      prop,
      hasMine,
      mineExploded: false,
      primedTimer: 0,
      revealed: false,
      hasBone,
      crater: false,
      group: null,
      groundMesh: null,
      numMesh: null,
      mineMesh: null,
      boneMesh: null,
    };
  }

  _syncVisibleTiles(cx, cz) {
    const R = 13;
    const needed = new Set();
    for (let gx = cx - R; gx <= cx + R; gx++) {
      for (let gz = cz - R; gz <= cz + R; gz++) {
        const key = `${gx},${gz}`;
        needed.add(key);
        const t = this.getTile(gx, gz);
        if (!t.group) {
          this._createTileGroup(t);
          this.worldGroup.add(t.group);
        }
      }
    }
    // Скрываем дальние тайлы для стабильных 60 FPS
    for (const child of [...this.worldGroup.children]) {
      if (!needed.has(child.userData.key)) {
        this.worldGroup.remove(child);
        if (child.userData.tile) child.userData.tile.group = null;
      }
    }
  }

  _createTileGroup(t) {
    const g = new THREE.Group();
    g.position.set(t.gx, 0, t.gz);
    g.userData.key = `${t.gx},${t.gz}`;
    g.userData.tile = t;

    const gm = new THREE.Mesh(this.geometries.tile, this._pickGroundMat(t));
    gm.position.y = -0.25;
    gm.receiveShadow = true;
    g.add(gm);
    t.groundMesh = gm;

    if (t.prop === "tree") {
      const trunk = new THREE.Mesh(this.geometries.treeTrunk, this.materials.trunk);
      trunk.position.y = 0.6;
      trunk.castShadow = true;
      g.add(trunk);
      const c1 = new THREE.Mesh(this.geometries.treeCrown1, this.materials.leaves1);
      c1.position.y = 1.45;
      c1.castShadow = true;
      g.add(c1);
      const c2 = new THREE.Mesh(this.geometries.treeCrown2, this.materials.leaves2);
      c2.position.y = 2.0;
      c2.castShadow = true;
      g.add(c2);
    } else if (t.prop === "rock") {
      const r = new THREE.Mesh(this.geometries.rock, this.materials.rock);
      r.position.y = 0.27;
      r.castShadow = true;
      r.receiveShadow = true;
      g.add(r);
    } else if (t.prop === "crate") {
      const c = new THREE.Mesh(this.geometries.crate, this.materials.crate);
      c.position.y = 0.31;
      c.castShadow = true;
      c.receiveShadow = true;
      g.add(c);
    }

    if (t.hasBone) {
      const bm = new THREE.Mesh(this.geometries.bone, this.materials.bone);
      bm.position.y = 0.2;
      bm.castShadow = true;
      g.add(bm);
      t.boneMesh = bm;
    }

    t.group = g;
    this._refreshTileVisual(t);
  }

  _pickGroundMat(t) {
    if (t.crater) return this.materials.crater;
    if (t.revealed) return t.terrain === "road" ? this.materials.revealedRoad : this.materials.revealed;
    if (t.terrain === "road") return this.materials.road;
    if (t.terrain === "dirt") return this.materials.dirt;
    return (t.gx + t.gz) % 2 === 0 ? this.materials.grass1 : this.materials.grass2;
  }

  _refreshTileVisual(t) {
    if (!t.group) return;
    t.groundMesh.material = this._pickGroundMat(t);
    t.groundMesh.position.y = t.crater ? -0.32 : -0.25;

    if (t.boneMesh && !t.hasBone) {
      t.group.remove(t.boneMesh);
      t.boneMesh = null;
    }

    if (t.hasMine && !t.mineExploded && t.primedTimer > 0) {
      if (!t.mineMesh) {
        t.mineMesh = new THREE.Mesh(this.geometries.mine, this.materials.minePrimed);
        t.mineMesh.position.y = 0.11;
        t.group.add(t.mineMesh);
      }
    } else if (t.mineMesh) {
      t.group.remove(t.mineMesh);
      t.mineMesh = null;
    }

    if (t.revealed && !(t.hasMine && !t.mineExploded)) {
      const adj = this.activeMinesAdjacent(t.gx, t.gz);
      if (t.numMesh) {
        t.group.remove(t.numMesh);
        t.numMesh = null;
      }
      if (adj > 0) {
        const nm = new THREE.Mesh(this.geometries.numPlane, this.numberTextures[adj]);
        nm.rotation.x = -Math.PI / 2;
        nm.position.y = t.crater ? -0.05 : 0.02;
        t.group.add(nm);
        t.numMesh = nm;
      }
    }
  }

  _refreshNumbersAround(gx, gz) {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const t = this.tiles.get(`${gx + dx},${gz + dz}`);
        if (t && t.revealed) this._refreshTileVisual(t);
      }
    }
  }

  activeMinesAdjacent(gx, gz) {
    let c = 0;
    for (const [dx, dz] of NEIGHBORS) {
      const t = this.tiles.get(`${gx + dx},${gz + dz}`);
      if (t && t.hasMine && !t.mineExploded) c++;
    }
    return c;
  }

  _bindInputs() {
    window.addEventListener("keydown", (e) => {
      this.pressed.add(e.code);
      if (!this.running) return;
      if (e.code === "Space") {
        e.preventDefault();
        this.jump();
      } else if (e.code === "KeyF") {
        this.useRadar();
      } else if (e.code === "KeyB") {
        this.cb.onEvent({ kind: "bark", text: "ГАВ!" });
      } else if (e.code === "KeyR" && this.status === "lost") {
        this.resetWorld();
      }
    });
    window.addEventListener("keyup", (e) => this.pressed.delete(e.code));

    this.canvas.addEventListener("mousedown", (e) => {
      if (!this.running) return;
      this.isDragging = true;
      this.lastMouse = { x: e.clientX, y: e.clientY };
    });
    window.addEventListener("mouseup", () => {
      this.isDragging = false;
    });
    window.addEventListener("mousemove", (e) => {
      if (!this.running) return;
      if (document.pointerLockElement === this.canvas) {
        this.camYaw -= e.movementX * 0.0045;
        this.camPitch = Math.max(0.22, Math.min(1.15, this.camPitch + e.movementY * 0.0035));
      } else if (this.isDragging) {
        const dx = e.clientX - this.lastMouse.x;
        const dy = e.clientY - this.lastMouse.y;
        this.lastMouse = { x: e.clientX, y: e.clientY };
        this.camYaw -= dx * 0.006;
        this.camPitch = Math.max(0.22, Math.min(1.15, this.camPitch + dy * 0.004));
      }
    });
    this.canvas.addEventListener("dblclick", () => {
      if (this.running && this.canvas.requestPointerLock) {
        this.canvas.requestPointerLock();
      }
    });
    this.canvas.addEventListener("wheel", (e) => {
      if (!this.running) return;
      this.camDist = Math.max(4.5, Math.min(14.0, this.camDist + e.deltaY * 0.006));
    }, { passive: true });

    window.addEventListener("resize", () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  jump() {
    if (this.status !== "playing" || this.py > 0.02) return;
    this.vy = 6.5;
  }

  useRadar() {
    if (this.status !== "playing" || this.radarCooldown > 0) return;
    this.radarCooldown = 8.0;
    const cx = Math.round(this.px);
    const cz = Math.round(this.pz);
    let best = null;
    let bestD2 = Infinity;
    for (const t of this.tiles.values()) {
      if (t.hasMine && !t.mineExploded) {
        const d2 = (t.gx - cx) ** 2 + (t.gz - cz) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = t;
        }
      }
    }
    this.radarTarget = best ? { gx: best.gx, gz: best.gz } : null;
    if (best) {
      this.beaconMesh.position.set(best.gx, 2.25, best.gz);
      this.beaconMesh.visible = true;
    }
    for (const d of this.drones) {
      const dx = d.x - this.px;
      const dz = d.z - this.pz;
      const dist = Math.hypot(dx, dz) || 1;
      d.x += (dx / dist) * 3.5;
      d.z += (dz / dist) * 3.5;
    }
    this.cb.onEvent({ kind: "radar", text: "ГАВ-РАДАР!" });
  }

  update(dt) {
    if (!this.running) {
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.status === "playing") {
      if (this.radarCooldown > 0) this.radarCooldown = Math.max(0, this.radarCooldown - dt);
      if (this.sootTimer > 0) this.sootTimer = Math.max(0, this.sootTimer - dt);

      const turn = (this.pressed.has("KeyE") || this.pressed.has("ArrowRight") ? 1 : 0) -
                   (this.pressed.has("KeyQ") || this.pressed.has("ArrowLeft") ? 1 : 0);
      this.camYaw -= turn * 2.4 * dt;

      const fwd = (this.pressed.has("KeyW") || this.pressed.has("ArrowUp") ? 1 : 0) -
                  (this.pressed.has("KeyS") || this.pressed.has("ArrowDown") ? 1 : 0);
      const strafe = (this.pressed.has("KeyD") ? 1 : 0) - (this.pressed.has("KeyA") ? 1 : 0);

      if (fwd !== 0 || strafe !== 0) {
        const sinY = Math.sin(this.camYaw);
        const cosY = Math.cos(this.camYaw);
        // Вектор взгляда камеры вперёд: (-sinY, -cosY)
        let wx = -fwd * sinY + strafe * cosY;
        let wz = -fwd * cosY - strafe * sinY;
        const mag = Math.hypot(wx, wz) || 1;
        wx /= mag;
        wz /= mag;
        const speed = 5.0;

        const nx = this.px + wx * speed * dt;
        const nz = this.pz + wz * speed * dt;
        if (!this.getTile(Math.round(nx), Math.round(this.pz)).prop) this.px = nx;
        if (!this.getTile(Math.round(this.px), Math.round(nz)).prop) this.pz = nz;

        this.patronYaw = Math.atan2(wx, wz);
        this.walkPhase += dt * 15.0;
      }

      if (this.py > 0 || this.vy !== 0) {
        this.py += this.vy * dt;
        this.vy -= 18.0 * dt;
        if (this.py <= 0) {
          this.py = 0;
          this.vy = 0;
        }
      }

      const cx = Math.round(this.px);
      const cz = Math.round(this.pz);
      const key = `${cx},${cz}`;
      if (key !== this.lastTileKey) {
        this.lastTileKey = key;
        this._syncVisibleTiles(cx, cz);
        this._enterTile(cx, cz);
      }

      this._updatePrimedMines(dt);
      this._updateDrones(dt);

      if (this.comboWindow > 0) {
        this.comboWindow -= dt;
        if (this.comboWindow <= 0) {
          if (this.comboCount >= 2) {
            const bonus = (this.comboCount - 1) * 100;
            this.score += bonus;
            this.cb.onEvent({ kind: "combo", text: `МЕГА-БАБАХ x${this.comboCount}! +${bonus}` });
          }
          this.comboCount = 0;
        }
      }

      if (this.radarTarget) {
        const rt = this.getTile(this.radarTarget.gx, this.radarTarget.gz);
        if (!rt.hasMine || rt.mineExploded) {
          this.radarTarget = null;
          this.beaconMesh.visible = false;
        }
      }

      if (this.hp <= 0) {
        this.hp = 0;
        this.status = "lost";
        this.cb.onEvent({ kind: "lose", text: "ЖИЛЕТ ПРОБИТ!" });
        this.cb.onGameOver({
          score: this.score,
          mines: this.minesDefused,
          drones: this.dronesDestroyed,
        });
      }
    }

    this._updateParticles(dt);
    this._animateEntities(dt);
    this._updateCamera(dt);
    this._emitHud();
    this.renderer.render(this.scene, this.camera);
  }

  _enterTile(gx, gz) {
    const t = this.getTile(gx, gz);
    const wasRevealed = t.revealed;
    t.revealed = true;

    if (t.hasBone) {
      t.hasBone = false;
      this.score += 50;
      if (this.hp < this.maxHp) {
        this.hp += 1;
        this.cb.onEvent({ kind: "bone", text: "+1 HP Косточка!" });
      } else {
        this.score += 50;
        this.cb.onEvent({ kind: "bone", text: "+100 Очков!" });
      }
    }

    if (t.hasMine && !t.mineExploded) {
      this._detonateMine(t, true, "explosion");
    } else if (!wasRevealed) {
      this.safeStreak++;
      this.score += 10;
      this.cb.onEvent({ kind: "step", text: "" });
      if (this.safeStreak >= 5) {
        this.safeStreak = 0;
        if (this.hp < this.maxHp) {
          this.hp += 1;
          this.cb.onEvent({ kind: "heal", text: "+1 Броня!" });
        }
      }
    }

    this._refreshTileVisual(t);
  }

  _detonateMine(t, byPatron, reason) {
    if (!t.hasMine || t.mineExploded) return;
    t.mineExploded = true;
    t.primedTimer = 0;
    t.crater = true;
    t.revealed = true;
    this.minesDefused++;
    this.comboCount++;
    this.comboWindow = 0.9;

    this._spawnExplosionCubes(t.gx, t.gz);
    this.shakeTimer = 0.28;
    this._refreshTileVisual(t);
    this._refreshNumbersAround(t.gx, t.gz);

    if (byPatron) {
      this.hp -= 1;
      this.score += 100;
      this.sootTimer = 1.6;
      this.cb.onEvent({ kind: "explosion", text: "БАБАХ! -1 HP", boom: true });
    } else if (reason === "chain") {
      this.score += 150;
      this.cb.onEvent({ kind: "chain_explosion", text: "ЦЕПНАЯ! +150", boom: true });
    } else if (reason === "drone") {
      this.score += 250;
      this.cb.onEvent({ kind: "drone_mine", text: "FPV -> МИНА! +250", boom: true });
    }

    for (const [dx, dz] of NEIGHBORS) {
      const nt = this.tiles.get(`${t.gx + dx},${t.gz + dz}`);
      if (nt && nt.hasMine && !nt.mineExploded && nt.primedTimer <= 0) {
        nt.primedTimer = 1.15;
        this._refreshTileVisual(nt);
      }
    }
  }

  _updatePrimedMines(dt) {
    const blinkMat = Math.floor(performance.now() / 120) % 2 === 0 ? this.materials.minePrimed : this.materials.mineWarn;
    const toBoom = [];
    for (const t of this.tiles.values()) {
      if (t.hasMine && !t.mineExploded && t.primedTimer > 0) {
        t.primedTimer -= dt;
        if (t.mineMesh) t.mineMesh.material = blinkMat;
        if (t.primedTimer <= 0) toBoom.push(t);
      }
    }
    for (const t of toBoom) {
      this._detonateMine(t, false, "chain");
      if (Math.hypot(this.px - t.gx, this.pz - t.gz) <= 1.35 && this.py < 0.45) {
        this.hp -= 1;
        this.sootTimer = 1.4;
        this.cb.onEvent({ kind: "explosion", text: "Волна! -1 HP", boom: true });
      }
      this.drones = this.drones.filter((d) => {
        if (Math.hypot(d.x - t.gx, d.z - t.gz) <= 1.6) {
          this.dronesDestroyed++;
          this.score += 200;
          this._spawnExplosionCubes(d.x, d.z);
          this.scene.remove(d.mesh);
          this.cb.onEvent({ kind: "drone_blast", text: "Дрон сбит волной! +200", boom: true });
          return false;
        }
        return true;
      });
    }
  }

  _updateDrones(dt) {
    this.droneSpawnTimer -= dt;
    if (this.droneSpawnTimer <= 0) {
      this.droneSpawnTimer = 10.5;
      const ang = Math.random() * Math.PI * 2;
      const d = {
        x: this.px + Math.cos(ang) * 12,
        y: 1.5,
        z: this.pz + Math.sin(ang) * 12,
        speed: 2.3,
        bob: 0,
        mesh: this._buildDroneMesh(),
      };
      this.scene.add(d.mesh);
      this.drones.push(d);
    }

    const alive = [];
    for (const d of this.drones) {
      d.bob += dt * 7;
      const dx = this.px - d.x;
      const dz = this.pz - d.z;
      const dist = Math.hypot(dx, dz) || 1;
      d.x += (dx / dist) * d.speed * dt;
      d.z += (dz / dist) * d.speed * dt;
      d.y = 1.35 + Math.sin(d.bob) * 0.16;
      d.mesh.position.set(d.x, d.y, d.z);
      d.mesh.rotation.y = Math.atan2(dx, dz);
      if (d.mesh.userData.rotors) {
        for (const r of d.mesh.userData.rotors) r.rotation.y += dt * 28;
      }

      const mt = this.getTile(Math.round(d.x), Math.round(d.z));
      if (mt.hasMine && !mt.mineExploded && Math.hypot(d.x - mt.gx, d.z - mt.gz) < 0.6) {
        this.dronesDestroyed++;
        this.scene.remove(d.mesh);
        this._detonateMine(mt, false, "drone");
        continue;
      }

      if (Math.hypot(this.px - d.x, this.pz - d.z) < 0.6 && this.py < 0.55) {
        this.hp -= 2;
        this.dronesDestroyed++;
        this.sootTimer = 1.8;
        this._spawnExplosionCubes(d.x, d.z);
        this.scene.remove(d.mesh);
        this.cb.onEvent({ kind: "drone_hit", text: "FPV-ДРОН! -2 HP", boom: true });
        continue;
      }

      alive.push(d);
    }
    this.drones = alive;
    this.cb.onDroneCount(this.status === "playing" ? this.drones.length : 0);
  }

  _spawnExplosionCubes(wx, wz) {
    const cols = [0xef4444, 0xf97316, 0xfacc15, 0x4b5563];
    for (let i = 0; i < 22; i++) {
      const m = new THREE.Mesh(
        this.geometries.particle,
        new THREE.MeshLambertMaterial({ color: cols[i % cols.length] })
      );
      m.position.set(wx, 0.35, wz);
      m.castShadow = true;
      this.scene.add(m);
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.0 + Math.random() * 5.0;
      this.particles.push({
        mesh: m,
        vx: Math.cos(ang) * spd,
        vy: 3.8 + Math.random() * 5.0,
        vz: Math.sin(ang) * spd,
        ttl: 0.55 + Math.random() * 0.4,
      });
    }
  }

  _updateParticles(dt) {
    this.particles = this.particles.filter((p) => {
      p.ttl -= dt;
      if (p.ttl <= 0) {
        this.scene.remove(p.mesh);
        return false;
      }
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += dt * 8;
      p.mesh.rotation.y += dt * 6;
      p.vy -= 15 * dt;
      if (p.mesh.position.y < 0.1) {
        p.mesh.position.y = 0.1;
        p.vy *= -0.4;
      }
      return true;
    });
  }

  _animateEntities(dt) {
    this.patronGroup.position.set(this.px, this.py, this.pz);
    this.patronGroup.rotation.y = this.patronYaw;

    const swing = Math.sin(this.walkPhase) * 0.45;
    this.patronLegs[0].rotation.x = swing;
    this.patronLegs[1].rotation.x = -swing;
    this.patronLegs[2].rotation.x = -swing;
    this.patronLegs[3].rotation.x = swing;
    this.patronTail.rotation.z = Math.sin(performance.now() * 0.012) * 0.35;

    const bodyMat = this.sootTimer > 0 ? this.materials.pSoot : this.materials.pWhite;
    this.patronBody.material = bodyMat;
    this.patronHead.material = bodyMat;

    if (this.beaconMesh.visible) {
      this.beaconMesh.rotation.y += dt * 3;
    }
  }

  _updateCamera(dt) {
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    const sx = this.shakeTimer > 0 ? (Math.random() - 0.5) * 0.35 : 0;
    const sy = this.shakeTimer > 0 ? (Math.random() - 0.5) * 0.25 : 0;

    const horiz = Math.cos(this.camPitch) * this.camDist;
    const vert = Math.sin(this.camPitch) * this.camDist;
    this.camera.position.set(
      this.px + Math.sin(this.camYaw) * horiz + sx,
      this.py + 0.8 + vert + sy,
      this.pz + Math.cos(this.camYaw) * horiz
    );
    this.camera.lookAt(this.px, this.py + 0.6, this.pz);

    this.sun.position.set(this.px + 12, 22, this.pz + 10);
    this.sun.target.position.set(this.px, 0, this.pz);
  }

  _emitHud() {
    const adj = this.activeMinesAdjacent(Math.round(this.px), Math.round(this.pz));
    this.cb.onHud({
      hp: this.hp,
      adj,
      mines: this.minesDefused,
      safeStreak: this.safeStreak,
      score: this.score,
      radarCd: this.radarCooldown,
    });
  }
}
