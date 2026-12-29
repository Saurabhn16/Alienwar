import * as THREE from "three";
import { OBSTACLES, type Vec3 } from "@last16/shared";

const PARTICLES = 900, TRACERS = 40, SHELLS = 48, DECALS = 96, SPARKS = 260;
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0), OUT = new THREE.Vector3(0, 0, 1);

export interface Puff {
  at: THREE.Vector3; count: number; color: THREE.ColorRepresentation;
  /** Metres: start size and how much of it is added per second. */
  size: number; grow?: number;
  life: number; speed?: number; spread?: number; push?: THREE.Vector3; gravity?: number; drag?: number;
  /** Glowing particles add light; the others cover what is behind them. */
  glow?: boolean; alpha?: number;
}

/** Lightning between two places. The first may move, as a hand does. */
interface Arc { from: () => THREE.Vector3; to: THREE.Vector3; life: number; thick: number }
const ARC_LIFE = 0.22;

/** One draw call per kind of effect. Slots are reused oldest first, so nothing is allocated during play. */
export class Effects {
  readonly group = new THREE.Group();
  private readonly soft = new ParticlePool(false);
  private readonly bright = new ParticlePool(true);
  private readonly tracers = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 0.35, 1, 6, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.2, 1.4), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }), TRACERS);
  private readonly shells = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.028, 7), new THREE.MeshStandardMaterial({ color: "#b98b3d", metalness: 0.85, roughness: 0.35 }), SHELLS);
  private readonly decals = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: holeTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), DECALS);
  private readonly shots = Array.from({ length: TRACERS }, () => ({ from: new THREE.Vector3(), dir: new THREE.Vector3(), length: 0, run: 0 }));
  private readonly cases = Array.from({ length: SHELLS }, () => ({ at: new THREE.Vector3(), v: new THREE.Vector3(), spin: new THREE.Vector3(), turn: new THREE.Euler(), life: 0 }));
  /** Every straight piece of every bolt of lightning. */
  private readonly sparks = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 5, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.7, 1.9), transparent: true, opacity: 0.95, depthWrite: false }), SPARKS);
  /** The same pieces, wider and fainter: the light around them, which also keeps them visible against a bright sky. */
  private readonly halo = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.62, 0.1), transparent: true, opacity: 0.3, depthWrite: false }), SPARKS);
  private arcs: Arc[] = [];
  private lit = 0;
  private next = { shot: 0, shell: 0, decal: 0 };
  private readonly flash = new THREE.PointLight("#ffb469", 0, 9, 2);

  constructor() {
    for (const mesh of [this.tracers, this.shells, this.decals, this.halo, this.sparks]) {
      for (let i = 0; i < mesh.count; i++) mesh.setMatrixAt(i, HIDDEN);
      mesh.frustumCulled = false;
      this.group.add(mesh);
    }
    this.group.add(this.soft.points, this.bright.points, this.flash);
  }

  emit(p: Puff) { (p.glow ? this.bright : this.soft).emit(p); }

  muzzle(at: THREE.Vector3, dir: THREE.Vector3) {
    this.flash.position.copy(at).addScaledVector(dir, 0.2);
    this.flash.intensity = 14;
    this.emit({ at, count: 1, color: "#ffd9a0", size: 0.34, grow: -2, life: 0.045, glow: true, alpha: 1 });
    this.emit({ at, count: 6, color: "#ff9a45", size: 0.09, life: 0.06, speed: 5, spread: 0.35, push: B.copy(dir).multiplyScalar(7), glow: true });
    this.emit({ at, count: 2, color: "#8d8a85", size: 0.06, grow: 0.55, life: 0.55, speed: 0.3, push: B.copy(dir).multiplyScalar(1.1), alpha: 0.16 });
  }

  tracer(from: THREE.Vector3, to: Vec3) {
    const s = this.shots[(this.next.shot = (this.next.shot + 1) % TRACERS)];
    s.from.copy(from);
    s.dir.set(to.x, to.y, to.z).sub(from);
    s.length = s.dir.length();
    s.dir.normalize();
    s.run = 0;
  }

  arc(from: () => THREE.Vector3, to: Vec3, thick = 1) {
    if (this.arcs.length > 9) this.arcs.shift();
    this.arcs.push({ from, to: new THREE.Vector3(to.x, to.y, to.z), life: ARC_LIFE, thick });
    this.flash.position.copy(from());
    this.flash.intensity = 7 * thick;
  }

  /** Redraws all lightning with new kinks, which is what makes it flicker. */
  private strike(dt: number, camera: THREE.Camera) {
    if (!this.arcs.length && !this.lit) return;
    let n = 0;
    const piece = (a: THREE.Vector3, b: THREE.Vector3, thick: number) => {
      const long = a.distanceTo(b);
      if (n >= SPARKS || long < 1e-4) return;
      const at = a.clone().lerp(b, 0.5), t = thick * (0.007 + at.distanceTo(camera.position) * 0.0013);
      this.sparks.setMatrixAt(n++, M.compose(at, Q.setFromUnitVectors(UP, b.clone().sub(a).normalize()), S.set(t, long * 1.03, t)));
      this.halo.setMatrixAt(n - 1, M.scale(A.set(4, 1, 4)));
    };
    const off = (k: number) => (Math.random() - 0.5) * k;
    for (const arc of this.arcs) {
      const from = arc.from().clone(), long = from.distanceTo(arc.to), steps = Math.min(34, Math.max(4, Math.ceil(long / 0.42))), fade = arc.thick * Math.max(0.15, arc.life / ARC_LIFE);
      let last = from;
      for (let i = 1; i <= steps; i++) {
        const k = i / steps, wide = i === steps ? 0 : 0.5 * Math.min(1, long / 6) * Math.sin(k * Math.PI) ** 0.5;
        const p = from.clone().lerp(arc.to, k).add(A.set(off(wide), off(wide), off(wide)));
        piece(last, p, fade);
        if (i < steps && Math.random() < 0.16) piece(p, p.clone().add(A.set(off(0.9), off(0.9), off(0.9))), fade * 0.45);
        last = p;
      }
      arc.life -= dt; // afterwards, so that even on a slow computer it is drawn at least once
    }
    this.arcs = this.arcs.filter((a) => a.life > 0);
    for (let i = n; i < this.lit; i++) for (const m of [this.sparks, this.halo]) m.setMatrixAt(i, HIDDEN);
    this.lit = n;
    this.sparks.instanceMatrix.needsUpdate = this.halo.instanceMatrix.needsUpdate = true;
  }

  shell(at: THREE.Vector3, right: THREE.Vector3) {
    const s = this.cases[(this.next.shell = (this.next.shell + 1) % SHELLS)];
    s.at.copy(at);
    s.v.copy(right).multiplyScalar(1.6 + Math.random()).add(A.set(Math.random() * 0.5 - 0.25, 1.7 + Math.random() * 0.8, Math.random() * 0.5 - 0.25));
    s.spin.set(Math.random() * 30, Math.random() * 30, Math.random() * 30);
    s.life = 3;
  }

  impact(to: Vec3, from: Vec3, body: boolean) {
    const at = A.set(to.x, to.y, to.z).clone();
    if (body) {
      this.emit({ at, count: 10, color: "#5e1410", size: 0.045, grow: 0.1, life: 0.35, speed: 1.8, gravity: 5, alpha: 0.8 });
      this.emit({ at, count: 1, color: "#6b241c", size: 0.16, grow: 0.7, life: 0.22, alpha: 0.35 });
      return;
    }
    const n = surfaceNormal(to);
    if (!n) return; // the shot ran out of range in the open
    at.addScaledVector(n, 0.015);
    this.emit({ at, count: 7, color: "#ffc27a", size: 0.022, life: 0.28, speed: 3.4, push: B.copy(n).multiplyScalar(2.6), gravity: 9, glow: true });
    this.emit({ at, count: 5, color: "#8b8378", size: 0.1, grow: 0.8, life: 0.75, speed: 0.5, push: B.copy(n).multiplyScalar(0.9), alpha: 0.32 });
    this.emit({ at, count: 5, color: "#4a453e", size: 0.025, life: 0.55, speed: 1.6, push: B.copy(n).multiplyScalar(1.8), gravity: 9.8, alpha: 1 });
    const i = (this.next.decal = (this.next.decal + 1) % DECALS), size = 0.11 + Math.random() * 0.06;
    this.decals.setMatrixAt(i, M.compose(at, Q.setFromUnitVectors(OUT, n), S.set(size, size, size)));
    this.decals.instanceMatrix.needsUpdate = true;
  }

  update(dt: number, camera: THREE.Camera) {
    this.soft.update(dt);
    this.bright.update(dt);
    this.strike(dt, camera);
    this.flash.intensity = Math.max(0, this.flash.intensity - dt * 260);
    this.shots.forEach((s, i) => {
      const start = s.run;
      s.run += dt * 210;
      const visible = s.length > 0 && start < s.length;
      if (!visible) { this.tracers.setMatrixAt(i, HIDDEN); s.length = 0; return; }
      const head = Math.min(s.length, s.run), tail = Math.max(0, head - 7);
      A.copy(s.from).addScaledVector(s.dir, (head + tail) / 2);
      const thick = 0.006 + A.distanceTo(camera.position) * 0.0007; // stays visible far away
      this.tracers.setMatrixAt(i, M.compose(A, Q.setFromUnitVectors(UP, s.dir), S.set(thick, head - tail, thick)));
    });
    this.tracers.instanceMatrix.needsUpdate = true;
    this.cases.forEach((s, i) => {
      if (s.life <= 0) return;
      s.life -= dt;
      s.v.y -= 9.8 * dt;
      s.at.addScaledVector(s.v, dt);
      if (s.at.y < 0.008) {
        s.at.y = 0.008;
        s.v.set(s.v.x * 0.45, Math.abs(s.v.y) * 0.3, s.v.z * 0.45);
        s.spin.multiplyScalar(0.45);
      }
      s.turn.set(s.turn.x + s.spin.x * dt, s.turn.y + s.spin.y * dt, s.turn.z + s.spin.z * dt);
      this.shells.setMatrixAt(i, s.life > 0 ? M.compose(s.at, Q.setFromEuler(s.turn), S.set(1, 1, 1)) : HIDDEN);
      this.shells.instanceMatrix.needsUpdate = true;
    });
  }

  dispose() {
    for (const m of [this.tracers, this.shells, this.decals, this.halo, this.sparks]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); m.dispose(); }
    this.soft.dispose();
    this.bright.dispose();
  }
}

