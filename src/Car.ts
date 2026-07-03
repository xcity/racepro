import * as THREE from 'three';
import { Input } from './Input';
import { Track } from './Track';
import { ItemType } from './types';
import { KartConfig } from './types';

export const PLAYER_CONFIG: KartConfig = {
  maxSpeed: 38,
  accel: 26,
  brake: 38,
  reverseSpeed: 12,
  drag: 6,
  turnSpeed: 2.8,
  normalGrip: 7,
  driftGrip: 1.8,
  boostSpeed: 56,
};

export const AI_CONFIG: KartConfig = {
  maxSpeed: 35,
  accel: 24,
  brake: 34,
  reverseSpeed: 10,
  drag: 6,
  turnSpeed: 2.6,
  normalGrip: 6.5,
  driftGrip: 1.9,
  boostSpeed: 52,
};

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export interface KartStatus {
  speed: number; // 归一化 0..1
  nitro: number; // 0..1
  item: ItemType | null;
  lap: number;
  position: number;
  finished: boolean;
  finishTime: number;
  lapTime: number;
  bestLap: number | null;
}

/** 通用赛车（玩家 / AI 共用） */
export class Kart {
  readonly group = new THREE.Group();
  track: Track;
  isAI: boolean;
  isPlayer: boolean;
  name: string;
  config: KartConfig;

  // 运动状态
  pos = new THREE.Vector3();
  theta = 0; // 朝向角
  vx = 0;
  vz = 0;
  drifting = false;

  // 氮气
  nitro = 0;
  nitroActive = false;
  nitroTimer = 0;

  // 状态计时器（秒）
  boostTimer = 0;
  shieldTimer = 0;
  spinTimer = 0; // 被击中打转
  slowTimer = 0; // 减速（油污等）

  // 道具
  item: ItemType | null = null;

  // 进度
  segIndex = 0;
  lastSegIndex = 0;
  passedHalf = false;
  lap = 1;
  totalLaps = 3;
  finished = false;
  finishTime = 0;

  // 计时
  lapStartTime = 0;
  bestLap: number | null = null;
  raceTime = 0;

  // AI 状态
  aiItemDelay = 0;
  aiNitroDelay = 0;
  rubberMul = 1; // rubber-band 最大速度修正

  // 视觉
  private body!: THREE.Mesh;
  private bodyMat!: THREE.MeshStandardMaterial;
  private lean = 0;

  constructor(opts: {
    track: Track;
    name: string;
    color: number;
    config: KartConfig;
    isPlayer?: boolean;
    isAI?: boolean;
  }) {
    this.track = opts.track;
    this.name = opts.name;
    this.config = opts.config;
    this.isPlayer = !!opts.isPlayer;
    this.isAI = !!opts.isAI;
    this.bodyMat = new THREE.MeshStandardMaterial({ color: opts.color, roughness: 0.4, metalness: 0.3 });
    this.buildMesh(opts.color, this.isPlayer);
  }

