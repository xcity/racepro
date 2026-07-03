import * as THREE from 'three';
import { Kart } from './Car';
import { Track } from './Track';
import { ItemType, ITEM_DEFS } from './types';

interface ItemBox {
  pos: THREE.Vector3;
  mesh: THREE.Mesh;
  active: boolean;
  respawn: number;
}

interface Projectile {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  target: Kart | null;
  owner: Kart;
  life: number;
}

interface OilSlick {
  pos: THREE.Vector3;
  mesh: THREE.Mesh;
  life: number;
  hitSet: Set<Kart>;
}

/** 道具系统：道具箱拾取、道具使用效果、导弹与油污实体 */
export class ItemSystem {
  readonly group = new THREE.Group();
  private boxes: ItemBox[] = [];
  private projectiles: Projectile[] = [];
  private slicks: OilSlick[] = [];
  private karts: Kart[];
  private track: Track;

  constructor(track: Track, karts: Kart[]) {
    this.track = track;
    this.karts = karts;
    for (const pos of track.itemBoxPlacements()) {
      this.boxes.push(this.makeBox(pos));
    }
    for (const b of this.boxes) this.group.add(b.mesh);
  }

  private makeBox(pos: THREE.Vector3): ItemBox {
    const geo = new THREE.BoxGeometry(1.3, 1.3, 1.3);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffd23c,
      emissive: 0x6b4a00,
      emissiveIntensity: 0.6,
      roughness: 0.4,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos);
    mesh.position.y = 0.9;
    return { pos, mesh, active: true, respawn: 0 };
  }

  /** 重启比赛：清理子弹/油污，重新激活所有道具箱 */
  reset(): void {
    for (const p of this.projectiles) this.group.remove(p.mesh);
    this.projectiles = [];
    for (const s of this.slicks) this.group.remove(s.mesh);
    this.slicks = [];
    for (const b of this.boxes) {
      b.active = true;
      b.respawn = 0;
      b.mesh.visible = true;
    }
  }

  update(dt: number): void {
    // 道具箱动画与重生
    const t = performance.now() * 0.003;
    for (const b of this.boxes) {
      if (b.active) {
        b.mesh.rotation.y += dt * 1.5;
        b.mesh.position.y = 0.9 + Math.sin(t + b.pos.x) * 0.18;
        b.mesh.visible = true;
        // 拾取判定
        for (const k of this.karts) {
          if (k.item != null || k.finished) continue;
          if (b.mesh.position.distanceTo(k.pos) < 2.0) {
            k.item = this.randomItem();
            b.active = false;
            b.respawn = 4.5;
            b.mesh.visible = false;
            break;
          }
        }
      } else {
        b.respawn -= dt;
        if (b.respawn <= 0) b.active = true;
        b.mesh.visible = false;
      }
    }

    this.updateProjectiles(dt);
    this.updateSlicks(dt);
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      // 追踪目标
      if (p.target && !p.target.finished) {
        const to = p.target.pos.clone().sub(p.mesh.position);
        to.y = 0;
        const dist = to.length();
        if (dist > 0.001) to.normalize();
        const speed = 42;
        const desired = to.multiplyScalar(speed);
        p.vel.lerp(desired, Math.min(1, dt * 4));
        p.mesh.position.addScaledVector(p.vel, dt);
        p.mesh.position.y = 0.8;
        // 朝向
        p.mesh.lookAt(p.mesh.position.x + p.vel.x, 0.8, p.mesh.position.z + p.vel.z);
      } else {
        p.target = this.pickTarget(p.owner);
        p.mesh.position.addScaledVector(p.vel, dt);
      }

      // 命中判定
      let hit = false;
      for (const k of this.karts) {
        if (k === p.owner || k.finished) continue;
        if (p.mesh.position.distanceTo(k.pos) < 1.8) {
          k.hit();
          hit = true;
          break;
        }
      }
      if (hit || p.life <= 0) {
        this.group.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private updateSlicks(dt: number): void {
    for (let i = this.slicks.length - 1; i >= 0; i--) {
      const s = this.slicks[i];
      s.life -= dt;
      for (const k of this.karts) {
        if (s.hitSet.has(k)) continue;
        if (k.finished) continue;
        if (s.pos.distanceTo(k.pos) < 2.4) {
          k.applySpin(0.8);
          s.hitSet.add(k);
        }
      }
      if (s.life <= 0) {
        this.group.remove(s.mesh);
        this.slicks.splice(i, 1);
      }
    }
  }

  /** 使用当前道具，由 Game 在按下道具键/AI 决策时调用 */
  useItem(kart: Kart): void {
    const item = kart.item;
    if (!item) return;
    kart.item = null;
    switch (item) {
      case 'boost':
        kart.applyBoost(1.4);
        break;
      case 'shield':
        kart.activateShield(6);
        break;
      case 'oil':
        this.spawnOilSlick(kart);
        break;
      case 'missile':
        this.spawnMissile(kart);
        break;
    }
  }

  private spawnOilSlick(kart: Kart): void {
    const back = new THREE.Vector3(-Math.sin(kart.theta), 0, -Math.cos(kart.theta));
    const pos = kart.pos.clone().addScaledVector(back, 2.2);
    pos.y = 0.02;
    const mesh = new THREE.Mesh(
      new THREE.CircleGeometry(2.2, 18),
      new THREE.MeshStandardMaterial({ color: 0x1a1a22, transparent: true, opacity: 0.85, roughness: 1 }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.copy(pos);
    this.group.add(mesh);
    this.slicks.push({ pos: mesh.position.clone(), mesh, life: 9, hitSet: new Set() });
  }

  private spawnMissile(owner: Kart): void {
    const geo = new THREE.CapsuleGeometry(0.3, 1.0, 4, 8);
    const mat = new THREE.MeshStandardMaterial({ color: 0xff4030, emissive: 0x551008 });
    const mesh = new THREE.Mesh(geo, mat);
    const fwd = new THREE.Vector3(Math.sin(owner.theta), 0, Math.cos(owner.theta));
    mesh.position.copy(owner.pos).addScaledVector(fwd, 2.2);
    mesh.position.y = 0.8;
    mesh.rotation.z = Math.PI / 2;
    mesh.lookAt(mesh.position.x + fwd.x, 0.8, mesh.position.z + fwd.z);
    const target = this.pickTarget(owner);
    const vel = fwd.multiplyScalar(40);
    this.group.add(mesh);
    this.projectiles.push({ mesh, vel, target, owner, life: 3.2 });
  }

  /** 选择前方最近的对手作为导弹目标 */
  private pickTarget(owner: Kart): Kart | null {
    let best: Kart | null = null;
    let bestProgress = owner.totalProgress;
    for (const k of this.karts) {
      if (k === owner || k.finished) continue;
      if (k.totalProgress > bestProgress && k.totalProgress < owner.totalProgress + 60) {
        bestProgress = k.totalProgress;
        best = k;
      }
    }
    return best;
  }

  private randomItem(): ItemType {
    const pool: ItemType[] = ['boost', 'boost', 'missile', 'oil', 'shield', 'boost'];
    return pool[Math.floor(Math.random() * pool.length)];
  }

  itemName(item: ItemType): string {
    return ITEM_DEFS[item].name;
  }
}
