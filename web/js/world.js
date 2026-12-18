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
    this.scene.fog = new THREE.Fog(0x6ba3be, 28, 72);

    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 150);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x3f4d36, 0.78);
    this.scene.add(hemi);

    this.sun = new THREE.DirectionalLight(0xfffbeb, 1.05);
    this.sun.position.set(14, 24, 12);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.width = 1024;
    this.sun.shadow.mapSize.height = 1024;
    const d = 18;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.materials = this._createMaterials();
    this.geometries = {
      tile: new THREE.BoxGeometry(0.99, 0.5, 0.99),
      treeTrunk: new THREE.BoxGeometry(0.32, 1.3, 0.32),
      treeCrown1: new THREE.BoxGeometry(1.1, 0.8, 1.1),
      treeCrown2: new THREE.BoxGeometry(0.68, 0.52, 0.68),
      rock: new THREE.BoxGeometry(0.76, 0.55, 0.74),
      crate: new THREE.BoxGeometry(0.68, 0.62, 0.68),
      bone: new THREE.BoxGeometry(0.46, 0.16, 0.16),
      particle: new THREE.BoxGeometry(0.24, 0.24, 0.24),
    };

    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    this.patronGroup = this._buildPatronMesh();
    this.scene.add(this.patronGroup);

    // Мина в зубах у Патрона при переноске
    this.carriedLepestokMesh = this._buildLepestokMesh();
    this.carriedLepestokMesh.position.set(0, 0.62, 0.58);
    this.carriedLepestokMesh.scale.setScalar(0.8);
    this.carriedLepestokMesh.visible = false;
    this.patronGroup.add(this.carriedLepestokMesh);

    this.carriedAntiTankMesh = this._buildAntiTankMesh();
    this.carriedAntiTankMesh.position.set(0, 0.62, 0.60);
    this.carriedAntiTankMesh.scale.setScalar(0.65);
    this.carriedAntiTankMesh.visible = false;
    this.patronGroup.add(this.carriedAntiTankMesh);

    // Защитное поле РЭБ вокруг Патрона
    this.rebRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 1.35, 28),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide })
    );
    this.rebRingMesh.rotation.x = -Math.PI / 2;
    this.rebRingMesh.position.y = 0.06;
    this.rebRingMesh.visible = false;
    this.patronGroup.add(this.rebRingMesh);

    // Золотой щит Супер-бронежилета
    this.superVestMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.2, 24),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })
    );
    this.superVestMesh.rotation.x = -Math.PI / 2;
    this.superVestMesh.position.y = 0.08;
    this.superVestMesh.visible = false;
    this.patronGroup.add(this.superVestMesh);

    // Большой боевой FPV-дрон под Патроном
    this.megaDroneMount = this._buildMegaDroneMesh();
    this.megaDroneMount.position.set(0, -0.35, 0);
    this.megaDroneMount.visible = false;
    this.patronGroup.add(this.megaDroneMount);

    this.pressed = new Set();
    this.cameraMode = "third"; // "third" | "first"
    this.camYaw = 0.0;
    this.camPitch = 0.42;
    this.camDist = 7.5;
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
      road: new THREE.MeshLambertMaterial({ color: 0x5c5852 }),
      crater: new THREE.MeshLambertMaterial({ color: 0x332820 }),
      trunk: new THREE.MeshLambertMaterial({ color: 0x6e4726 }),
      leaves1: new THREE.MeshLambertMaterial({ color: 0x2f8539 }),
      leaves2: new THREE.MeshLambertMaterial({ color: 0x3ca347 }),
      rock: new THREE.MeshLambertMaterial({ color: 0x71787e }),
      crate: new THREE.MeshLambertMaterial({ color: 0xa8763e }),
      bone: new THREE.MeshLambertMaterial({ color: 0xfef3c7 }),
      lepestokWing: new THREE.MeshLambertMaterial({ color: 0x65a30d }),
      lepestokHighlight: new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
      lepestokFuse: new THREE.MeshLambertMaterial({ color: 0x3f6212 }),
      atBase: new THREE.MeshLambertMaterial({ color: 0x365314 }),
      atCap: new THREE.MeshLambertMaterial({ color: 0x991b1b }),
      pWhite: new THREE.MeshLambertMaterial({ color: 0xf8f6f0 }),
      pSoot: new THREE.MeshLambertMaterial({ color: 0x78716c }),
      pGinger: new THREE.MeshLambertMaterial({ color: 0xc8742e }),
      pVest: new THREE.MeshLambertMaterial({ color: 0x3e5434 }),
      pBlue: new THREE.MeshBasicMaterial({ color: 0x2563eb }),
      pYellow: new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
      pBlack: new THREE.MeshLambertMaterial({ color: 0x18181b }),
    };
  }

  _buildLepestokMesh() {
    const g = new THREE.Group();
    const w1 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.07, 0.18), this.materials.lepestokWing);
    w1.position.set(-0.14, 0.04, 0);
    w1.rotation.y = 0.25;
    w1.castShadow = true;
    const w2 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.16), this.materials.lepestokWing);
    w2.position.set(0.13, 0.04, 0.02);
    w2.rotation.y = -0.25;
    w2.castShadow = true;
    const fuse = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.10, 0.14), this.materials.lepestokFuse);
    fuse.position.set(0, 0.05, 0);
    g.add(w1, w2, fuse);
    g.userData.wings = [w1, w2];
    return g;
  }

  _buildAntiTankMesh() {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.14, 0.66), this.materials.atBase);
    base.position.y = 0.07;
    base.castShadow = true;
    base.receiveShadow = true;
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.42), this.materials.lepestokFuse);
    plate.position.y = 0.16;
    plate.castShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.16), this.materials.atCap);
    cap.position.y = 0.21;
    g.add(base, plate, cap);
    g.userData.wings = [base, plate];
    return g;
  }

  _buildUhilyantMesh() {
    const g = new THREE.Group();
    const hoodie = new THREE.MeshLambertMaterial({ color: 0x3b82f6 });
    const pants = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    const skin = new THREE.MeshLambertMaterial({ color: 0xfde68a });
    const add = (w, h, d, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      g.add(m);
      return m;
    };
    const l1 = add(0.16, 0.46, 0.16, pants, -0.11, 0.23, 0);
    const l2 = add(0.16, 0.46, 0.16, pants, 0.11, 0.23, 0);
    add(0.42, 0.50, 0.26, hoodie, 0, 0.70, 0);
    add(0.32, 0.32, 0.32, skin, 0, 1.12, 0);
    g.userData.legs = [l1, l2];
    return g;
  }

  _buildSarmatRemoteMesh() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.14, 0.44),
      new THREE.MeshLambertMaterial({ color: 0x1f2937 })
    );
    body.position.y = 0.14;
    const btn = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.08, 0.14),
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    );
    btn.position.set(0, 0.22, 0.05);
    const ant = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.45, 0.04),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 })
    );
    ant.position.set(0.1, 0.36, -0.15);
    g.add(body, btn, ant);
    return g;
  }

  _buildRebAntennaMesh() {
    const g = new THREE.Group();
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.14, 0.45),
      new THREE.MeshLambertMaterial({ color: 0x1e3a5f })
    );
    base.position.y = 0.07;
    const mast = new THREE.Mesh(
      new THREE.BoxGeometry(0.10, 0.95, 0.10),
      new THREE.MeshLambertMaterial({ color: 0x64748b })
    );
    mast.position.y = 0.55;
    const dish = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.34, 0.12),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    dish.position.set(0, 0.95, 0.08);
    dish.rotation.x = -0.35;
    g.add(base, mast, dish);
    return g;
  }

  _buildPickupBox(color1, color2) {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 0.38), new THREE.MeshLambertMaterial({ color: color1 }));
    b.position.y = 0.35;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.14, 0.40), new THREE.MeshBasicMaterial({ color: color2 }));
    stripe.position.y = 0.40;
    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 1.8, 0.14),
      new THREE.MeshBasicMaterial({ color: color2, transparent: true, opacity: 0.55 })
    );
    beam.position.y = 1.1;
    g.add(b, stripe, beam);
    return g;
  }

  _buildMegaDroneMesh() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.25, 1.5), new THREE.MeshLambertMaterial({ color: 0x1f2937 }));
    const gunL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.9), new THREE.MeshLambertMaterial({ color: 0x111827 }));
    gunL.position.set(-0.65, -0.1, 0.6);
    const gunR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.9), new THREE.MeshLambertMaterial({ color: 0x111827 }));
    gunR.position.set(0.65, -0.1, 0.6);
    const rotMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const rotors = [];
    for (const [rx, rz] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.04, 0.14), rotMat);
      r.position.set(rx, 0.18, rz);
      g.add(r);
      rotors.push(r);
    }
    g.add(body, gunL, gunR);
    g.userData.rotors = rotors;
    return g;
  }

  _buildEmoPatronMesh() {
    const g = new THREE.Group();
    const black = new THREE.MeshLambertMaterial({ color: 0x18181b });
    const pink = new THREE.MeshBasicMaterial({ color: 0xec4899 });
    const purple = new THREE.MeshLambertMaterial({ color: 0x581c87 });
    const add = (w, h, d, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      g.add(m);
      return m;
    };
    add(0.14, 0.30, 0.14, black, -0.15, 0.15, 0.18);
    add(0.14, 0.30, 0.14, black, 0.15, 0.15, 0.18);
    add(0.14, 0.30, 0.14, black, -0.15, 0.15, -0.18);
    add(0.14, 0.30, 0.14, black, 0.15, 0.15, -0.18);
    add(0.44, 0.32, 0.60, black, 0, 0.42, 0);
    add(0.48, 0.30, 0.36, purple, 0, 0.44, 0.02);
    add(0.38, 0.32, 0.34, black, 0, 0.70, 0.24);
    // Розовая чёлка эмо-готки и ошейник
    add(0.40, 0.16, 0.22, pink, 0.05, 0.82, 0.32);
    add(0.24, 0.10, 0.24, pink, 0, 0.56, 0.22);
    return g;
  }

  _buildBoomboxMesh() {
    const g = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.55, 0.45), new THREE.MeshLambertMaterial({ color: 0x111827 }));
    box.position.y = 0.28;
    const sp1 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.06), new THREE.MeshBasicMaterial({ color: 0xec4899 }));
    sp1.position.set(-0.24, 0.28, 0.24);
    const sp2 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.06), new THREE.MeshBasicMaterial({ color: 0xa855f7 }));
    sp2.position.set(0.24, 0.28, 0.24);
    g.add(box, sp1, sp2);
    return g;
  }

  _buildTitanMesh(isPutin) {
    const g = new THREE.Group();
    const suit = new THREE.MeshLambertMaterial({ color: isPutin ? 0x1e293b : 0x3f6212 });
    const skin = new THREE.MeshLambertMaterial({ color: 0xfde68a });
    const hair = new THREE.MeshLambertMaterial({ color: isPutin ? 0xd1d5db : 0x271911 });
    const eyeMat = new THREE.MeshBasicMaterial({ color: isPutin ? 0xef4444 : 0x38bdf8 });
    const add = (w, h, d, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      g.add(m);
      return m;
    };
    add(0.55, 1.5, 0.55, suit, -0.4, 0.75, 0);
    add(0.55, 1.5, 0.55, suit, 0.4, 0.75, 0);
    add(1.5, 1.6, 0.85, suit, 0, 2.3, 0);
    if (isPutin) add(0.24, 0.9, 0.08, new THREE.MeshBasicMaterial({ color: 0xdc2626 }), 0, 2.4, 0.45);
    const armL = add(0.42, 1.4, 0.42, suit, -1.05, 2.4, 0.1);
    const armR = add(0.42, 1.4, 0.42, suit, 1.05, 2.4, 0.1);
    add(0.95, 0.95, 0.95, skin, 0, 3.65, 0);
    add(0.96, 0.22, 0.96, hair, 0, 4.1, 0);
    if (!isPutin) add(0.75, 0.32, 0.15, hair, 0, 3.32, 0.44); // борода
    add(0.18, 0.14, 0.08, eyeMat, -0.22, 3.72, 0.48);
    add(0.18, 0.14, 0.08, eyeMat, 0.22, 3.72, 0.48);
    g.userData.armL = armL;
    g.userData.armR = armR;
    g.scale.setScalar(2.4);
    return g;
  }

  _buildTravisMesh() {
    // Гигантский Трэвис Скотт как в ивенте Fortnite (высота ~4.8 блока!)
    const g = new THREE.Group();
    const skin = new THREE.MeshLambertMaterial({ color: 0x6b4423 });
    const shirt = new THREE.MeshLambertMaterial({ color: 0x18181b });
    const pants = new THREE.MeshLambertMaterial({ color: 0x3f2e21 });
    const hair = new THREE.MeshLambertMaterial({ color: 0x271911 });
    const glow = new THREE.MeshBasicMaterial({ color: 0xa855f7 });
    const gold = new THREE.MeshBasicMaterial({ color: 0xfacc15 });

    const add = (w, h, d, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      g.add(m);
      return m;
    };

    // Ноги
    add(0.55, 1.5, 0.55, pants, -0.4, 0.75, 0);
    add(0.55, 1.5, 0.55, pants, 0.4, 0.75, 0);
    // Торс + золотая цепь
    add(1.5, 1.6, 0.85, shirt, 0, 2.3, 0);
    add(0.6, 0.35, 0.1, gold, 0, 2.75, 0.44);
    // Руки + микрофон
    const armL = add(0.42, 1.4, 0.42, skin, -1.05, 2.4, 0.2);
    const armR = add(0.42, 1.4, 0.42, skin, 1.05, 2.6, 0.35);
    add(0.14, 0.35, 0.14, glow, 1.05, 3.25, 0.55);
    // Голова, светящиеся глаза и дреды
    add(0.95, 0.95, 0.95, skin, 0, 3.65, 0);
    add(0.18, 0.14, 0.08, glow, -0.22, 3.72, 0.48);
    add(0.18, 0.14, 0.08, glow, 0.22, 3.72, 0.48);
    for (let i = -2; i <= 2; i++) {
      add(0.18, 0.75, 0.22, hair, i * 0.2, 3.85, -0.35);
    }

    // Неоновое кольцо сцены под ногами
    const stage = new THREE.Mesh(
      new THREE.RingGeometry(1.8, 2.4, 28),
      new THREE.MeshBasicMaterial({ color: 0xa855f7, side: THREE.DoubleSide })
    );
    stage.rotation.x = -Math.PI / 2;
    stage.position.y = 0.05;
    g.add(stage);

    g.userData.armL = armL;
    g.userData.armR = armR;
    return g;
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

    this.patronLegs = [
      box(0.14, 0.30, 0.14, this.materials.pWhite, -0.15, 0.15, 0.18),
      box(0.14, 0.30, 0.14, this.materials.pWhite, 0.15, 0.15, 0.18),
      box(0.14, 0.30, 0.14, this.materials.pWhite, -0.15, 0.15, -0.18),
      box(0.14, 0.30, 0.14, this.materials.pWhite, 0.15, 0.15, -0.18),
    ];

    this.patronBody = box(0.44, 0.32, 0.60, this.materials.pWhite, 0, 0.42, 0);
    box(0.48, 0.30, 0.36, this.materials.pVest, 0, 0.44, 0.02);
    box(0.04, 0.08, 0.10, this.materials.pBlue, 0.25, 0.48, 0.02);
    box(0.04, 0.08, 0.10, this.materials.pYellow, 0.25, 0.40, 0.02);
    this.patronTail = box(0.10, 0.24, 0.10, this.materials.pWhite, 0, 0.56, -0.34);

    this.patronHead = box(0.38, 0.32, 0.34, this.materials.pWhite, 0, 0.70, 0.24);
    box(0.40, 0.14, 0.28, this.materials.pGinger, 0, 0.80, 0.22);
    box(0.08, 0.20, 0.14, this.materials.pGinger, -0.22, 0.72, 0.22);
    box(0.08, 0.20, 0.14, this.materials.pGinger, 0.22, 0.72, 0.22);
    box(0.18, 0.14, 0.14, this.materials.pWhite, 0, 0.66, 0.44);
    box(0.08, 0.06, 0.06, this.materials.pBlack, 0, 0.69, 0.51);
    box(0.05, 0.06, 0.04, this.materials.pBlack, -0.11, 0.73, 0.41);
    box(0.05, 0.06, 0.04, this.materials.pBlack, 0.11, 0.73, 0.41);

    return g;
  }

  _buildTckVanMesh() {
    const g = new THREE.Group();
    const vanMat = new THREE.MeshLambertMaterial({ color: 0x3b4d36 });
    const cabMat = new THREE.MeshLambertMaterial({ color: 0x2d3b29 });
    const glassMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
    const wheelMat = new THREE.MeshLambertMaterial({ color: 0x18181b });
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0x3b82f6 });
    const textMat = new THREE.MeshBasicMaterial({ map: this._makeTckLabelTex() });

    const add = (w, h, d, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
      return m;
    };

    // Кузов бусика ТЦК
    add(1.35, 1.05, 2.5, vanMat, 0, 0.78, 0);
    // Кабина / лобовое стекло
    add(1.25, 0.45, 0.12, glassMat, 0, 0.98, 1.24);
    // Фары
    add(0.22, 0.14, 0.06, this.materials.pYellow, -0.45, 0.55, 1.26);
    add(0.22, 0.14, 0.06, this.materials.pYellow, 0.45, 0.55, 1.26);
    // Мигалка на крыше
    const beacon = add(0.32, 0.18, 0.24, beaconMat, 0, 1.38, 0.7);
    // Надпись ТЦК по бокам
    const side1 = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.45), textMat);
    side1.position.set(0.69, 0.85, -0.1);
    side1.rotation.y = Math.PI / 2;
    g.add(side1);
    const side2 = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.45), textMat);
    side2.position.set(-0.69, 0.85, -0.1);
    side2.rotation.y = -Math.PI / 2;
    g.add(side2);

    // Колёса
    add(0.24, 0.44, 0.44, wheelMat, -0.68, 0.22, 0.78);
    add(0.24, 0.44, 0.44, wheelMat, 0.68, 0.22, 0.78);
    add(0.24, 0.44, 0.44, wheelMat, -0.68, 0.22, -0.78);
    add(0.24, 0.44, 0.44, wheelMat, 0.68, 0.22, -0.78);

    g.userData.beacon = beacon;
    return g;
  }

  _makeTckLabelTex() {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 64;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#1f2937";
    ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = "#fde047";
    ctx.font = "bold 40px Consolas, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("ТЦК", 64, 34);
    return new THREE.CanvasTexture(c);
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
    if (this.drones) this.drones.forEach((d) => this.scene.remove(d.mesh));
    if (this.tckVans) this.tckVans.forEach((v) => this.scene.remove(v.mesh));
    if (this.uhilyanty) this.uhilyanty.forEach((u) => this.scene.remove(u.mesh));
    if (this.gradStrikes) this.gradStrikes.forEach((g) => {
      this.scene.remove(g.ring);
      this.scene.remove(g.rocket);
    });
    if (this.sarmatRemotes) this.sarmatRemotes.forEach((r) => this.scene.remove(r.mesh));
    if (this.rebAntennas) this.rebAntennas.forEach((a) => this.scene.remove(a.mesh));
    if (this.specialPickups) this.specialPickups.forEach((p) => this.scene.remove(p.mesh));
    if (this.bullets) this.bullets.forEach((b) => this.scene.remove(b.mesh));
    if (this.titanEffects) this.titanEffects.forEach((e) => this.scene.remove(e.mesh));
    if (this.titansEvent) {
      this.scene.remove(this.titansEvent.putin);
      if (this.titansEvent.zelensky) this.scene.remove(this.titansEvent.zelensky);
      if (this.titansEvent.redButtonSeq?.btnMesh) this.scene.remove(this.titansEvent.redButtonSeq.btnMesh);
    }
    if (this.partyEvent) {
      this.scene.remove(this.partyEvent.gf);
      this.scene.remove(this.partyEvent.boombox);
    }
    if (this.sarmatStrike) {
      this.scene.remove(this.sarmatStrike.ring);
      this.scene.remove(this.sarmatStrike.missile);
    }
    if (this.travisEvent) {
      this.scene.remove(this.travisEvent.mesh);
      if (this.travisEvent.tckBus) this.scene.remove(this.travisEvent.tckBus.mesh);
    }
    if (this.evacBeacon) {
      this.scene.remove(this.evacBeacon.group);
    }
    if (this.rescueEvent?.gfMesh) {
      this.scene.remove(this.rescueEvent.gfMesh);
    }
    if (this.particles) this.particles.forEach((p) => this.scene.remove(p.mesh));
    if (this.mines) this.mines.forEach((m) => this.scene.remove(m.mesh));

    this.seed = Math.floor(Math.random() * 999999) + 1;
    this.tiles = new Map();
    this.mines = [];
    this.tckVans = [];
    this.uhilyanty = [];
    this.drones = [];
    this.gradStrikes = [];
    this.sarmatRemotes = [];
    this.rebAntennas = [];
    this.specialPickups = [];
    this.bullets = [];
    this.titanEffects = [];
    this.sarmatStrike = null;
    this.travisEvent = null;
    this.titansEvent = null;
    this.partyEvent = null;
    this.inventory = { sarmat: 1, chapman: 1, superVest: 1, droneKey: 1, titans: 1, emoParty: 1 };
    this.rebTimer = 0;
    this.superVestTimer = 0;
    this.megaDroneTimer = 0;
    this.gunCooldown = 0;
    this.rebRingMesh.visible = false;
    this.superVestMesh.visible = false;
    this.megaDroneMount.visible = false;
    this.particles = [];

    this.px = 0;
    this.py = 0;
    this.pz = 0;
    this.vy = 0;
    this.patronYaw = 0;
    this.walkPhase = 0;
    this.sootTimer = 0;
    this.carriedMineKind = null;
    this.carriedLepestokMesh.visible = false;
    this.carriedAntiTankMesh.visible = false;

    this.hp = 5;
    this.maxHp = 5;
    this.score = 0;
    this.minesDefused = 0;
    this.tckBlown = 0;
    this.uhilyantyScore = 0;
    this.status = "playing";

    this.droneSpawnTimer = 9.0;
    this.tckSpawnTimer = 3.5;
    this.uhilyantSpawnTimer = 1.5;
    this.gradTimer = 18.0;
    this.sarmatAutoTimer = 50.0;
    this.biteCooldown = 0;
    this.uhilyantPhraseCooldown = 0;
    this.tckPhraseCooldown = 0;
    this.nextRescueScore = 2000;
    this.rescueEvent = null;
    this.evacBeacon = null;
    this.sector = 1;
    this._initSector(1);
    this.holdingDefuse = false;
    this.defuseProgress = 0;
    this.defuseTarget = null;
    this.shakeTimer = 0;
    this.highlightedMine = null;

    this._syncVisibleTiles(0, 0);
    this._spawnTckVan();
    this._spawnUhilyant();
    this._emitHud();
  }

  setCameraMode(mode) {
    this.cameraMode = mode;
    this.patronGroup.visible = mode === "third";
    this.cb.onCameraMode(mode);
  }

  toggleCameraMode() {
    this.setCameraMode(this.cameraMode === "third" ? "first" : "third");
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

    const isRoad = (Math.abs(gx % 12) === 0) || (Math.abs(gz % 12) === 0);
    const terrain = isRoad ? "road" : r1 < 0.22 ? "dirt" : "grass";

    let prop = "";
    let hasBone = false;

    if (dist > 3) {
      if (!isRoad && r2 < 0.055) {
        prop = r1 < 0.55 ? "tree" : r1 < 0.8 ? "rock" : "crate";
      } else if (r2 >= 0.055 && r2 < 0.070) {
        // Гораздо меньше лепестков (~1.5%)
        this._spawnMineEntity(gx + (r1 - 0.5) * 0.4, gz + (r2 - 0.5) * 0.4, "lepestok");
      } else if (r2 >= 0.070 && r2 < 0.082) {
        // Противотанковая мина ТМ-62 (~1.2%)
        this._spawnMineEntity(gx + (r1 - 0.5) * 0.3, gz + (r2 - 0.5) * 0.3, "antitank");
      } else if (r2 >= 0.082 && r2 < 0.0824) {
        // Очень редкий пульт запуска Сармата (~0.04%)
        const rm = this._buildSarmatRemoteMesh();
        rm.position.set(gx, 0, gz);
        this.scene.add(rm);
        this.sarmatRemotes.push({ x: gx, z: gz, mesh: rm, active: true });
      } else if (r2 >= 0.087 && r2 < 0.0878) {
        // Антенна РЭБ (~0.08%)
        const am = this._buildRebAntennaMesh();
        am.position.set(gx, 0, gz);
        this.scene.add(am);
        this.rebAntennas.push({ x: gx, z: gz, mesh: am, active: true });
      } else if (r2 >= 0.090 && r2 < 0.0910) {
        // Сбалансированный шанс спавна полезных предметов (~0.10%)
        const roll = hash2D(this.seed + 333, gx, gz);
        if (roll < 0.25) {
          this._spawnSpecialPickup(gx, gz, "chapman", 0x451a03, 0xf59e0b);
        } else if (roll < 0.50) {
          this._spawnSpecialPickup(gx, gz, "superVest", 0x365314, 0xfacc15);
        } else if (roll < 0.78) {
          this._spawnSpecialPickup(gx, gz, "droneKey", 0xfacc15, 0x38bdf8);
        } else if (roll < 0.90) {
          this._spawnSpecialPickup(gx, gz, "titans", 0x7e22ce, 0xef4444);
        } else {
          this._spawnSpecialPickup(gx, gz, "emoParty", 0xec4899, 0xa855f7);
        }
      } else if (r2 > 0.975) {
        hasBone = true;
      }
    }

    return {
      gx,
      gz,
      terrain,
      prop,
      hasBone,
      crater: false,
      group: null,
      groundMesh: null,
      boneMesh: null,
    };
  }

  _spawnSpecialPickup(gx, gz, kind, col1, col2) {
    const mesh = this._buildPickupBox(col1, col2);
    mesh.position.set(gx, 0, gz);
    this.scene.add(mesh);
    this.specialPickups.push({ x: gx, z: gz, kind, mesh, active: true });
  }

  _spawnMineEntity(x, z, kind = "lepestok", placedByPatron = false) {
    const mesh = kind === "antitank" ? this._buildAntiTankMesh() : this._buildLepestokMesh();
    mesh.scale.setScalar(kind === "antitank" ? 0.68 : 0.62);
    mesh.position.set(x, 0.0, z);
    mesh.rotation.y = Math.random() * Math.PI * 2;
    this.scene.add(mesh);
    const m = { x, z, kind, placedByPatron, mesh, active: true };
    this.mines.push(m);
    return m;
  }

  _syncVisibleTiles(cx, cz) {
    const R = 22;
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
      trunk.position.y = 0.65;
      trunk.castShadow = true;
      g.add(trunk);
      const c1 = new THREE.Mesh(this.geometries.treeCrown1, this.materials.leaves1);
      c1.position.y = 1.5;
      c1.castShadow = true;
      g.add(c1);
      const c2 = new THREE.Mesh(this.geometries.treeCrown2, this.materials.leaves2);
      c2.position.y = 2.08;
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
  }

  _pickGroundMat(t) {
    if (t.crater) return this.materials.crater;
    if (t.terrain === "road") return this.materials.road;
    if (t.terrain === "dirt") return this.materials.dirt;
    return (t.gx + t.gz) % 2 === 0 ? this.materials.grass1 : this.materials.grass2;
  }

  _bindInputs() {
    window.addEventListener("keydown", (e) => {
      this.pressed.add(e.code);
      if (!this.running) return;
      if (e.code === "Space") {
        e.preventDefault();
        this.jump();
      } else if (e.code === "KeyE") {
        this.holdingDefuse = true;
        if (!e.repeat) {
          if (!this._tryBiteUhilyant()) this._tryBiteTckVan();
        }
      } else if (e.code === "KeyG") {
        this.grabOrDropMine();
      } else if (e.code === "KeyT") {
        this.launchSarmatFromRemote();
      } else if (e.code === "KeyC") {
        this.useChapman();
      } else if (e.code === "KeyX") {
        this.useSuperVest();
      } else if (e.code === "KeyZ") {
        this.useMegaDrone();
      } else if (e.code === "KeyU") {
        this.useTitansBattle();
      } else if (e.code === "KeyP") {
        this.useEmoParty();
      } else if (e.code === "KeyN") {
        this.chokeParty();
      } else if (e.code === "KeyV") {
        this.toggleCameraMode();
      } else if (e.code === "ShiftLeft" || e.code === "ShiftRight") {
        e.preventDefault();
        this.togglePointerLock();
      } else if (e.code === "KeyB") {
        this.cb.onEvent({ kind: "bark", text: "ГАВ!" });
      } else if (e.code === "KeyR" && this.status === "lost") {
        this.resetWorld();
      }
    });
    window.addEventListener("keyup", (e) => {
      this.pressed.delete(e.code);
      if (e.code === "KeyE") this.holdingDefuse = false;
    });

    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    this.canvas.addEventListener("mousedown", (e) => {
      if (!this.running) return;
      if (e.button === 0) {
        this.holdingDefuse = true;
        if (!this._tryBiteUhilyant()) this._tryBiteTckVan();
        if (document.pointerLockElement !== this.canvas) {
          this.isDragging = true;
          this.lastMouse = { x: e.clientX, y: e.clientY };
        }
      } else if (e.button === 2) {
        this.grabOrDropMine();
      }
    });
    window.addEventListener("mouseup", (e) => {
      this.isDragging = false;
      if (e.button === 0) this.holdingDefuse = false;
    });
    window.addEventListener("mousemove", (e) => {
      if (!this.running) return;
      if (document.pointerLockElement === this.canvas) {
        this.camYaw -= e.movementX * 0.0045;
        this.camPitch = Math.max(-0.45, Math.min(1.05, this.camPitch + e.movementY * 0.0035));
      } else if (this.isDragging) {
        const dx = e.clientX - this.lastMouse.x;
        const dy = e.clientY - this.lastMouse.y;
        this.lastMouse = { x: e.clientX, y: e.clientY };
        this.camYaw -= dx * 0.006;
        this.camPitch = Math.max(-0.45, Math.min(1.05, this.camPitch + dy * 0.004));
      }
    });
    this.canvas.addEventListener("dblclick", () => {
      if (this.running && this.canvas.requestPointerLock) {
        this.canvas.requestPointerLock();
      }
    });
    this.canvas.addEventListener("wheel", (e) => {
      if (!this.running || this.cameraMode === "first") return;
      this.camDist = Math.max(4.0, Math.min(13.0, this.camDist + e.deltaY * 0.006));
    }, { passive: true });

    window.addEventListener("resize", () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  togglePointerLock() {
    if (!this.running) return;
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock();
    } else if (this.canvas.requestPointerLock) {
      this.canvas.requestPointerLock();
    }
  }

  jump() {
    if (this.status !== "playing" || this.py > 0.02) return;
    this.vy = 6.5;
  }

  _findNearestMine(maxDist = 2.4) {
    let best = null;
    let bestD = maxDist;
    for (const m of this.mines) {
      if (!m.active) continue;
      const d = Math.hypot(m.x - this.px, m.z - this.pz);
      if (d < bestD) {
        bestD = d;
        best = m;
      }
    }
    return best;
  }

  _findNearestTckVan(maxDist = 2.7) {
    let best = null;
    let bestD = maxDist;
    for (const v of this.tckVans) {
      const d = Math.hypot(v.x - this.px, v.z - this.pz);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  _tryBiteTckVan() {
    if (this.status !== "playing" || this.biteCooldown > 0) return false;
    const v = this._findNearestTckVan(2.7);
    if (!v) return false;
    this.biteCooldown = 1.6;
    v.tireBites = (v.tireBites || 0) + 1;
    if (v.tireBites === 1) {
      v.speedMult = 0.6;
      this.cb.onEvent({ kind: "bark", text: "ПРОКУСИЛ ШИНУ ТЦК (1/3)! БУСИК ЗАМЕДЛЕН!" });
    } else if (v.tireBites === 2) {
      v.speedMult = 0.28;
      this.cb.onEvent({ kind: "bark", text: "ПРОКУСИЛ ВТОРУЮ ШИНУ (2/3)! ЕЛЕ ПОЛЗЁТ!" });
    } else {
      v.speedMult = 0;
      this.cb.onEvent({ kind: "bark", text: "ШИНЫ В ХЛАМ (3/3)! БУСИК ТЦК ВСТАЛ НА МЕСТЕ!" });
    }
    return true;
  }

  _findNearestUhilyant(maxDist = 2.4) {
    let best = null;
    let bestD = maxDist;
    for (const u of this.uhilyanty) {
      const d = Math.hypot(u.x - this.px, u.z - this.pz);
      if (d < bestD) {
        bestD = d;
        best = u;
      }
    }
    return best;
  }

  _tryUhilyantPhrase(text = "") {
    if (this.uhilyantPhraseCooldown > 0) return false;
    this.uhilyantPhraseCooldown = 3.0 + Math.random() * 2.0;
    this.cb.onEvent({ kind: "uhilyant_phrase", text });
    return true;
  }

  _tryBiteUhilyant() {
    if (this.status !== "playing" || this.biteCooldown > 0) return false;
    const u = this._findNearestUhilyant(2.5);
    if (!u || u.downed) return false;

    this.biteCooldown = 3.0; // КД укусов 3 секунды!
    u.bites += 1;
    const dx = u.x - this.px;
    const dz = u.z - this.pz;
    u.yaw = Math.atan2(dx, dz);

    if (u.bites >= 5) {
      u.downed = true;
      u.mesh.rotation.x = Math.PI / 2;
      u.mesh.position.y = 0.22;
      this.score += 300;
      this.uhilyantyScore++;
      if (!u.countedForSector) {
        u.countedForSector = true;
        this.sectorProgress.uhilyanty++;
      }
      const memes = ["КОЧ-КОЧ ГОЛДА!!", "ТАНЦУЙ ПАНТЕРА!!", "УБЕРИ ТЕЛЕФОН!!"];
      const phrase = memes[Math.floor(Math.random() * memes.length)];
      this.cb.onEvent({ kind: "bark", text: `${phrase} — ТЦК УЖЕ ЕДУТ! +300` });
      this._tryUhilyantPhrase();
      // За ухилянтом после 5-го укуса специально выезжает ТЦК!
      this._spawnTckForUhilyant(u);
    } else if (u.bites >= 3) {
      u.panicTimer = 4.0;
      this.score += 120;
      this.uhilyantyScore++;
      const memes = ["КОЧ-КОЧ ГОЛДА!!", "ТАНЦУЙ ПАНТЕРА!!", "УБЕРИ ТЕЛЕФОН!!"];
      const phrase = memes[Math.floor(Math.random() * memes.length)];
      this.cb.onEvent({ kind: "bark", text: `${phrase} (${u.bites}/5) +120` });
      this._tryUhilyantPhrase();
    } else {
      u.panicTimer = 2.0;
      this.score += 80;
      this.uhilyantyScore++;
      this.cb.onEvent({ kind: "bark", text: `КУСЬ УХИЛЯНТА (${u.bites}/5)! +80` });
      this._tryUhilyantPhrase();
    }
    return true;
  }

  _completeDefuse(m) {
    if (!m || !m.active) return;
    m.active = false;
    this.scene.remove(m.mesh);
    this.minesDefused++;
    this.sectorProgress.mines++;
    const pts = m.kind === "antitank" ? 150 : 100;
    this.score += pts;
    const name = m.kind === "antitank" ? "ПРОТИВОТАНКОВАЯ" : "ЛЕПЕСТОК";
    this.cb.onEvent({ kind: "bark", text: `${name} ОБЕЗВРЕЖЕН! +${pts}` });
  }

  grabOrDropMine() {
    if (this.status !== "playing") return;
    if (this.carriedMineKind) {
      const fx = -Math.sin(this.camYaw);
      const fz = -Math.cos(this.camYaw);
      const dropX = this.px + fx * 0.9;
      const dropZ = this.pz + fz * 0.9;
      this.carriedMineKind = null;
      this.carriedLepestokMesh.visible = false;
      this.carriedAntiTankMesh.visible = false;
      const thrown = this._spawnMineEntity(dropX, dropZ, "lepestok", true);
      if (thrown) {
        thrown.vx = fx * 11.5;
        thrown.vz = fz * 11.5;
        thrown.slideTimer = 0.42;
      }
      this.cb.onEvent({ kind: "bark", text: "ВЫПЛЮНУЛ ЛЕПЕСТОК ВПЕРЁД!" });
      return;
    }

    const m = this._findNearestMine(2.5);
    if (!m) return;
    if (m.kind === "antitank") {
      // Толкаем тяжёлую ПТ-мину лапами вперёд на дорогу!
      const fx = -Math.sin(this.camYaw);
      const fz = -Math.cos(this.camYaw);
      m.placedByPatron = true;
      m.vx = fx * 9.5;
      m.vz = fz * 9.5;
      m.slideTimer = 0.45;
      this.cb.onEvent({ kind: "bark", text: "ПИНАЕМ ПТ-МИНУ НА ДОРОГУ!" });
      return;
    }
    m.active = false;
    this.scene.remove(m.mesh);
    this.carriedMineKind = "lepestok";
    this.carriedLepestokMesh.visible = true;
    this.cb.onEvent({ kind: "bark", text: "НЕСЁМ ЛЕПЕСТОК В ЗУБАХ!" });
  }

  _spawnTckVan() {
    if (this.tckVans.length >= 4) return;
    const roadSnap = (v) => Math.round(v / 12) * 12;
    const onXRoad = Math.random() < 0.5;
    const sx = onXRoad ? roadSnap(this.px + (Math.random() < 0.5 ? 12 : -12)) : this.px + (Math.random() - 0.5) * 20;
    const sz = !onXRoad ? roadSnap(this.pz + (Math.random() < 0.5 ? 12 : -12)) : this.pz + (Math.random() - 0.5) * 20;
    const dir = onXRoad ? (Math.random() < 0.5 ? 0 : Math.PI) : (Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2);

    // Не спавнить бусик прямо на ПТ-мине
    for (const m of this.mines) {
      if (m.active && m.kind === "antitank" && Math.hypot(m.x - sx, m.z - sz) < 3.5) {
        m.active = false;
        this.scene.remove(m.mesh);
      }
    }

    const mesh = this._buildTckVanMesh();
    mesh.position.set(sx, 0, sz);
    mesh.rotation.y = dir;
    this.scene.add(mesh);
    this.tckVans.push({
      x: sx,
      z: sz,
      yaw: dir,
      speed: 3.4 + Math.random() * 1.2,
      turnTimer: 3.0 + Math.random() * 3.0,
      hp: 2,
      maxHp: 2,
      isKidnapper: false,
      mesh,
    });
  }

  _damageTckVan(v, dmg, reasonText, pts = 500, soundKind = "combo") {
    if (!v || !this.tckVans.includes(v)) return false;
    v.hp -= dmg;
    if (v.hp > 0) {
      this._spawnExplosionCubes(v.x, v.z, 12);
      this.cb.onEvent({
        kind: "explosion",
        text: `${reasonText} (${v.hp.toFixed(1)}/${v.maxHp} HP)`,
        boomPos: { x: v.x, y: 0.7, z: v.z },
      });
      return false;
    }

    this.tckBlown++;
    this.sectorProgress.tck++;
    this.score += pts;
    this._spawnExplosionCubes(v.x, v.z, 32);
    this.scene.remove(v.mesh);
    const idx = this.tckVans.indexOf(v);
    if (idx !== -1) this.tckVans.splice(idx, 1);

    if (v.isKidnapper && this.rescueEvent) {
      this._completeGryaznulkaRescue(v.x, v.z);
    } else {
      this.cb.onEvent({
        kind: soundKind,
        text: `${reasonText} +${pts}`,
        boomPos: { x: v.x, y: 0.9, z: v.z },
      });
    }
    return true;
  }

  update(dt) {
    if (!this.running) {
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.status === "playing") {
      if (this.sootTimer > 0) this.sootTimer = Math.max(0, this.sootTimer - dt);
      if (this.biteCooldown > 0) this.biteCooldown = Math.max(0, this.biteCooldown - dt);
      if (this.gunCooldown > 0) this.gunCooldown = Math.max(0, this.gunCooldown - dt);
      if (this.rebTimer > 0) {
        this.rebTimer = Math.max(0, this.rebTimer - dt);
        this.rebRingMesh.visible = true;
        this.rebRingMesh.rotation.z += dt * 3.0;
      } else {
        this.rebRingMesh.visible = false;
      }
      if (this.superVestTimer > 0) {
        this.superVestTimer = Math.max(0, this.superVestTimer - dt);
        this.superVestMesh.visible = true;
        this.superVestMesh.rotation.z -= dt * 4.0;
      } else {
        this.superVestMesh.visible = false;
      }
      if (this.megaDroneTimer > 0) {
        this.megaDroneTimer = Math.max(0, this.megaDroneTimer - dt);
        this.megaDroneMount.visible = true;
        this.py = 2.6;
        this.vy = 0;
        if (this.megaDroneMount.userData.rotors) {
          for (const r of this.megaDroneMount.userData.rotors) r.rotation.y += dt * 32;
        }
        if (this.holdingDefuse && this.gunCooldown <= 0) {
          this.fireMegaDroneGun();
        }
        if (this.megaDroneTimer <= 0) {
          this.megaDroneMount.visible = false;
          this.cb.onEvent({ kind: "bark", text: "ТОПЛИВО БОЛЬШОГО ДРОНА КОНЧИЛОСЬ!" });
        }
      } else {
        this.megaDroneMount.visible = false;
      }

      const turn = (this.pressed.has("KeyE") ? 0 : 0) +
                   (this.pressed.has("ArrowRight") ? 1 : 0) -
                   (this.pressed.has("ArrowLeft") ? 1 : 0);
      this.camYaw -= turn * 2.4 * dt;

      const fwd = (this.pressed.has("KeyW") || this.pressed.has("ArrowUp") ? 1 : 0) -
                  (this.pressed.has("KeyS") || this.pressed.has("ArrowDown") ? 1 : 0);
      const strafe = (this.pressed.has("KeyD") ? 1 : 0) - (this.pressed.has("KeyA") ? 1 : 0);

      if (fwd !== 0 || strafe !== 0) {
        const sinY = Math.sin(this.camYaw);
        const cosY = Math.cos(this.camYaw);
        let wx = -fwd * sinY + strafe * cosY;
        let wz = -fwd * cosY - strafe * sinY;
        const mag = Math.hypot(wx, wz) || 1;
        wx /= mag;
        wz /= mag;
        const speed = 5.4;

        const nx = this.px + wx * (this.megaDroneTimer > 0 ? 9.5 : speed) * dt;
        const nz = this.pz + wz * (this.megaDroneTimer > 0 ? 9.5 : speed) * dt;
        if (this.megaDroneTimer > 0 || !this.getTile(Math.round(nx), Math.round(this.pz)).prop) this.px = nx;
        if (this.megaDroneTimer > 0 || !this.getTile(Math.round(this.px), Math.round(nz)).prop) this.pz = nz;

        this.patronYaw = Math.atan2(wx, wz);
        this.walkPhase += dt * 16.0;
      }

      if (this.megaDroneTimer <= 0 && (this.py > 0 || this.vy !== 0)) {
        this.py += this.vy * dt;
        this.vy -= 18.0 * dt;
        if (this.py <= 0) {
          this.py = 0;
          this.vy = 0;
        }
      }

      // Движение пнутых ПТ-мин по земле
      for (const m of this.mines) {
        if (m.active && m.slideTimer > 0) {
          m.slideTimer = Math.max(0, m.slideTimer - dt);
          const nx = m.x + m.vx * dt;
          const nz = m.z + m.vz * dt;
          if (!this.getTile(Math.round(nx), Math.round(nz)).prop) {
            m.x = nx;
            m.z = nz;
          } else {
            m.slideTimer = 0;
          }
          m.mesh.position.set(m.x, m.slideTimer > 0 ? 0.05 + Math.sin(m.slideTimer * 18) * 0.08 : 0, m.z);
        }
      }

      this._syncVisibleTiles(Math.round(this.px), Math.round(this.pz));
      this._checkPickupsAndMines();
      this._updateTckVans(dt);
      this._updateUhilyanty(dt);
      this._updateDrones(dt);
      this._updateGradBarrage(dt);
      this._updateSarmatAndTravis(dt);
      this._updateBullets(dt);
      this._updateTitansAndParty(dt);
      this._updateRescueGryaznulka(dt);
      this._updateSectorAndEvac(dt);

      // Подсветка ближайшей мины (лепесток или ПТ-мина) и задержка разминирования
      const near = this._findNearestMine(2.5);
      if (this.highlightedMine && this.highlightedMine !== near) {
        const prev = this.highlightedMine;
        prev.mesh.userData.wings[0].material = prev.kind === "antitank" ? this.materials.atBase : this.materials.lepestokWing;
        prev.mesh.userData.wings[1].material = prev.kind === "antitank" ? this.materials.lepestokFuse : this.materials.lepestokWing;
      }
      if (near) {
        near.mesh.userData.wings.forEach((w) => (w.material = this.materials.lepestokHighlight));
      }
      this.highlightedMine = near;

      if (near && this.holdingDefuse) {
        if (this.defuseTarget !== near) {
          this.defuseTarget = near;
          this.defuseProgress = 0;
        }
        this.defuseProgress += dt * 0.95; // ~1.05 сек удержания
        if (this.defuseProgress >= 1.0) {
          this._completeDefuse(near);
          this.defuseProgress = 0;
          this.defuseTarget = null;
          this.holdingDefuse = false;
        }
      } else {
        this.defuseProgress = 0;
        this.defuseTarget = null;
      }

      if (this.hp <= 0) {
        this.hp = 0;
        this.status = "lost";
        this.cb.onEvent({ kind: "lose", text: "ЖИЛЕТ ПРОБИТ!" });
        this.cb.onGameOver({
          score: this.score,
          mines: this.minesDefused,
          tck: this.tckBlown,
        });
      }
    }

    this._updateParticles(dt);
    this._animateEntities(dt);
    this._updateCamera(dt);
    this._emitHud();
    this.renderer.render(this.scene, this.camera);
  }

  _checkPickupsAndMines() {
    // Во время полёта на большом дроне Патрон высоко в воздухе и не подбирает предметы с земли
    if (this.megaDroneTimer > 0) return;

    // Косточка под лапами
    const t = this.getTile(Math.round(this.px), Math.round(this.pz));
    if (t.hasBone) {
      t.hasBone = false;
      if (t.boneMesh && t.group) {
        t.group.remove(t.boneMesh);
        t.boneMesh = null;
      }
      this.score += 50;
      if (this.hp < this.maxHp) {
        this.hp += 1;
        this.cb.onEvent({ kind: "bone", text: "+1 HP Косточка!" });
      } else {
        this.score += 50;
        this.cb.onEvent({ kind: "bone", text: "+100 Очков!" });
      }
    }

    // Пульт Сармата на земле (копится в счётчик!)
    for (const r of this.sarmatRemotes) {
      if (!r.active) continue;
      r.mesh.rotation.y += 0.05;
      if (Math.hypot(r.x - this.px, r.z - this.pz) < 0.95) {
        r.active = false;
        this.scene.remove(r.mesh);
        this.inventory.sarmat = (this.inventory.sarmat || 0) + 1;
        this.cb.onEvent({ kind: "bark", text: "ПУЛЬТ САРМАТА ПОДОБРАН! [T] — ЗАПУСК!" });
      }
    }

    // Антенна РЭБ на земле (защита на 60 сек от всех FPV-дронов)
    for (const a of this.rebAntennas) {
      if (!a.active) continue;
      a.mesh.rotation.y += 0.03;
      if (Math.hypot(a.x - this.px, a.z - this.pz) < 0.95) {
        a.active = false;
        this.scene.remove(a.mesh);
        this.rebTimer = 60.0;
        this.score += 100;
        this.cb.onEvent({ kind: "bark", text: "АНТЕННА РЭБ АКТИВНА: 60с ОТ FPV! +100" });
      }
    }

    // Расходники в инвентаре (активируются только по кнопке!)
    for (const p of this.specialPickups) {
      if (!p.active) continue;
      p.mesh.rotation.y += 0.04;
      if (Math.hypot(p.x - this.px, p.z - this.pz) < 0.95) {
        p.active = false;
        this.scene.remove(p.mesh);
        this.inventory[p.kind] = (this.inventory[p.kind] || 0) + 1;
        const labels = {
          chapman: "ПАЧКА ШОКОЛАДНОГО ЧАПМАНА! [C] — ПОКУРИТЬ (+1 HP)",
          superVest: "СУПЕР БРОНЕЖИЛЕТ! [X] — АКТИВИРОВАТЬ (5с)",
          droneKey: "КЛЮЧ ОТ БОЛЬШОГО FPV! [Z] — ПОЛЕТАТЬ (30с)",
          titans: "БИТВА ТИТАНОВ! [U] — ПРИЗВАТЬ ЗЕЛЕНСКОГО И ПУТИНА",
          emoParty: "ГРЯЗНУЛЬКА + МЭДКИД ДИНАСТИЯ! [P] — ТУСА",
        };
        this.cb.onEvent({ kind: "bark", text: labels[p.kind] || "ПРЕДМЕТ ПОДОБРАН!" });
      }
    }

    // Неосторожный наезд прямо на ЛЕПЕСТОК (< 0.48 блока). На ПТ-мину Патрон слишком лёгкий!
    if (this.py < 0.35) {
      for (const m of this.mines) {
        if (!m.active || m.kind !== "lepestok") continue;
        if (Math.hypot(m.x - this.px, m.z - this.pz) < 0.48) {
          this._explodeMine(m, "explosion", "НАСТУПИЛ НА ЛЕПЕСТОК! -1 HP");
          this.hp -= 1;
          this.sootTimer = 1.5;
          break;
        }
      }
    }
  }

  _explodeMine(m, soundKind, label) {
    m.active = false;
    this.scene.remove(m.mesh);
    const t = this.getTile(Math.round(m.x), Math.round(m.z));
    t.crater = true;
    if (t.groundMesh) t.groundMesh.material = this.materials.crater;
    this._spawnExplosionCubes(m.x, m.z, 20);
    this.shakeTimer = 0.28;
    this.cb.onEvent({ kind: soundKind, text: label, boomPos: { x: m.x, y: 0.4, z: m.z } });
  }

  _updateTckVans(dt) {
    if (this.tckPhraseCooldown > 0) {
      this.tckPhraseCooldown = Math.max(0, this.tckPhraseCooldown - dt);
    }
    this.tckSpawnTimer -= dt;
    if (this.tckSpawnTimer <= 0) {
      this.tckSpawnTimer = 7.0;
      this._spawnTckVan();
    }

    const alive = [];
    for (const v of this.tckVans) {
      if (this.partyEvent) {
        // Во время тусовки под Династию ТЦК жёстко флексит и не атакует!
        v.mesh.position.y = Math.abs(Math.sin(performance.now() * 0.014)) * 0.45;
        v.mesh.rotation.y += dt * 4.0;
        alive.push(v);
        continue;
      }
      v.mesh.position.y = 0;

      const sMult = v.speedMult ?? 1.0;
      if (v.isKidnapper) {
        // Конвой с Грязнулькой уходит прочь от Патрона!
        const dx = v.x - this.px;
        const dz = v.z - this.pz;
        v.yaw = Math.atan2(dx, dz);
        v.x += Math.sin(v.yaw) * v.speed * sMult * dt;
        v.z += Math.cos(v.yaw) * v.speed * sMult * dt;
      } else if (v.targetUhilyant && this.uhilyanty.includes(v.targetUhilyant)) {
        const u = v.targetUhilyant;
        const dx = u.x - v.x;
        const dz = u.z - v.z;
        if (Math.hypot(dx, dz) > 0.5) {
          v.yaw = Math.atan2(dx, dz);
          v.x += Math.sin(v.yaw) * 8.5 * sMult * dt;
          v.z += Math.cos(v.yaw) * 8.5 * sMult * dt;
        }
      } else {
        v.targetUhilyant = null;
        v.turnTimer -= dt;
        if (v.turnTimer <= 0) {
          v.turnTimer = 3.0 + Math.random() * 3.5;
          v.yaw += (Math.random() < 0.5 ? 1 : -1) * (Math.PI / 2);
        }
        v.x += Math.sin(v.yaw) * v.speed * sMult * dt;
        v.z += Math.cos(v.yaw) * v.speed * sMult * dt;
      }
      v.mesh.position.set(v.x, 0, v.z);
      v.mesh.rotation.y = v.yaw;

      if (v.mesh.userData.beacon) {
        v.mesh.userData.beacon.material.color.setHex(
          Math.floor(performance.now() / 160) % 2 === 0 ? 0x3b82f6 : 0xef4444
        );
      }

      // Машина ТЦК взрывается от ПТ-мины (сразу) или лепестка из зубов (-1 HP, пол-хп)
      let blown = false;
      for (const m of this.mines) {
        if (!m.active || !m.placedByPatron) continue;
        if (Math.hypot(m.x - v.x, m.z - v.z) < 1.35) {
          m.active = false;
          this.scene.remove(m.mesh);
          if (m.kind === "antitank") {
            blown = this._damageTckVan(v, 2, "ПТ-МИНА РАЗНЕСЛА ТЦК!", 500, "combo");
          } else {
            blown = this._damageTckVan(v, 1, "ЛЕПЕСТОК ПОДБИЛ ТЦК!", 500, "explosion");
          }
          break;
        }
      }
      if (blown) continue;

      // Проезжает рядом с Патроном (~3+ блока)
      if (this.tckPhraseCooldown <= 0 && Math.hypot(this.px - v.x, this.pz - v.z) <= 3.5) {
        this.tckPhraseCooldown = 4.5;
        this.cb.onEvent({ kind: "tck_drive", text: "" });
      }

      // Сбила Патрона
      if (Math.hypot(this.px - v.x, this.pz - v.z) < 1.15 && this.py < 0.8) {
        this.hp -= 1;
        this.sootTimer = 1.2;
        const dx = this.px - v.x;
        const dz = this.pz - v.z;
        const d = Math.hypot(dx, dz) || 1;
        this.px += (dx / d) * 1.8;
        this.pz += (dz / d) * 1.8;
        this.cb.onEvent({ kind: "explosion", text: "СБИЛ БУСИК ТЦК! -1 HP", boom: false });
      }

      // Удаляем слишком далёкие машины
      if (Math.hypot(v.x - this.px, v.z - this.pz) > 36) {
        this.scene.remove(v.mesh);
        continue;
      }
      alive.push(v);
    }
    this.tckVans = alive;
  }

  _spawnUhilyant() {
    if (this.uhilyanty.length >= 5) return;
    const ang = Math.random() * Math.PI * 2;
    const dist = 9 + Math.random() * 7;
    const sx = this.px + Math.cos(ang) * dist;
    const sz = this.pz + Math.sin(ang) * dist;
    const mesh = this._buildUhilyantMesh();
    mesh.position.set(sx, 0, sz);
    this.scene.add(mesh);
    this.uhilyanty.push({
      x: sx,
      z: sz,
      yaw: Math.random() * Math.PI * 2,
      walkPhase: 0,
      panicTimer: 0,
      bites: 0,
      downed: false,
      mesh,
    });
  }

  _updateUhilyanty(dt) {
    if (this.uhilyantPhraseCooldown > 0) {
      this.uhilyantPhraseCooldown = Math.max(0, this.uhilyantPhraseCooldown - dt);
    }
    this.uhilyantSpawnTimer -= dt;
    if (this.uhilyantSpawnTimer <= 0) {
      this.uhilyantSpawnTimer = 5.0;
      this._spawnUhilyant();
    }

    const alive = [];
    for (const u of this.uhilyanty) {
      const dp = Math.hypot(u.x - this.px, u.z - this.pz);

      if (this.partyEvent) {
        // Все ухилянты флексят под Мэдкид Династия!
        u.mesh.position.y = Math.abs(Math.sin(performance.now() * 0.015)) * 0.5;
        u.mesh.rotation.y += dt * 6.0;
        alive.push(u);
        continue;
      }

      if (u.downed) {
        // Лежит на земле и крутится после 5-го укуса!
        u.mesh.rotation.z += dt * 12.0;
      } else {
        if (dp < 3.5) {
          this._tryUhilyantPhrase();
        }
        if (u.panicTimer > 0) u.panicTimer = Math.max(0, u.panicTimer - dt);

        let spd = 1.6;
        if (u.bites >= 3 && u.panicTimer > 0) {
          // После 3-го укуса несётся со всех ног!
          u.yaw = Math.atan2(u.x - this.px, u.z - this.pz);
          spd = 6.2;
        } else if (dp < 5.5 || u.panicTimer > 0) {
          u.yaw = Math.atan2(u.x - this.px, u.z - this.pz);
          spd = u.panicTimer > 0 ? 4.0 : 3.0;
        } else if (Math.random() < 0.02) {
          u.yaw += (Math.random() - 0.5) * 1.8;
        }

        const nx = u.x + Math.sin(u.yaw) * spd * dt;
        const nz = u.z + Math.cos(u.yaw) * spd * dt;
        if (!this.getTile(Math.round(nx), Math.round(nz)).prop) {
          u.x = nx;
          u.z = nz;
        } else {
          u.yaw += Math.PI * 0.6;
        }

        u.walkPhase += dt * spd * 4.5;
        u.mesh.position.set(u.x, 0, u.z);
        u.mesh.rotation.y = u.yaw;
        if (u.mesh.userData.legs) {
          const sw = Math.sin(u.walkPhase) * 0.5;
          u.mesh.userData.legs[0].rotation.x = sw;
          u.mesh.userData.legs[1].rotation.x = -sw;
        }
      }

      // Ухилянт взрывается ТОЛЬКО на минах, которые Патрон подержал в зубах!
      let hitMine = false;
      for (const m of this.mines) {
        if (!m.active || !m.placedByPatron) continue;
        if (Math.hypot(u.x - m.x, u.z - m.z) < 0.65) {
          hitMine = true;
          this.score += 400;
          this.uhilyantyScore++;
          if (!u.countedForSector) {
            u.countedForSector = true;
            this.sectorProgress.uhilyanty++;
          }
          this.scene.remove(u.mesh);
          this._explodeMine(m, "explosion", "УХИЛЯНТ ПОДОРВАЛСЯ НА ТВОЕЙ МИНЕ! +400");
          break;
        }
      }
      if (hitMine) continue;

      // Сдача ухилянта ТЦКшникам!
      let caught = false;
      for (const v of this.tckVans) {
        if (Math.hypot(u.x - v.x, u.z - v.z) < 2.2) {
          caught = true;
          v.targetUhilyant = null; // Сбросить цель, чтобы бусик не крутился на месте!
          this.score += 350;
          this.uhilyantyScore++;
          if (!u.countedForSector) {
            u.countedForSector = true;
            this.sectorProgress.uhilyanty++;
          }
          this.scene.remove(u.mesh);
          this.cb.onEvent({ kind: "bark", text: "УХИЛЯНТ СДАН В ТЦК! +350" });
          break;
        }
      }
      if (caught) continue;

      if (dp > 34) {
        this.scene.remove(u.mesh);
        continue;
      }
      alive.push(u);
    }
    this.uhilyanty = alive;
  }

  _updateDrones(dt) {
    this.droneSpawnTimer -= dt;
    if (this.droneSpawnTimer <= 0) {
      this.droneSpawnTimer = 10.0;
      const ang = Math.random() * Math.PI * 2;
      const d = {
        x: this.px + Math.cos(ang) * 14,
        y: 1.5,
        z: this.pz + Math.sin(ang) * 14,
        speed: 3.1,
        bob: 0,
        life: 16.0,
        mesh: this._buildDroneMesh(),
      };
      this.scene.add(d.mesh);
      this.drones.push(d);
    }

    const alive = [];
    for (const d of this.drones) {
      if (this.partyEvent) {
        // Во время тусовки дроны просто висят и флексят!
        d.mesh.rotation.y += dt * 8;
        d.mesh.position.y = 1.6 + Math.sin(performance.now() * 0.015) * 0.35;
        alive.push(d);
        continue;
      }

      // Супер-бронежилет: прыгай на FPV-дрон и взрывай его без последствий!
      if (this.superVestTimer > 0 && Math.hypot(this.px - d.x, this.pz - d.z) < 1.25 && this.py > 0.12) {
        this._spawnExplosionCubes(d.x, d.z, 22);
        this.scene.remove(d.mesh);
        this.score += 250;
        this.cb.onEvent({ kind: "drone_blast", text: "СУПЕР-БРОНИК СНЁС FPV! +250", boomPos: { x: d.x, y: d.y, z: d.z } });
        continue;
      }

      // РЭБ глушит все FPV-дроны!
      if (this.rebTimer > 0 && Math.hypot(this.px - d.x, this.pz - d.z) < 18.0) {
        this._spawnExplosionCubes(d.x, d.z, 14);
        this.scene.remove(d.mesh);
        this.score += 150;
        this.cb.onEvent({ kind: "drone_blast", text: "РЭБ ПОДАВИЛ FPV! +150", boomPos: { x: d.x, y: d.y, z: d.z } });
        continue;
      }
      if (d.crashing) {
        d.vy -= 14.0 * dt;
        d.y += d.vy * dt;
        d.x += Math.sin(d.mesh.rotation.y) * 1.8 * dt;
        d.z += Math.cos(d.mesh.rotation.y) * 1.8 * dt;
        d.mesh.position.set(d.x, Math.max(0.1, d.y), d.z);
        d.mesh.rotation.x = 0.7;
        if (d.mesh.userData.rotors) {
          for (const r of d.mesh.userData.rotors) r.rotation.y += dt * 4;
        }
        if (d.y <= 0.15) {
          this._spawnExplosionCubes(d.x, d.z, 22);
          this.scene.remove(d.mesh);
          for (const v of [...this.tckVans]) {
            if (Math.hypot(d.x - v.x, d.z - v.z) < 1.35) {
              this._damageTckVan(v, 2, "УПАВШИЙ FPV ПОДОРВАЛ ТЦК!", 400, "drone_mine");
            }
          }
          if (Math.hypot(this.px - d.x, this.pz - d.z) < 1.6 && this.py < 0.8) {
            this.hp -= 1;
            this.sootTimer = 1.4;
            this.cb.onEvent({ kind: "drone_hit", text: "СЕВШИЙ FPV ВЗОРВАЛСЯ РЯДОМ! -1 HP", boomPos: { x: d.x, y: 0.3, z: d.z } });
          } else {
            this.cb.onEvent({ kind: "drone_blast", text: "FPV СЕЛА БАТАРЕЙКА — БАБАХ!", boomPos: { x: d.x, y: 0.3, z: d.z } });
          }
          continue;
        }
        alive.push(d);
        continue;
      }

      d.life -= dt;
      if (d.life <= 0) {
        d.crashing = true;
        d.vy = -1.2;
        alive.push(d);
        continue;
      }

      const lowBat = d.life <= 3.5;
      d.bob += dt * (lowBat ? 4 : 8);
      const titansActive = this.titansEvent && !this.titansEvent.finished;
      const targetX = titansActive ? this.titansEvent.cx : this.px;
      const targetZ = titansActive ? this.titansEvent.cz : this.pz;
      const dx = targetX - d.x;
      const dz = targetZ - d.z;
      const dist = Math.hypot(dx, dz) || 1;
      const curSpd = lowBat ? d.speed * 0.55 : d.speed;
      d.x += (dx / dist) * curSpd * dt;
      d.z += (dz / dist) * curSpd * dt;
      d.y = (lowBat ? 0.95 : 1.25) + Math.sin(d.bob) * 0.16;
      d.mesh.position.set(d.x, d.y, d.z);
      d.mesh.rotation.y = Math.atan2(dx, dz);
      d.mesh.rotation.x = lowBat ? 0.28 : 0;

      if (titansActive && dist < 3.2) {
        this._spawnExplosionCubes(d.x, d.z, 18);
        this.scene.remove(d.mesh);
        this.score += 150;
        this.cb.onEvent({ kind: "drone_blast", text: "ТИТАНЫ СБИЛИ FPV! +150", boomPos: { x: d.x, y: d.y, z: d.z } });
        continue;
      }
      if (lowBat) {
        if (!d.lowBatMats) {
          d.lowBatMats = [];
          d.mesh.traverse((o) => {
            if (o.isMesh && o.material && o.material.color) {
              o.material = o.material.clone();
              d.lowBatMats.push(o.material);
            }
          });
        }
        const blink = Math.floor(performance.now() / 120) % 2 === 0;
        for (const mat of d.lowBatMats) {
          mat.color.setHex(blink ? 0xef4444 : 0x7f1d1d);
        }
      }
      if (d.mesh.userData.rotors) {
        for (const r of d.mesh.userData.rotors) r.rotation.y += dt * (lowBat ? 10 : 28);
      }

      // Если дрон врезался в бусик ТЦК -> оба взрываются!
      let hitVan = false;
      for (const v of [...this.tckVans]) {
        if (Math.hypot(d.x - v.x, d.z - v.z) < 1.3) {
          hitVan = true;
          this.scene.remove(d.mesh);
          this._damageTckVan(v, 2, "FPV ВЛЕТЕЛ В ТЦК!", 400, "drone_mine");
          break;
        }
      }
      if (hitVan) {
        continue;
      }

      // Попадание по Патрону
      if (Math.hypot(this.px - d.x, this.pz - d.z) < 0.65 && this.py < 0.55) {
        this.hp -= 1;
        this.sootTimer = 1.6;
        this._spawnExplosionCubes(d.x, d.z, 20);
        this.scene.remove(d.mesh);
        this.cb.onEvent({ kind: "drone_hit", text: "FPV ПОПАЛ! -1 HP", boomPos: { x: d.x, y: d.y, z: d.z } });
        continue;
      }

      alive.push(d);
    }
    this.drones = alive;
    this.cb.onDroneCount(this.status === "playing" ? this.drones.length : 0);
  }

  _updateGradBarrage(dt) {
    this.gradTimer -= dt;
    if (this.gradTimer <= 0) {
      this.gradTimer = 20.0 + Math.random() * 6.0;
      this.cb.onEvent({ kind: "grad", text: "ВНИМАНИЕ: ЗАЛП БМ-21 ГРАД!" });
      for (let i = 0; i < 6; i++) {
        const ang = Math.random() * Math.PI * 2;
        const dist = 1.5 + Math.random() * 8.5;
        const tx = this.px + Math.cos(ang) * dist;
        const tz = this.pz + Math.sin(ang) * dist;

        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.9, 1.35, 20),
          new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(tx, 0.04, tz);
        this.scene.add(ring);

        const rocket = new THREE.Mesh(
          new THREE.BoxGeometry(0.22, 1.1, 0.22),
          new THREE.MeshLambertMaterial({ color: 0xdc2626 })
        );
        rocket.position.set(tx, 18.0 + i * 2.5, tz);
        this.scene.add(rocket);

        this.gradStrikes.push({ x: tx, z: tz, delay: 2.0 + i * 0.22, ring, rocket });
      }
    }

    const active = [];
    for (const g of this.gradStrikes) {
      g.delay -= dt;
      g.rocket.position.y = Math.max(0.2, g.delay * 9.0);
      if (g.delay <= 0) {
        this.scene.remove(g.ring);
        this.scene.remove(g.rocket);
        this._spawnExplosionCubes(g.x, g.z, 24);
        this.shakeTimer = 0.35;
        const t = this.getTile(Math.round(g.x), Math.round(g.z));
        t.crater = true;
        if (t.groundMesh) t.groundMesh.material = this.materials.crater;

        if (Math.hypot(this.px - g.x, this.pz - g.z) < 1.45 && this.py < 0.8) {
          this.hp -= 1;
          this.sootTimer = 1.6;
          this.cb.onEvent({ kind: "grad", text: "НАКРЫЛО ГРАДОМ! -1 HP", boomPos: { x: g.x, y: 0.6, z: g.z } });
        } else {
          this.cb.onEvent({ kind: "grad", text: "", boomPos: { x: g.x, y: 0.6, z: g.z } });
        }
        for (const v of [...this.tckVans]) {
          if (Math.hypot(v.x - g.x, v.z - g.z) < 2.6) {
            this._damageTckVan(v, 2, "ГРАД НАКРЫЛ ТЦК!", 450, "grad");
          }
        }
        continue;
      }
      active.push(g);
    }
    this.gradStrikes = active;
  }

  _spawnExplosionCubes(wx, wz, count = 20) {
    const cols = [0xef4444, 0xf97316, 0xfacc15, 0x4b5563];
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(
        this.geometries.particle,
        new THREE.MeshLambertMaterial({ color: cols[i % cols.length] })
      );
      m.position.set(wx, 0.35, wz);
      m.castShadow = true;
      this.scene.add(m);
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.0 + Math.random() * 5.5;
      this.particles.push({
        mesh: m,
        vx: Math.cos(ang) * spd,
        vy: 3.8 + Math.random() * 5.2,
        vz: Math.sin(ang) * spd,
        ttl: 0.55 + Math.random() * 0.45,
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
  }

  _updateCamera(dt) {
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    const sx = this.shakeTimer > 0 ? (Math.random() - 0.5) * 0.3 : 0;
    const sy = this.shakeTimer > 0 ? (Math.random() - 0.5) * 0.2 : 0;

    if (this.cameraMode === "first") {
      // 1-е лицо: из глаз Патрона
      this.camera.position.set(this.px + sx, this.py + 0.78 + sy, this.pz);
      const lookX = this.px - Math.sin(this.camYaw) * Math.cos(this.camPitch) * 5;
      const lookY = this.py + 0.78 - Math.sin(this.camPitch) * 5;
      const lookZ = this.pz - Math.cos(this.camYaw) * Math.cos(this.camPitch) * 5;
      this.camera.lookAt(lookX, lookY, lookZ);
    } else {
      // 3-е лицо: за спиной Патрона
      const pitch = Math.max(0.15, this.camPitch);
      const horiz = Math.cos(pitch) * this.camDist;
      const vert = Math.sin(pitch) * this.camDist;
      this.camera.position.set(
        this.px + Math.sin(this.camYaw) * horiz + sx,
        this.py + 0.8 + vert + sy,
        this.pz + Math.cos(this.camYaw) * horiz
      );
      this.camera.lookAt(this.px, this.py + 0.65, this.pz);
    }

    this.sun.position.set(this.px + 14, 24, this.pz + 12);
    this.sun.target.position.set(this.px, 0, this.pz);
  }

  launchSarmatFromRemote() {
    if (this.status !== "playing" || !this.inventory.sarmat || this.sarmatStrike) return;
    this.inventory.sarmat--;
    const tx = this.px - Math.sin(this.camYaw) * 8.5;
    const tz = this.pz - Math.cos(this.camYaw) * 8.5;
    this._triggerSarmatStrike(tx, tz);
  }

  _triggerSarmatStrike(tx, tz, delaySec = 15.0, startDrop58 = false, killZelensky = false) {
    if (this.sarmatStrike) return;
    // Площадь взрыва в 3 раза больше (радиус ~17.5 блоков!)
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(16.5, 18.0, 48),
      new THREE.MeshBasicMaterial({ color: 0xa855f7, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(tx, 0.06, tz);
    this.scene.add(ring);

    const missile = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 7.0, 1.4),
      new THREE.MeshLambertMaterial({ color: 0x374151 })
    );
    const nose = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 2.0, 1.1),
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    );
    nose.position.y = -4.0;
    missile.add(body, nose);
    missile.position.set(tx, delaySec * 5.5, tz);
    this.scene.add(missile);

    this.sarmatStrike = { x: tx, z: tz, delay: delaySec, totalDelay: delaySec, killZelensky, ring, missile };
    this.cb.onEvent({
      kind: startDrop58 ? "sarmat_drop58" : "sarmat_launch",
      text: startDrop58
        ? "ПУТИН НАЖАЛ КРАСНУЮ КНОПКУ!! САРМАТ ЛЕТИТ 5 СЕКУНД!"
        : "ЗАПУСК САРМАТА! ПРИЛЁТ ЧЕРЕЗ 15с!",
    });
  }

  _updateSarmatAndTravis(dt) {
    // Сармат запускается только по кнопке пульта [T] (или Красной кнопкой)!
    if (this.sarmatStrike) {
      const s = this.sarmatStrike;
      s.delay -= dt;
      s.missile.position.y = Math.max(2.0, s.delay * (s.totalDelay <= 6 ? 12.0 : 5.5));
      s.ring.rotation.z += dt * 1.5;
      if (s.delay <= 0) {
        this.scene.remove(s.ring);
        this.scene.remove(s.missile);
        this.sarmatStrike = null;

        // Огромный взрыв Сармата (площадь в 3 раза больше!)
        this._spawnExplosionCubes(s.x, s.z, 130);
        this.shakeTimer = 0.9;
        for (let gx = Math.round(s.x) - 12; gx <= Math.round(s.x) + 12; gx++) {
          for (let gz = Math.round(s.z) - 12; gz <= Math.round(s.z) + 12; gz++) {
            if (Math.hypot(gx - s.x, gz - s.z) <= 12.0) {
              const t = this.getTile(gx, gz);
              t.crater = true;
              if (t.groundMesh) t.groundMesh.material = this.materials.crater;
            }
          }
        }
        // Сносит мины и ТЦК в радиусе 18 блоков
        for (const m of this.mines) {
          if (m.active && Math.hypot(m.x - s.x, m.z - s.z) <= 18.0) {
            m.active = false;
            this.scene.remove(m.mesh);
            this.minesDefused++;
            this.sectorProgress.mines++;
            this.score += 100;
          }
        }
        for (const v of [...this.tckVans]) {
          if (Math.hypot(v.x - s.x, v.z - s.z) <= 18.0) {
            this._damageTckVan(v, 2, "САРМАТ СНЁС ТЦК!", 500, "combo");
          }
        }
        for (let i = this.uhilyanty.length - 1; i >= 0; i--) {
          const u = this.uhilyanty[i];
          if (Math.hypot(u.x - s.x, u.z - s.z) <= 18.0) {
            this._spawnExplosionCubes(u.x, u.z, 12);
            this.scene.remove(u.mesh);
            this.uhilyanty.splice(i, 1);
            this.score += 200;
            this.uhilyantyScore++;
            this.sectorProgress.uhilyanty++;
          }
        }
        for (let i = this.drones.length - 1; i >= 0; i--) {
          const d = this.drones[i];
          if (Math.hypot(d.x - s.x, d.z - s.z) <= 18.0) {
            this._spawnExplosionCubes(d.x, d.z, 14);
            this.scene.remove(d.mesh);
            this.drones.splice(i, 1);
            this.score += 150;
          }
        }
        if (Math.hypot(this.px - s.x, this.pz - s.z) <= 16.0 && this.py < 1.5) {
          this.hp -= 1;
          this.sootTimer = 2.0;
        }

        if (s.killZelensky && this.titansEvent) {
          if (this.titansEvent.zelensky) this.scene.remove(this.titansEvent.zelensky);
          if (this.titansEvent.putin) this.scene.remove(this.titansEvent.putin);
          if (this.titansEvent.redButtonSeq?.btnMesh) this.scene.remove(this.titansEvent.redButtonSeq.btnMesh);
          this.titansEvent = null;
          this.score += 1500;
        }

        // Спавн гигантского Трэвиса Скотта (в 3 раза больше!)
        if (this.travisEvent) {
          this.scene.remove(this.travisEvent.mesh);
          if (this.travisEvent.tckBus) this.scene.remove(this.travisEvent.tckBus.mesh);
        }
        const tMesh = this._buildTravisMesh();
        tMesh.scale.setScalar(3.0);
        tMesh.position.set(s.x, 0, s.z);
        this.scene.add(tMesh);
        this.travisEvent = {
          x: s.x,
          z: s.z,
          timer: 0,
          mesh: tMesh,
          tckBus: null,
          pickedUp: false,
        };
        this.cb.onEvent({
          kind: "sarmat",
          text: "БАБАХ САРМАТА!! КОНЦЕРТ ТРЭВИСА СКОТТА (30с)! +500",
          boomPos: { x: s.x, y: 2.0, z: s.z },
        });
        this.score += 500;
      }
    }

    if (this.travisEvent) {
      const tr = this.travisEvent;
      tr.timer += dt;

      if (!tr.pickedUp) {
        // Танец гигантского Трэвиса (30 секунд)
        tr.mesh.position.y = Math.abs(Math.sin(tr.timer * 7.5)) * 1.4;
        tr.mesh.rotation.y += dt * 1.5;
        if (tr.mesh.userData.armL) {
          tr.mesh.userData.armL.rotation.x = Math.sin(tr.timer * 10) * 0.8 - 0.6;
          tr.mesh.userData.armR.rotation.x = -Math.sin(tr.timer * 10) * 0.8 - 0.9;
        }

        // На 27.5с выезжает бусик ТЦК, чтобы ровно на 30с забрать Трэвиса и выключить песню!
        if (tr.timer >= 27.5 && !tr.tckBus) {
          const busMesh = this._buildTckVanMesh();
          const bx = tr.x + 25;
          const bz = tr.z + 6;
          busMesh.position.set(bx, 0, bz);
          this.scene.add(busMesh);
          tr.tckBus = { x: bx, z: bz, mesh: busMesh };
          this.cb.onEvent({ kind: "bark", text: "ТЦК ВЫЕХАЛИ ЗА ТРЭВИСОМ СКОТТОМ!!" });
        }

        if (tr.tckBus) {
          const b = tr.tckBus;
          const dx = tr.x - b.x;
          const dz = tr.z - b.z;
          const dist = Math.hypot(dx, dz) || 1;
          b.x += (dx / dist) * 11.0 * dt;
          b.z += (dz / dist) * 11.0 * dt;
          b.mesh.position.set(b.x, 0, b.z);
          b.mesh.rotation.y = Math.atan2(dx, dz);
          if (dist < 3.0) {
            tr.pickedUp = true;
            this.scene.remove(tr.mesh);
            const loot = Math.random() < 0.45 ? ["chapman", 0x451a03, 0xf59e0b] : Math.random() < 0.5 ? ["droneKey", 0xfacc15, 0x38bdf8] : ["superVest", 0x365314, 0xfacc15];
            this._spawnSpecialPickup(tr.x, tr.z, loot[0], loot[1], loot[2]);
            this.cb.onEvent({ kind: "sarmat_end", text: "ТЦК ЗАБРАЛИ ТРЭВИСА! НА КРАТЕРЕ ВЫПАЛ ЛУТ!" });
          }
        }
      } else if (tr.tckBus) {
        const b = tr.tckBus;
        b.x -= 12.0 * dt;
        b.mesh.position.set(b.x, 0, b.z);
        if (tr.timer >= 35.0) {
          this.scene.remove(b.mesh);
          this.travisEvent = null;
        }
      }
    }
  }

  _spawnTckForUhilyant(u) {
    const sx = u.x + (Math.random() < 0.5 ? 16 : -16);
    const sz = u.z + (Math.random() - 0.5) * 10;
    const mesh = this._buildTckVanMesh();
    mesh.position.set(sx, 0, sz);
    this.scene.add(mesh);
    this.tckVans.push({
      x: sx,
      z: sz,
      yaw: 0,
      speed: 8.5,
      turnTimer: 10.0,
      targetUhilyant: u,
      mesh,
    });
  }

  useChapman() {
    if (this.status !== "playing" || !this.inventory.chapman) return;
    this.inventory.chapman--;
    if (this.hp < this.maxHp) this.hp++;
    this._spawnSmokePuffs(this.px, this.py + 0.7, this.pz);
    this.cb.onEvent({ kind: "heal", text: "ПОКУРИЛ ШОКОЛАДНЫЙ ЧАПМАН! +1 HP" });
  }

  _spawnSmokePuffs(wx, wy, wz) {
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(
        this.geometries.particle,
        new THREE.MeshBasicMaterial({ color: 0xe5e7eb, transparent: true, opacity: 0.75 })
      );
      m.position.set(wx, wy, wz);
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 1.4,
        vy: 1.5 + Math.random() * 1.5,
        vz: (Math.random() - 0.5) * 1.4,
        ttl: 0.8 + Math.random() * 0.4,
      });
    }
  }

  useSuperVest() {
    if (this.status !== "playing" || !this.inventory.superVest) return;
    this.inventory.superVest--;
    this.superVestTimer = 5.0;
    this.cb.onEvent({ kind: "heal", text: "СУПЕР БРОНЕЖИЛЕТ (5с): ПРЫГАЙ НА FPV!" });
  }

  useMegaDrone() {
    if (this.status !== "playing" || !this.inventory.droneKey) return;
    this.inventory.droneKey--;
    this.megaDroneTimer = 30.0;
    this.cb.onEvent({ kind: "bark", text: "БОЛЬШОЙ FPV С ПУЛЕМЁТАМИ (30с)! ЛКМ/E — ОГОНЬ!" });
  }

  fireMegaDroneGun() {
    this.gunCooldown = 0.14;
    const fx = -Math.sin(this.camYaw);
    const fz = -Math.cos(this.camYaw);
    for (const side of [-0.6, 0.6]) {
      const bx = this.px + Math.cos(this.camYaw) * side + fx * 0.8;
      const bz = this.pz - Math.sin(this.camYaw) * side + fz * 0.8;
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.14, 0.65),
        new THREE.MeshBasicMaterial({ color: 0xfacc15 })
      );
      m.position.set(bx, this.py + 0.1, bz);
      m.rotation.y = this.camYaw;
      this.scene.add(m);
      this.bullets.push({
        x: bx,
        y: this.py + 0.1,
        z: bz,
        vx: fx * 26.0,
        vy: -2.2,
        vz: fz * 26.0,
        ttl: 1.4,
        mesh: m,
      });
    }
    this.cb.onEvent({ kind: "gun", text: "" });
  }

  _updateBullets(dt) {
    const alive = [];
    for (const b of this.bullets) {
      b.ttl -= dt;
      if (b.ttl <= 0 || b.y < 0) {
        this.scene.remove(b.mesh);
        continue;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      b.mesh.position.set(b.x, b.y, b.z);

      let hit = false;
      for (let i = 0; i < this.uhilyanty.length; i++) {
        const u = this.uhilyanty[i];
        if (Math.hypot(b.x - u.x, b.z - u.z) < 0.85) {
          hit = true;
          this.score += 200;
          this.uhilyantyScore++;
          this.sectorProgress.uhilyanty++;
          this._spawnExplosionCubes(u.x, u.z, 12);
          this.scene.remove(u.mesh);
          this.uhilyanty.splice(i, 1);
          this.cb.onEvent({ kind: "explosion", text: "УХИЛЯНТ СБИТ С ДРОНА! +200", boomPos: { x: u.x, y: 0.6, z: u.z } });
          break;
        }
      }
      if (!hit) {
        for (const v of [...this.tckVans]) {
          if (Math.hypot(b.x - v.x, b.z - v.z) < 1.35) {
            hit = true;
            this._damageTckVan(v, 0.5, "ПУЛЕМЁТ FPV ПОДБИЛ ТЦК!", 500, "combo");
            break;
          }
        }
      }
      if (!hit) {
        for (let i = 0; i < this.drones.length; i++) {
          const d = this.drones[i];
          if (Math.hypot(b.x - d.x, b.z - d.z) < 1.0) {
            hit = true;
            this.score += 250;
            this._spawnExplosionCubes(d.x, d.z, 16);
            this.scene.remove(d.mesh);
            this.drones.splice(i, 1);
            this.cb.onEvent({ kind: "drone_blast", text: "FPV СБИТ ПУЛЕМЁТОМ! +250", boomPos: { x: d.x, y: d.y, z: d.z } });
            break;
          }
        }
      }
      if (hit) {
        this.scene.remove(b.mesh);
        continue;
      }
      alive.push(b);
    }
    this.bullets = alive;
  }

  useTitansBattle() {
    if (this.status !== "playing" || !this.inventory.titans || this.titansEvent) return;
    this.inventory.titans--;
    const cx = this.px - Math.sin(this.camYaw) * 12.0;
    const cz = this.pz - Math.cos(this.camYaw) * 12.0;

    const putin = this._buildTitanMesh(true);
    putin.position.set(cx - 5.5, 0, cz);
    putin.rotation.y = Math.PI / 2;
    this.scene.add(putin);

    const zelensky = this._buildTitanMesh(false);
    zelensky.position.set(cx + 5.5, 0, cz);
    zelensky.rotation.y = -Math.PI / 2;
    this.scene.add(zelensky);

    this.titansEvent = {
      cx,
      cz,
      timer: 0,
      beamCooldown: 0.4,
      putin,
      zelensky,
      finished: false,
    };
    this.cb.onEvent({ kind: "titan_start", text: "БИТВА ТИТАНОВ (30с): ПУТИН vs ЗЕЛЕНСКИЙ!" });
  }

  useEmoParty(durationSec = 60.0, free = false) {
    if (this.status !== "playing") return;
    if (!free) {
      if (!this.inventory.emoParty) return;
      this.inventory.emoParty--;
    }
    if (this.partyEvent) {
      this.scene.remove(this.partyEvent.gf);
      this.scene.remove(this.partyEvent.boombox);
    }
    const gf = this._buildEmoPatronMesh();
    gf.position.set(this.px + 1.2, 0, this.pz + 0.6);
    this.scene.add(gf);

    const boombox = this._buildBoomboxMesh();
    boombox.position.set(this.px + 0.6, 0, this.pz + 1.3);
    this.scene.add(boombox);

    this.partyEvent = { timer: durationSec, gf, boombox, extracting: false, tckBus: null };
    this.cb.onEvent({
      kind: "party_start",
      text: durationSec <= 20
        ? `ГРЯЗНУЛЬКА СПАСЕНА! ПЕРЕДЫШКА ${Math.round(durationSec)}с ПОД МЭДКИД!`
        : "ГРЯЗНУЛЬКА + МЭДКИД ДИНАСТИЯ! ФЛЕКС 1 МИНУТА!",
    });

    // Секрет: если во время Битвы Титанов включить тусу — анимация победы Зеленского, затем Путин лёжа жмёт Красную Кнопку!
    if (this.titansEvent && !this.titansEvent.finished) {
      const te = this.titansEvent;
      te.finished = true;

      // Мега-молния Зевса с неба в Путина
      const megaBolt = new THREE.Mesh(
        new THREE.BoxGeometry(0.85, 22.0, 0.85),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
      );
      megaBolt.position.set(te.cx - 5.5, 11.0, te.cz);
      this.scene.add(megaBolt);
      this.titanEffects.push({ mesh: megaBolt, ttl: 0.9 });
      this._spawnExplosionCubes(te.cx - 5.5, te.cz, 28);

      // Тумба с Красной Кнопкой рядом с рукой Путина
      const btnGroup = new THREE.Group();
      const ped = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.7, 1.1),
        new THREE.MeshLambertMaterial({ color: 0x374151 })
      );
      ped.position.y = 0.35;
      const redBtn = new THREE.Mesh(
        new THREE.BoxGeometry(0.65, 0.28, 0.65),
        new THREE.MeshBasicMaterial({ color: 0xef4444 })
      );
      redBtn.position.y = 0.84;
      btnGroup.add(ped, redBtn);
      btnGroup.position.set(te.cx - 3.6, 0, te.cz + 1.3);
      this.scene.add(btnGroup);

      te.redButtonSeq = {
        phase: "zelensky_win",
        timer: 0,
        btnMesh: btnGroup,
        redBtn,
        pressed: false,
      };
      this.cb.onEvent({
        kind: "titan_end",
        text: "ЗЕЛЕНСКИЙ ПОБЕДИЛ МЕГА-МОЛНИЕЙ!!",
        boomPos: { x: te.cx - 5.5, y: 2.5, z: te.cz },
      });
    }
  }

  chokeParty() {
    if (this.status !== "playing" || !this.partyEvent || this.partyEvent.extracting) return;
    const pe = this.partyEvent;
    pe.extracting = true;
    this.scene.remove(pe.boombox);
    const busMesh = this._buildTckVanMesh();
    const bx = pe.gf.position.x + 18;
    const bz = pe.gf.position.z + 6;
    busMesh.position.set(bx, 0, bz);
    this.scene.add(busMesh);
    pe.tckBus = { x: bx, z: bz, mesh: busMesh, picked: false, outTimer: 0 };
    this.cb.onEvent({ kind: "party_end", text: "ЗАДУШНИЛИ ТУСУ! ТЦК ЕДУТ ЗА ГРЯЗНУЛЬКОЙ!" });
  }

  _updateTitansAndParty(dt) {
    // Эффекты лазеров и молний
    const effAlive = [];
    for (const e of this.titanEffects) {
      e.ttl -= dt;
      if (e.ttl <= 0) {
        this.scene.remove(e.mesh);
        continue;
      }
      effAlive.push(e);
    }
    this.titanEffects = effAlive;

    if (this.titansEvent) {
      const te = this.titansEvent;
      te.timer += dt;

      if (!te.finished) {
        // 60 секунд битвы
        te.putin.position.y = Math.abs(Math.sin(te.timer * 4)) * 0.4;
        te.zelensky.position.y = Math.abs(Math.cos(te.timer * 4)) * 0.4;
        te.beamCooldown -= dt;
        if (te.beamCooldown <= 0) {
          te.beamCooldown = 0.55;
          // Красные лазеры из глаз Путина
          const laser = new THREE.Mesh(
            new THREE.BoxGeometry(10.5, 0.22, 0.22),
            new THREE.MeshBasicMaterial({ color: 0xef4444 })
          );
          laser.position.set(te.cx, 8.6 + (Math.random() - 0.5) * 0.6, te.cz);
          this.scene.add(laser);
          this.titanEffects.push({ mesh: laser, ttl: 0.22 });

          // Голубые молнии Зевса от Зеленского
          const bolt = new THREE.Mesh(
            new THREE.BoxGeometry(10.5, 0.26, 0.26),
            new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
          );
          bolt.position.set(te.cx, 6.4 + (Math.random() - 0.5) * 1.4, te.cz + (Math.random() - 0.5) * 0.8);
          bolt.rotation.z = (Math.random() - 0.5) * 0.3;
          this.scene.add(bolt);
          this.titanEffects.push({ mesh: bolt, ttl: 0.22 });

          // Лазеры и молнии задевают ухилянтов и бусики ТЦК рядом с ареной!
          for (let i = this.uhilyanty.length - 1; i >= 0; i--) {
            const u = this.uhilyanty[i];
            if (Math.hypot(u.x - te.cx, u.z - te.cz) < 9.0) {
              this._spawnExplosionCubes(u.x, u.z, 12);
              this.scene.remove(u.mesh);
              this.uhilyanty.splice(i, 1);
              this.score += 150;
              this.uhilyantyScore++;
              this.sectorProgress.uhilyanty++;
              break;
            }
          }
          for (const v of [...this.tckVans]) {
            if (Math.hypot(v.x - te.cx, v.z - te.cz) < 8.5) {
              this._damageTckVan(v, 1, "ТИТАНЫ ЗАДЕЛИ ТЦК!", 400, "combo");
              break;
            }
          }
        }

        if (te.timer >= 30.0) {
          te.finished = true;
          te.sparkleTimer = 0;
          this._spawnExplosionCubes(te.cx + 5.5, te.cz, 45);
          this.scene.remove(te.zelensky);
          te.zelensky = null;
          this.score += 1000;
          this.hp = Math.min(this.maxHp, this.hp + 1);
          const rewardPool = [
            ["chapman", "ЧАПМАН"],
            ["superVest", "СУПЕР-БРОНИК"],
            ["droneKey", "КЛЮЧ FPV"],
          ];
          const [rKey, rLabel] = rewardPool[Math.floor(Math.random() * rewardPool.length)];
          this.inventory[rKey]++;
          this.cb.onEvent({
            kind: "titan_end",
            text: `ПУТИН ПОБЕДИЛ! +1000, +1 HP И +1 ${rLabel}!`,
            boomPos: { x: te.cx + 5.5, y: 3.0, z: te.cz },
          });
          this.cb.onEvent({ kind: "putin_win", text: "" });
        }
      } else if (te.redButtonSeq) {
        const rb = te.redButtonSeq;
        rb.timer += dt;
        if (rb.phase === "zelensky_win") {
          // Фаза 1 (2.2с): Путин падает на спину, Зеленский победно прыгает и машет руками!
          const fallT = Math.min(1.0, rb.timer / 0.85);
          if (te.putin) {
            te.putin.rotation.x = -fallT * (Math.PI / 2);
            te.putin.position.y = 0.7 * fallT;
          }
          if (te.zelensky) {
            te.zelensky.position.y = Math.abs(Math.sin(rb.timer * 7.5)) * 1.3;
            te.zelensky.rotation.y += dt * 4.5;
            if (te.zelensky.userData.armL) {
              te.zelensky.userData.armL.rotation.x = -2.6 + Math.sin(rb.timer * 10) * 0.3;
              te.zelensky.userData.armR.rotation.x = -2.6 - Math.sin(rb.timer * 10) * 0.3;
            }
          }
          if (rb.timer >= 2.2) {
            rb.phase = "reaching";
            rb.timer = 0;
            this.cb.onEvent({ kind: "bark", text: "ПУТИН ЛЁЖА ТЯНЕТСЯ К КРАСНОЙ КНОПКЕ!" });
          }
        } else if (rb.phase === "reaching") {
          // Фаза 2 (2.4с): Путин поднимает руку и с силой вжимает красную кнопку!
          if (te.putin && te.putin.userData.armR) {
            if (rb.timer < 1.3) {
              te.putin.userData.armR.rotation.x = -0.4 - (rb.timer / 1.3) * 1.8;
            } else {
              te.putin.userData.armR.rotation.x = -2.2 + Math.min(1.0, (rb.timer - 1.3) / 0.35) * 1.1;
            }
          }
          if (rb.timer >= 1.65 && !rb.pressed) {
            rb.pressed = true;
            rb.redBtn.position.y = 0.68; // кнопка физически утапливается!
            rb.redBtn.material = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
            this._spawnExplosionCubes(te.cx - 3.6, te.cz + 1.3, 10);
          }
          if (te.zelensky) {
            te.zelensky.position.y = Math.abs(Math.sin(rb.timer * 5.0)) * 0.5;
          }
          if (rb.timer >= 2.4) {
            rb.phase = "sarmat_incoming";
            rb.timer = 0;
            this._triggerSarmatStrike(te.cx + 5.5, te.cz, 5.0, true, true);
          }
        } else if (rb.phase === "sarmat_incoming" && te.zelensky) {
          // Фаза 3 (5с): Зеленский смотрит наверх, прыгает и пытается убежать, но не успевает!
          te.zelensky.rotation.x = -0.42;
          te.zelensky.position.y = Math.abs(Math.sin(rb.timer * 10.0)) * 1.4;
          te.zelensky.position.x += 1.9 * dt;
          if (te.zelensky.userData.armL) {
            te.zelensky.userData.armL.rotation.x = -2.4 + Math.sin(rb.timer * 12) * 0.4;
            te.zelensky.userData.armR.rotation.x = -2.4 - Math.sin(rb.timer * 12) * 0.4;
          }
        }
      } else if (te.putin) {
        // Путин радостно празднует победу под "I'm stronger, I'm smarter, I'm better!" (6.5 секунд)
        const ft = te.timer - 30.0;
        te.putin.position.y = Math.abs(Math.sin(ft * 10.0)) * 1.45;
        te.putin.rotation.y += dt * 5.8;
        te.putin.rotation.z = Math.sin(ft * 7.5) * 0.18;
        if (te.putin.userData.armL) {
          te.putin.userData.armL.rotation.x = -2.65 + Math.sin(ft * 14) * 0.45;
          te.putin.userData.armR.rotation.x = -2.65 - Math.sin(ft * 14) * 0.45;
          te.putin.userData.armL.rotation.z = 0.42;
          te.putin.userData.armR.rotation.z = -0.42;
        }
        if (te.putin.userData.legs) {
          te.putin.userData.legs[0].rotation.x = Math.sin(ft * 12) * 0.55;
          te.putin.userData.legs[1].rotation.x = -Math.sin(ft * 12) * 0.55;
        }
        te.sparkleTimer = (te.sparkleTimer || 0) - dt;
        if (te.sparkleTimer <= 0) {
          te.sparkleTimer = 0.35;
          const colors = [0xfacc15, 0x38bdf8, 0xef4444, 0x22c55e];
          for (let i = 0; i < 6; i++) {
            const sp = new THREE.Mesh(
              new THREE.BoxGeometry(0.32, 0.32, 0.32),
              new THREE.MeshBasicMaterial({ color: colors[i % colors.length] })
            );
            sp.position.set(
              te.putin.position.x + (Math.random() - 0.5) * 4.5,
              1.5 + Math.random() * 4.0,
              te.putin.position.z + (Math.random() - 0.5) * 4.5
            );
            this.scene.add(sp);
            this.titanEffects.push({ mesh: sp, ttl: 0.45 });
          }
        }
        if (ft >= 6.5) {
          this.scene.remove(te.putin);
          this.titansEvent = null;
        }
      }
    }

    if (this.partyEvent) {
      const pe = this.partyEvent;
      if (pe.extracting && pe.tckBus) {
        const b = pe.tckBus;
        if (!b.picked) {
          const dx = pe.gf.position.x - b.x;
          const dz = pe.gf.position.z - b.z;
          const dist = Math.hypot(dx, dz) || 1;
          b.x += (dx / dist) * 11.5 * dt;
          b.z += (dz / dist) * 11.5 * dt;
          b.mesh.position.set(b.x, 0, b.z);
          b.mesh.rotation.y = Math.atan2(dx, dz);
          if (dist < 2.2) {
            b.picked = true;
            this.scene.remove(pe.gf);
            this.cb.onEvent({ kind: "scream", text: "ТЦК ЗАБРАЛИ ГРЯЗНУЛЬКУ!!" });
          }
        } else {
          b.outTimer += dt;
          b.x -= 12.0 * dt;
          b.mesh.position.set(b.x, 0, b.z);
          if (b.outTimer >= 3.0) {
            this.scene.remove(b.mesh);
            this.partyEvent = null;
          }
        }
      } else {
        pe.timer -= dt;
        // Грязнулька рядом с Патроном и танцует под колонку!
        pe.gf.position.set(
          this.px + Math.cos(performance.now() * 0.004) * 1.3,
          Math.abs(Math.sin(performance.now() * 0.016)) * 0.45,
          this.pz + Math.sin(performance.now() * 0.004) * 1.3
        );
        pe.gf.rotation.y += dt * 4.5;
        pe.boombox.scale.setScalar(1.0 + Math.abs(Math.sin(performance.now() * 0.02)) * 0.18);
        if (pe.timer <= 0) {
          this.scene.remove(pe.gf);
          this.scene.remove(pe.boombox);
          this.partyEvent = null;
          this.cb.onEvent({ kind: "party_end", text: "ТУСА ЗАКОНЧИЛАСЬ!" });
        }
      }
    }
  }

  projectToScreen(wx, wy, wz) {
    const v = new THREE.Vector3(wx, wy, wz);
    v.project(this.camera);
    if (v.z > 1) return null;
    return {
      x: (v.x * 0.5 + 0.5) * window.innerWidth,
      y: (-v.y * 0.5 + 0.5) * window.innerHeight,
    };
  }

  _initSector(sectorNum) {
    this.sector = sectorNum;
    this.sectorGoals = {
      mines: 8 + (sectorNum - 1) * 4,
      uhilyanty: 2 + (sectorNum - 1),
      tck: 1 + Math.floor(sectorNum / 2),
    };
    this.sectorProgress = { mines: 0, uhilyanty: 0, tck: 0 };
    if (this.evacBeacon) {
      this.scene.remove(this.evacBeacon.group);
      this.evacBeacon = null;
    }
  }

  _spawnEvacBeacon(distRange = 22, timerSec = 35.0) {
    const ang = Math.random() * Math.PI * 2;
    const dist = distRange + Math.random() * 6;
    const bx = this.px + Math.cos(ang) * dist;
    const bz = this.pz + Math.sin(ang) * dist;

    const group = new THREE.Group();
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(1.9, 2.1, 0.2, 20),
      new THREE.MeshLambertMaterial({ color: 0x16a34a })
    );
    pad.position.y = 0.1;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.9, 18, 16),
      new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.42 })
    );
    beam.position.y = 9.0;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.7, 2.3, 24),
      new THREE.MeshBasicMaterial({ color: 0x86efac, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.25;
    group.add(pad, beam, ring);
    group.position.set(bx, 0, bz);
    this.scene.add(group);

    this.evacBeacon = { x: bx, z: bz, timer: timerSec, group, ring };
  }

  _updateSectorAndEvac(dt) {
    const g = this.sectorGoals;
    const p = this.sectorProgress;
    const allDone = p.mines >= g.mines && p.uhilyanty >= g.uhilyanty && p.tck >= g.tck;

    if (allDone && !this.evacBeacon && !this.rescueEvent) {
      this._spawnEvacBeacon(22, 35.0);
      this.cb.onEvent({
        kind: "bark",
        text: `СЕКТОР ${this.sector} ЗАЧИЩЕН! БЕГИ К ЗЕЛЁНОМУ МАЯКУ ЭВАКУАЦИИ (35с)!`,
      });
    }

    if (this.evacBeacon) {
      const eb = this.evacBeacon;
      eb.timer -= dt;
      eb.ring.rotation.z += dt * 3.0;
      const dist = Math.hypot(this.px - eb.x, this.pz - eb.z);
      if (dist < 2.3) {
        const nextSec = this.sector + 1;
        this.score += 1000;
        this.hp = Math.min(this.maxHp, this.hp + 1);
        this._initSector(nextSec);
        this.cb.onEvent({
          kind: "heal",
          text: `ЭВАКУАЦИЯ УСПЕШНА! ПЕРЕХОД В СЕКТОР ${nextSec}! +1000 ОЧКОВ, +1 HP`,
        });
        return;
      }
      if (eb.timer <= 0) {
        this.scene.remove(eb.group);
        this.evacBeacon = null;
        this._spawnEvacBeacon(18, 25.0);
        this._spawnDrone();
        this.cb.onEvent({ kind: "scream", text: "ЭВАКУАЦИЯ СОРВАЛАСЬ! НОВЫЙ МАЯК + ДРОНЫ!" });
      }
    }
  }

  _updateRescueGryaznulka(dt) {
    if (!this.rescueEvent && !this.partyEvent && !this.evacBeacon && this.score >= this.nextRescueScore) {
      this.nextRescueScore += 3000;
      const ang = Math.random() * Math.PI * 2;
      const sx = this.px + Math.cos(ang) * 13;
      const sz = this.pz + Math.sin(ang) * 13;

      const mesh = this._buildTckVanMesh();
      if (mesh.userData.beacon) {
        mesh.userData.beacon.material.color.setHex(0xec4899);
      }
      const gfMini = this._buildPatronMesh(0x18181b, 0xf472b6);
      gfMini.scale.setScalar(0.85);
      gfMini.position.set(0, 1.45, -0.35);
      const pinkBeam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.35, 0.7, 22, 12),
        new THREE.MeshBasicMaterial({ color: 0xf472b6, transparent: true, opacity: 0.45 })
      );
      pinkBeam.position.y = 11.0;
      const pinkRing = new THREE.Mesh(
        new THREE.RingGeometry(1.6, 2.2, 24),
        new THREE.MeshBasicMaterial({ color: 0xf472b6, side: THREE.DoubleSide })
      );
      pinkRing.rotation.x = -Math.PI / 2;
      pinkRing.position.y = 0.08;
      mesh.add(gfMini, pinkBeam, pinkRing);
      mesh.position.set(sx, 0, sz);
      this.scene.add(mesh);

      const van = {
        x: sx,
        z: sz,
        yaw: ang,
        speed: 4.8,
        turnTimer: 99,
        hp: 2,
        maxHp: 2,
        isKidnapper: true,
        mesh,
      };
      this.tckVans.push(van);
      this.rescueEvent = { van, timer: 45.0 };

      // Гарантированный инструмент на пути погони (ПТ-мина + шанс на ключ FPV)
      const toolX = this.px + Math.cos(ang) * 5.5;
      const toolZ = this.pz + Math.sin(ang) * 5.5;
      this._spawnMineEntity(toolX, toolZ, "antitank");
      if (this.inventory.droneKey <= 0) {
        this._spawnSpecialPickup(toolX + 1.5, toolZ + 1.5, "droneKey", 0xfacc15, 0x38bdf8);
      }

      this.cb.onEvent({
        kind: "scream",
        text: "ТРЕВОГА! ТЦК ПОХИТИЛИ ГРЯЗНУЛЬКУ! 45с ЧТОБЫ ПОДБИТЬ БУСИК!",
      });
    }

    if (this.rescueEvent) {
      const re = this.rescueEvent;
      re.timer -= dt;
      if (!this.tckVans.includes(re.van)) {
        this.rescueEvent = null;
        return;
      }
      if (re.timer <= 0) {
        this.scene.remove(re.van.mesh);
        const idx = this.tckVans.indexOf(re.van);
        if (idx !== -1) this.tckVans.splice(idx, 1);
        this.rescueEvent = null;
        this.cb.onEvent({ kind: "lose", text: "ТЦК УВЕЗЛИ ГРЯЗНУЛЬКУ..." });
      }
    }
  }

  _completeGryaznulkaRescue(x, z) {
    this.rescueEvent = null;
    this.score += 1000;
    this.hp = Math.min(this.maxHp, this.hp + 1);
    this._spawnExplosionCubes(x, z, 36);
    this.cb.onEvent({
      kind: "heal",
      text: "ГРЯЗНУЛЬКА СПАСЕНА! +1000 ОЧКОВ, +1 HP И ТУСА НА 15с!",
      boomPos: { x, y: 1.0, z },
    });
    this.useEmoParty(15.0, true);
  }

  _emitHud() {
    this.cb.onHud({
      hp: this.hp,
      maxHp: this.maxHp,
      mines: this.minesDefused,
      tck: this.tckBlown,
      score: this.score,
      carrying: this.carriedMineKind,
      nearMine: this.highlightedMine ? this.highlightedMine.kind : null,
      nearUhilyant: Boolean(this._findNearestUhilyant(2.5)),
      nearTckBites: (() => {
        const v = this._findNearestTckVan(2.7);
        return v ? (v.tireBites || 0) : null;
      })(),
      defuseProgress: this.defuseProgress,
      hasSarmatRemote: this.hasSarmatRemote,
      rebTimer: this.rebTimer,
      superVestTimer: this.superVestTimer,
      megaDroneTimer: this.megaDroneTimer,
      partyTimer: this.partyEvent && !this.partyEvent.extracting ? this.partyEvent.timer : 0,
      titansTimer: this.titansEvent && !this.titansEvent.finished ? Math.max(0, 30 - this.titansEvent.timer) : 0,
      sarmatDelay: this.sarmatStrike ? this.sarmatStrike.delay : 0,
      sector: this.sector,
      sectorGoals: this.sectorGoals,
      sectorProgress: this.sectorProgress,
      evac: this.evacBeacon
        ? {
            timer: this.evacBeacon.timer,
            dist: Math.round(Math.hypot(this.px - this.evacBeacon.x, this.pz - this.evacBeacon.z)),
          }
        : null,
      rescue: this.rescueEvent
        ? {
            timer: this.rescueEvent.timer,
            dist: Math.round(Math.hypot(this.px - this.rescueEvent.van.x, this.pz - this.rescueEvent.van.z)),
          }
        : null,
      inventory: this.inventory,
      cameraMode: this.cameraMode,
    });
  }
}