/** Which way the surface under an impact faces, or null in mid-air. */
function surfaceNormal(p: Vec3): THREE.Vector3 | null {
  if (p.y < 0.03) return new THREE.Vector3(0, 1, 0);
  for (const o of OBSTACLES) {
    const dx = p.x - o.x, dz = p.z - o.z, gx = Math.abs(Math.abs(dx) - o.w / 2), gz = Math.abs(Math.abs(dz) - o.d / 2);
    if (Math.abs(dx) > o.w / 2 + 0.03 || Math.abs(dz) > o.d / 2 + 0.03 || p.y > o.h + 0.03) continue;
    if (Math.abs(p.y - o.h) < 0.03) return new THREE.Vector3(0, 1, 0);
    return gx < gz ? new THREE.Vector3(Math.sign(dx), 0, 0) : new THREE.Vector3(0, 0, Math.sign(dz));
  }
  return null;
}

function holeTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!, ring = g.createRadialGradient(32, 32, 1, 32, 32, 31);
  ring.addColorStop(0, "rgba(6,5,4,1)");
  ring.addColorStop(0.2, "rgba(16,14,12,.95)");
  ring.addColorStop(0.32, "rgba(120,112,100,.5)");
  ring.addColorStop(1, "rgba(120,112,100,0)");
  g.fillStyle = ring;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

