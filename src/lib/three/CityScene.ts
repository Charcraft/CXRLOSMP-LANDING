// Ciudad nocturna generada por código (sin arte de terceros) para el hero.
// - ~1400 edificios en UNA llamada de dibujo (InstancedMesh) con ventanas encendidas por shader
// - torre de radio roja con luces que parpadean, luna roja, niebla y tarjetas rojas que vuelan
// - la cámara recorre la ciudad con el scroll y sigue al puntero
import * as THREE from 'three';

type Tier = 'low' | 'mid' | 'high' | string;

const VERT = /* glsl */ `
  attribute float aSeed;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying float vSeed;
  varying float vDepth;
  void main() {
    vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormal = normal;
    vSeed = aSeed;
    vec4 mv = viewMatrix * world;
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uFog;
  uniform float uFogNear;
  uniform float uFogFar;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying float vSeed;
  varying float vDepth;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    vec3 n = normalize(vNormal);
    vec3 col;
    if (n.y > 0.5) {
      col = vec3(0.018, 0.016, 0.024);                 // azotea
    } else {
      float side = abs(n.x) > 0.5 ? 0.62 : 1.0;          // dos tonos de fachada
      col = vec3(0.045, 0.04, 0.06) * side;
      float u = abs(n.x) > 0.5 ? vWorld.z : vWorld.x;
      vec2 cell = vec2(u * 3.0, vWorld.y * 2.2);
      vec2 id = floor(cell);
      vec2 f = fract(cell);
      float win = step(0.3, f.x) * step(f.x, 0.72) * step(0.32, f.y) * step(f.y, 0.72);
      float h = hash(id + vSeed * 17.0);
      float lit = step(0.72, h);
      float tv = 0.82 + 0.18 * sin(uTime * (1.5 + h * 3.0) + h * 40.0);   // parpadeo suave
      vec3 warm = vec3(1.0, 0.82, 0.52);
      vec3 red = vec3(1.0, 0.22, 0.2);
      vec3 cold = vec3(0.55, 0.8, 1.0);
      float pick = hash(id * 1.7 + vSeed);
      vec3 wc = pick > 0.92 ? red : (pick > 0.8 ? cold : warm);
      col += win * lit * wc * 0.9 * tv;
      col += win * (1.0 - lit) * vec3(0.03, 0.035, 0.05);   // ventanas apagadas: reflejo tenue
      col += vec3(0.55, 0.04, 0.05) * smoothstep(4.0, 0.0, vWorld.y) * 0.35;  // brillo rojo de la calle
    }
    float fog = smoothstep(uFogNear, uFogFar, vDepth);
    gl_FragColor = vec4(mix(col, uFog, fog), 1.0);
  }
`;

function cardTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 192;
  const g = c.getContext('2d')!;
  g.fillStyle = '#d92323'; g.fillRect(0, 0, 128, 192);
  g.fillStyle = '#0d0d0d';
  g.beginPath(); g.moveTo(0, 150); g.lineTo(128, 120); g.lineTo(128, 192); g.lineTo(0, 192); g.fill();
  g.font = 'bold 84px "Noto Sans JP", system-ui, sans-serif';
  g.textAlign = 'center'; g.fillText('C', 64, 104);
  g.strokeStyle = '#0d0d0d'; g.lineWidth = 8; g.strokeRect(4, 4, 120, 184);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class CityScene {
  renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(50, 1, 0.5, 260);
  private timer = new THREE.Timer();
  private running = false;
  private scroll = 0;
  private scrollEased = 0;
  private pointer = new THREE.Vector2();
  private pointerEased = new THREE.Vector2();
  private lookAt = new THREE.Vector3();
  private disposables: { dispose(): void }[] = [];
  private uniforms = {
    uTime: { value: 0 },
    uFog: { value: new THREE.Color('#1a0507') },
    uFogNear: { value: 45 },
    uFogFar: { value: 175 },
  };
  private beacons!: THREE.Points;
  private beaconMat!: THREE.PointsMaterial;
  private cards: { mesh: THREE.Mesh; speed: number; spin: THREE.Vector3; phase: number }[] = [];
  private ro: ResizeObserver;
  private onPointer = (e: PointerEvent) => this.pointer.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
    this.renderer.setClearColor('#0b0308');
    this.ro = new ResizeObserver(() => this.resize());
  }

  async init(tier: Tier = 'mid') {
    const s = this.scene;
    s.fog = new THREE.Fog('#1a0507', 45, 175);
    const grid = tier === 'low' ? 22 : tier === 'high' ? 40 : 32;
    this.buildCity(grid);
    this.buildTower();
    this.buildSky();
    this.buildCards(tier === 'low' ? 6 : 14);
    this.ro.observe(this.canvas);
    addEventListener('pointermove', this.onPointer, { passive: true });
    this.timer.connect(document);
    this.resize();
    this.canvas.classList.add('is-ready');
  }

  private buildCity(n: number) {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.translate(0, 0.5, 0); // la base del edificio queda en el suelo
    const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: this.uniforms });
    const step = 3;
    const cells: [number, number][] = [];
    for (let i = -n; i <= n; i++) {
      for (let j = -n; j <= n; j++) {
        if (i % 4 === 0 || j % 5 === 0) continue; // calles
        if (Math.abs(i) < 2 && j > -6) continue;  // avenida central por donde vuela la cámara
        cells.push([i, j]);
      }
    }
    const mesh = new THREE.InstancedMesh(geo, mat, cells.length);
    const seeds = new Float32Array(cells.length);
    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3(), scale = new THREE.Vector3(), q = new THREE.Quaternion();
    const tops: number[] = [];
    cells.forEach(([i, j], k) => {
      const d = Math.hypot(i, j * 0.8) / n;              // más altos hacia el centro
      const r = Math.random();
      const h = (1.5 + Math.pow(r, 3) * 22) * (1.25 - d * 0.8) + (r > 0.97 ? 14 : 0);
      const w = 1.6 + Math.random() * 1.1, dz = 1.6 + Math.random() * 1.1;
      pos.set(i * step + (Math.random() - 0.5) * 0.4, 0, j * step + (Math.random() - 0.5) * 0.4);
      scale.set(w, Math.max(1, h), dz);
      m.compose(pos, q, scale);
      mesh.setMatrixAt(k, m);
      seeds[k] = Math.random();
      if (h > 16) tops.push(pos.x, h + 0.4, pos.z);       // luces de aviso en los más altos
    });
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
    mesh.instanceMatrix.needsUpdate = true;
    this.scene.add(mesh);

    // suelo con cuadrícula roja
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(n * 8, n * 8), new THREE.MeshBasicMaterial({ color: '#09040a' }));
    ground.rotation.x = -Math.PI / 2;
    this.scene.add(ground);
    const lines = new THREE.GridHelper(n * 6, n * 2, 0x5a0f14, 0x2a0a0e);
    lines.position.y = 0.02;
    this.scene.add(lines);

    const bgeo = new THREE.BufferGeometry();
    bgeo.setAttribute('position', new THREE.Float32BufferAttribute(tops, 3));
    this.beaconMat = new THREE.PointsMaterial({ color: '#ff2a2a', size: 0.55, transparent: true, depthWrite: false });
    this.beacons = new THREE.Points(bgeo, this.beaconMat);
    this.scene.add(this.beacons);
    this.disposables.push(geo, mat, ground.geometry, ground.material as THREE.Material, bgeo, this.beaconMat);
  }

  private buildTower() {
    // torre de transmisión: cuatro patas que se juntan, plataformas y antena, en rojo y blanco
    const tower = new THREE.Group();
    const red = new THREE.MeshBasicMaterial({ color: '#d92323' });
    const white = new THREE.MeshBasicMaterial({ color: '#e8e2d8' });
    const H = 34;
    const leg = new THREE.CylinderGeometry(0.18, 0.45, H, 6);
    for (let a = 0; a < 4; a++) {
      const angle = a * Math.PI / 2 + Math.PI / 4;
      const l = new THREE.Mesh(leg, red);
      l.position.set(Math.cos(angle) * 2.2, H / 2, Math.sin(angle) * 2.2);
      l.lookAt(0, H * 1.35, 0);
      l.rotateX(Math.PI / 2);
      tower.add(l);
    }
    const deck = (y: number, r: number, mat: THREE.Material) => {
      const d = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.9, 8), mat);
      d.position.y = y;
      tower.add(d);
      this.disposables.push(d.geometry);
    };
    deck(H * 0.42, 2.0, white);
    deck(H * 0.72, 1.2, red);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.25, 12, 6), white);
    mast.position.y = H + 5;
    tower.add(mast);
    tower.position.set(-22, 0, -40);
    this.scene.add(tower);
    this.disposables.push(leg, mast.geometry, red, white);
  }

  private buildSky() {
    const moon = new THREE.Mesh(new THREE.CircleGeometry(16, 64), new THREE.MeshBasicMaterial({ color: '#c81e24', fog: false }));
    moon.position.set(30, 46, -150);
    this.scene.add(moon);
    const halo = new THREE.Mesh(new THREE.RingGeometry(17.5, 18.4, 64), new THREE.MeshBasicMaterial({ color: '#f2e852', fog: false, transparent: true, opacity: 0.55 }));
    halo.position.copy(moon.position);
    this.scene.add(halo);
    // estrellas
    const N = 600, p = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) p.set([(Math.random() - 0.5) * 400, 30 + Math.random() * 90, -100 - Math.random() * 80], i * 3);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const sm = new THREE.PointsMaterial({ color: '#ffd9d9', size: 0.6, fog: false, transparent: true, opacity: 0.7 });
    this.scene.add(new THREE.Points(sg, sm));
    this.disposables.push(moon.geometry, moon.material as THREE.Material, halo.geometry, halo.material as THREE.Material, sg, sm);
  }

  private buildCards(count: number) {
    const tex = cardTexture();
    const geo = new THREE.PlaneGeometry(0.9, 1.35);
    const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set((Math.random() - 0.5) * 30, 6 + Math.random() * 14, -10 - Math.random() * 50);
      this.scene.add(mesh);
      this.cards.push({
        mesh, speed: 0.6 + Math.random() * 1.2, phase: Math.random() * 10,
        spin: new THREE.Vector3(Math.random() * 2, Math.random() * 3, Math.random()),
      });
    }
    this.disposables.push(tex, geo, mat);
  }

  private resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 1 ? 64 : 50;
    this.camera.updateProjectionMatrix();
  }

  setScrollProgress(p: number) { this.scroll = p; }

  private frame = () => {
    this.timer.update();
    const t = this.timer.getElapsed();
    const dt = Math.min(this.timer.getDelta(), 0.05);
    this.uniforms.uTime.value = t;
    this.scrollEased += (this.scroll - this.scrollEased) * Math.min(1, dt * 3);
    this.pointerEased.lerp(this.pointer, Math.min(1, dt * 2.5));
    const k = Math.min(1, this.scrollEased * 6);           // el hero ocupa el primer sexto del documento
    // vuelo: de lejos y alto hacia dentro de la avenida
    const z = 74 - k * 40 - Math.sin(t * 0.08) * 3;
    const y = 30 - k * 14 + Math.sin(t * 0.3) * 0.5;
    this.camera.position.set(this.pointerEased.x * 3 + Math.sin(t * 0.11) * 1.5, y - this.pointerEased.y * 1.2, z);
    this.lookAt.set(this.pointerEased.x * 6, 15 - k * 5, z - 60);
    this.camera.lookAt(this.lookAt);
    this.camera.rotateZ(-this.pointerEased.x * 0.04);
    this.beaconMat.opacity = 0.35 + 0.65 * (Math.sin(t * 3.2) > 0 ? 1 : 0.15);
    for (const c of this.cards) {
      const m = c.mesh;
      m.position.x += Math.sin(t * 0.5 + c.phase) * dt * 0.8 + dt * c.speed * 0.6;
      m.position.y += Math.cos(t * 0.7 + c.phase) * dt * 0.5 - dt * 0.15;
      m.rotation.x += c.spin.x * dt; m.rotation.y += c.spin.y * dt; m.rotation.z += c.spin.z * dt;
      if (m.position.x > 18 || m.position.y < 3) { m.position.x = -18; m.position.y = 8 + Math.random() * 12; }
    }
    this.renderer.render(this.scene, this.camera);
  };

  start() {
    if (this.running) return;
    this.running = true;
    this.renderer.setAnimationLoop(this.frame);
  }

  stop() {
    this.running = false;
    this.renderer.setAnimationLoop(null);
  }

  dispose() {
    this.stop();
    this.ro.disconnect();
    removeEventListener('pointermove', this.onPointer);
    for (const d of this.disposables) d.dispose();
    this.renderer.dispose();
  }
}