  private buildMesh(color: number, isPlayer: boolean): void {
    // 车身
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.7, 3.6), this.bodyMat);
    body.position.y = 0.5;
    body.castShadow = true;
    this.body = body;
    this.group.add(body);

    // 驾驶舱
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.5, 1.6),
      new THREE.MeshStandardMaterial({ color: 0x223044, roughness: 0.2, metalness: 0.5 }),
    );
    cabin.position.set(0, 0.95, -0.1);
    this.group.add(cabin);

    // 尾翼
    const wing = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.12, 0.4),
      new THREE.MeshStandardMaterial({ color: 0x111418 }),
    );
    wing.position.set(0, 0.95, 1.6);
    this.group.add(wing);

    // 车轮
    const wheelGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.4, 12);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 1 });
    const wheelPos: [number, number, number][] = [
      [1.1, 0.45, 1.2],
      [-1.1, 0.45, 1.2],
      [1.1, 0.45, -1.2],
      [-1.1, 0.45, -1.2],
    ];
    for (const p of wheelPos) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(...p);
      this.group.add(w);
    }

    // 护盾可视化
    const shield = new THREE.Mesh(
      new THREE.SphereGeometry(2.2, 16, 12),
      new THREE.MeshStandardMaterial({ color: 0x3cc8ff, transparent: true, opacity: 0.25 }),
    );
    shield.position.y = 0.6;
    shield.visible = false;
    shield.name = 'shield';
    this.group.add(shield);

    // 玩家头顶指示箭头
    if (isPlayer) {
      const arrow = new THREE.Mesh(
        new THREE.ConeGeometry(0.6, 1.2, 4),
        new THREE.MeshStandardMaterial({ color: 0xffd23c, emissive: 0x553300 }),
      );
      arrow.position.set(0, 3.2, 0);
      arrow.rotation.x = Math.PI;
      this.group.add(arrow);
    }
  }

  reset(pos: THREE.Vector3, dir: THREE.Vector3): void {
    this.pos.copy(pos);
    this.theta = Math.atan2(dir.x, dir.z);
    this.vx = 0;
    this.vz = 0;
    this.nitro = 0;
    this.nitroActive = false;
    this.boostTimer = 0;
    this.shieldTimer = 0;
    this.spinTimer = 0;
    this.slowTimer = 0;
    this.item = null;
    // 用全量搜索初始化进度索引，避免起跑位不在窗口内
    const init = this.track.nearest(pos);
    this.segIndex = init.index;
    this.lastSegIndex = init.index;
    this.passedHalf = false;
    this.lap = 1;
    this.finished = false;
    this.finishTime = 0;
    this.lapStartTime = 0;
    this.bestLap = null;
    this.raceTime = 0;
    this.syncMesh();
  }

  private syncMesh(): void {
    this.group.position.copy(this.pos);
    this.group.rotation.y = this.theta;
    const shield = this.group.getObjectByName('shield')!;
    shield.visible = this.shieldTimer > 0;
  }

  // ===== 外部效果触发 =====
  applyBoost(t: number): void {
    this.boostTimer = Math.max(this.boostTimer, t);
  }
  activateShield(t: number): void {
    this.shieldTimer = Math.max(this.shieldTimer, t);
  }
  applySpin(t: number): void {
    if (this.shieldTimer > 0) {
      this.shieldTimer = 0;
      return;
    }
    this.spinTimer = Math.max(this.spinTimer, t);
    this.vx *= 0.3;
    this.vz *= 0.3;
  }
  applySlow(t: number): void {
    this.slowTimer = Math.max(this.slowTimer, t);
  }

  /** 受道具攻击（导弹命中） */
  hit(): boolean {
    if (this.shieldTimer > 0) {
      this.shieldTimer = 0;
      return false; // 被护盾抵消
    }
    this.applySpin(1.3);
    return true;
  }

  // ===== 每帧更新 =====
  update(dt: number, now: number, input?: Input): void {
    if (!this.finished) this.raceTime += dt;

    // 计时器衰减
    this.boostTimer = Math.max(0, this.boostTimer - dt);
    this.shieldTimer = Math.max(0, this.shieldTimer - dt);
    this.spinTimer = Math.max(0, this.spinTimer - dt);
    this.slowTimer = Math.max(0, this.slowTimer - dt);
    if (this.nitroActive) {
      this.nitroTimer -= dt;
      this.nitro = Math.max(0, this.nitro + (-0.5) * dt);
      if (this.nitroTimer <= 0 || this.nitro <= 0) {
        this.nitroActive = false;
        this.nitro = Math.max(0, this.nitro);
      }
    }

    let throttle = 0;
    let brake = 0;
    let steer = 0;
    let wantDrift = false;
    let wantNitro = false;

    if (this.finished) {
      // 完赛后自动减速滑行
      brake = 0.5;
    } else if (this.isAI) {
      const ai = this.computeAIInput(dt);
      throttle = ai.throttle;
      brake = ai.brake;
      steer = ai.steer;
      wantDrift = ai.drift;
      wantNitro = ai.nitro;
    } else if (input) {
      throttle = input.isDown('KeyW') || input.isDown('ArrowUp') ? 1 : 0;
      brake = input.isDown('KeyS') || input.isDown('ArrowDown') ? 1 : 0;
      const left = input.isDown('KeyA') || input.isDown('ArrowLeft');
      const right = input.isDown('KeyD') || input.isDown('ArrowRight');
      steer = (right ? 1 : 0) - (left ? 1 : 0);
      wantDrift = input.isDown('ShiftLeft') || input.isDown('ShiftRight');
      wantNitro = input.isDown('Space');
    }

    this.stepPhysics(dt, throttle, brake, steer, wantDrift, wantNitro);

    // 进度与圈数
    this.updateProgress();

    // 视觉
    this.syncMeshVisual();
  }

  private stepPhysics(
    dt: number,
    throttle: number,
    brake: number,
    steer: number,
    wantDrift: boolean,
    wantNitro: boolean,
  ): void {
    const c = this.config;
    const fx = Math.sin(this.theta);
    const fz = Math.cos(this.theta);
    const rx = Math.cos(this.theta);
    const rz = -Math.sin(this.theta);

    let vForward = this.vx * fx + this.vz * fz;
    let vLateral = this.vx * rx + this.vz * rz;

    const boosting = this.boostTimer > 0;
    let maxSpeed = c.maxSpeed;
    if (boosting) maxSpeed = c.boostSpeed;
    if (this.slowTimer > 0) maxSpeed *= 0.55;
    maxSpeed *= this.rubberMul;

    // 出界（草地）减速
    const near = this.track.nearest(this.pos, this.segIndex);
    this.lastSegIndex = this.segIndex;
    this.segIndex = near.index;
    const offRoad = Math.abs(near.lateral) > this.track.halfWidth;
    if (offRoad) {
      maxSpeed *= 0.5;
      vForward *= 1 - 3 * dt;
    }

    // 氮气充能（漂移时）
    if (this.drifting && Math.abs(vForward) > 4) {
      this.nitro = Math.min(1, this.nitro + 0.45 * dt);
    }

    // 触发氮气
    if (wantNitro && !this.nitroActive && this.nitro > 0.12) {
      this.nitroActive = true;
      this.nitroTimer = 0.1 + this.nitro * 1.2;
      this.applyBoost(this.nitroTimer);
    }
    if (this.nitroActive) {
      vForward += c.accel * 1.6 * dt;
      if (vForward > c.boostSpeed) vForward = c.boostSpeed;
    }

    // 油门
    if (throttle > 0) {
      vForward += c.accel * dt;
      if (vForward > maxSpeed) vForward = maxSpeed;
    }
    // 刹车/倒车
    if (brake > 0) {
      if (vForward > 0) {
        vForward -= c.brake * dt;
        if (vForward < 0) vForward = 0;
      } else {
        vForward -= c.accel * dt;
        if (vForward < -c.reverseSpeed) vForward = -c.reverseSpeed;
      }
    }
    // 自然阻力
    if (throttle === 0 && brake === 0) {
      const d = c.drag * dt;
      if (vForward > 0) vForward = Math.max(0, vForward - d);
      else if (vForward < 0) vForward = Math.min(0, vForward + d);
    }

    // 打转时失控
    if (this.spinTimer > 0) {
      this.theta += 6 * dt;
      vForward *= 1 - 1.5 * dt;
      steer = 0;
      throttle = 0;
      brake = 0.2;
    }

    // 转向（依赖速度）
    const speedFactor = Math.min(1, Math.abs(vForward) / 6);
    const movingBack = vForward < 0;
    let turn = steer * c.turnSpeed * dt * (0.35 + 0.65 * speedFactor);
    if (movingBack) turn = -turn * 0.7;

    // 漂移
    this.drifting =
      wantDrift && Math.abs(vForward) > 8 && Math.abs(steer) > 0.1 && this.spinTimer <= 0;
    if (this.drifting) {
      turn *= 1.7;
      // 把后轮向外推，制造滑动
      vLateral += -steer * 14 * dt;
    }

    this.theta += turn;

    // 侧向抓地
    const grip = this.drifting ? c.driftGrip : c.normalGrip;
    vLateral *= Math.max(0, 1 - grip * dt);

    // 重组世界速度
    this.vx = fx * vForward + rx * vLateral;
    this.vz = fz * vForward + rz * vLateral;

    // 位置积分
    this.pos.x += this.vx * dt;
    this.pos.z += this.vz * dt;
    this.pos.y = 0;

    // 视觉倾斜缓存
    this.lean += (steer * (this.drifting ? 0.18 : 0.08) - this.lean) * Math.min(1, dt * 8);
  }

  private syncMeshVisual(): void {
    this.group.position.copy(this.pos);
    this.group.rotation.y = this.theta;
    this.body.rotation.z = -this.lean;
    const shield = this.group.getObjectByName('shield') as THREE.Mesh | undefined;
    if (shield) {
      const m = shield.material as THREE.MeshStandardMaterial;
      shield.visible = this.shieldTimer > 0;
      m.opacity = this.shieldTimer > 0 ? 0.2 + 0.1 * Math.sin(performance.now() * 0.02) : 0;
    }
  }

  private updateProgress(): void {
    const n = this.track.sampleCount;
    const half = n / 2;
    const prev = this.lastSegIndex;
    const cur = this.segIndex;

    // 经过半程检查点
    if (prev < half && cur >= half) this.passedHalf = true;

    // 跨过起终点线（从末段绕回首段，且已过半程）
    if (this.passedHalf && prev >= n - 8 && cur <= 8) {
      this.passedHalf = false;
      const lapTime = this.raceTime - this.lapStartTime;
      this.lapStartTime = this.raceTime;
      if (this.bestLap == null || lapTime < this.bestLap) this.bestLap = lapTime;
      this.lap += 1;
      if (this.lap > this.totalLaps && !this.finished) {
        this.finished = true;
        this.finishTime = this.raceTime;
      }
    }
  }

  // ===== AI 决策 =====
  private computeAIInput(dt: number): {
    throttle: number;
    brake: number;
    steer: number;
    drift: boolean;
    nitro: boolean;
  } {
    const lookahead = 8;
    const target = this.track.sampleAt(this.segIndex + lookahead);
    const dx = target.x - this.pos.x;
    const dz = target.z - this.pos.z;
    const desired = Math.atan2(dx, dz);
    let diff = wrapAngle(desired - this.theta);
    const steer = Math.max(-1, Math.min(1, diff / 0.5));

    // 前方更远的点判断弯道急缓
    const far = this.track.sampleAt(this.segIndex + 18);
    const fdx = far.x - this.pos.x;
    const fdz = far.z - this.pos.z;
    const farAngle = wrapAngle(Math.atan2(fdx, fdz) - this.theta);
    const sharp = Math.abs(farAngle) > 0.55;

    const speed = Math.hypot(this.vx, this.vz);
    return {
      throttle: sharp ? 0.55 : 1,
      brake: sharp && speed > this.config.maxSpeed * 0.7 ? 0.4 : 0,
      steer,
      drift: sharp && speed > 18,
      nitro: this.aiWantsNitro(dt),
    };
  }

  private aiWantsNitro(dt: number): boolean {
    this.aiNitroDelay -= dt;
    if (this.nitro > 0.6 && this.aiNitroDelay <= 0) {
      this.aiNitroDelay = 4 + Math.random() * 4;
      return true;
    }
    return false;
  }

  /** 由 Game 每帧调用以决定是否使用道具 */
  aiWantsUseItem(dt: number): boolean {
    this.aiItemDelay -= dt;
    if (this.item && this.aiItemDelay <= 0) {
      this.aiItemDelay = 2 + Math.random() * 3;
      return true;
    }
    return false;
  }

  /** rubber-band：根据与玩家进度差调节最大速度系数 */
  setRubberBand(playerProgress: number, myProgress: number): void {
    const diff = playerProgress - myProgress; // >0 说明落后
    // 落后时加速，领先时减速
    let mul = 1 + diff * 0.02;
    mul = Math.max(0.9, Math.min(1.12, mul));
    this.rubberMul = mul;
  }

  get totalProgress(): number {
    return this.lap * this.track.sampleCount + this.segIndex;
  }

  get status(): KartStatus {
    const speed = Math.hypot(this.vx, this.vz);
    return {
      speed: Math.min(1, speed / this.config.boostSpeed),
      nitro: this.nitro,
      item: this.item,
      lap: this.lap,
      position: 0,
      finished: this.finished,
      finishTime: this.finishTime,
      lapTime: this.raceTime - this.lapStartTime,
      bestLap: this.bestLap,
    };
  }
}