class ParticlePool {
  readonly points: THREE.Points;
  private readonly pos = new Float32Array(PARTICLES * 3);
  private readonly look = new Float32Array(PARTICLES * 4);
  private readonly size = new Float32Array(PARTICLES);
  private readonly items = Array.from({ length: PARTICLES }, () => ({ v: new THREE.Vector3(), life: 0, span: 1, grow: 0, gravity: 0, drag: 0, alpha: 1 }));
  private next = 0;

  constructor(glow: boolean) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute("look", new THREE.BufferAttribute(this.look, 4));
    g.setAttribute("size", new THREE.BufferAttribute(this.size, 1));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uHeight: { value: 900 } }, transparent: true, depthWrite: false, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: "attribute vec4 look;attribute float size;uniform float uHeight;varying vec4 vLook;void main(){vLook=look;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=size*uHeight*projectionMatrix[1][1]/max(.1,-p.z);}",
      fragmentShader: `varying vec4 vLook;void main(){float d=length(gl_PointCoord-.5)*2.;float a=${glow ? "pow(max(0.,1.-d),1.8)" : "smoothstep(1.,.1,d)"};if(a*vLook.a<.004)discard;gl_FragColor=vec4(vLook.rgb${glow ? "*2.2" : ""},a*vLook.a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`,
    }));
    this.points.frustumCulled = false;
    this.points.onBeforeRender = (r) => { (this.points.material as THREE.ShaderMaterial).uniforms.uHeight.value = r.getDrawingBufferSize(SIZE).y / 2; };
  }

  emit(p: Puff) {
    C.set(p.color);
    for (let n = 0; n < p.count; n++) {
      const i = (this.next = (this.next + 1) % PARTICLES), it = this.items[i], r = p.spread ?? 1;
      it.v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).multiplyScalar((p.speed ?? 0) * r);
      if (p.push) it.v.addScaledVector(p.push, 0.6 + Math.random() * 0.6);
      it.span = it.life = p.life * (0.65 + Math.random() * 0.5);
      it.grow = p.grow ?? 0;
      it.gravity = p.gravity ?? 0;
      it.drag = p.drag ?? 1.5;
      it.alpha = p.alpha ?? 1;
      this.pos.set([p.at.x, p.at.y, p.at.z], i * 3);
      this.look.set([C.r, C.g, C.b, it.alpha], i * 4);
      this.size[i] = p.size * (0.7 + Math.random() * 0.6);
    }
  }

  update(dt: number) {
    for (let i = 0; i < PARTICLES; i++) {
      const it = this.items[i];
      if (it.life <= 0) continue;
      it.life -= dt;
      it.v.y -= it.gravity * dt;
      it.v.multiplyScalar(Math.max(0, 1 - it.drag * dt));
      this.pos[i * 3] += it.v.x * dt;
      this.pos[i * 3 + 1] = Math.max(0.01, this.pos[i * 3 + 1] + it.v.y * dt);
      this.pos[i * 3 + 2] += it.v.z * dt;
      this.size[i] = Math.max(0, this.size[i] + it.grow * dt);
      this.look[i * 4 + 3] = it.life > 0 ? it.alpha * Math.min(1, (it.life / it.span) * 1.6) : 0;
      if (it.life <= 0) this.size[i] = 0;
    }
    for (const k of ["position", "look", "size"]) this.points.geometry.attributes[k].needsUpdate = true;
  }

  dispose() { this.points.geometry.dispose(); (this.points.material as THREE.Material).dispose(); }
}
const SIZE = new THREE.Vector2();
