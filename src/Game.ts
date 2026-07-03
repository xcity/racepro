import * as THREE from 'three';
import { Track } from './Track';
import { Kart, PLAYER_CONFIG, AI_CONFIG } from './Car';
import { ItemSystem } from './Items';
import { Input } from './Input';
import { HUD } from './HUD';

type GameState = 'menu' | 'countdown' | 'racing' | 'finished';

const TOTAL_LAPS = 3;
const AI_DATA = [
  { name: '雷鸣', color: 0x3cc8ff },
  { name: '烈焰', color: 0xff5a3c },
  { name: '翠影', color: 0x57e389 },
];

const CAM_OFFSET = new THREE.Vector3(0, 62, 36);

export class Game {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();

  private track: Track;
  private karts: Kart[] = [];
  private player!: Kart;
  private items!: ItemSystem;
  private input: Input;
  private hud: HUD;

  private state: GameState = 'menu';
  private countdown = 0;
  private goFlash = 0;
  private paused = false;

  private countdownEl: HTMLElement;
  private pauseEl: HTMLElement;
  private rafId = 0;

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x101a30);

    this.camera = new THREE.PerspectiveCamera(
      50,
      window.innerWidth / window.innerHeight,
      0.5,
      600,
    );
    this.camera.position.set(0, 90, 70);
    this.camera.lookAt(0, 0, 0);

    // 灯光
    this.scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x2a3a1a, 1.0));
    const dir = new THREE.DirectionalLight(0xffffff, 1.15);
    dir.position.set(40, 90, 30);
    this.scene.add(dir);

    // 赛道
    this.track = new Track();
    this.scene.add(this.track.group);

    // 赛车
    this.createKarts();
    this.items = new ItemSystem(this.track, this.karts);
    this.scene.add(this.items.group);

    this.input = new Input();
    this.input.attach();

    this.hud = new HUD(container);
    this.hud.setMenuVisible(true);

    this.countdownEl = this.makeOverlayText('36px');
    this.pauseEl = this.makeOverlayText('40px');
    this.pauseEl.textContent = '已暂停 — 按 Esc 继续';
    (this.pauseEl.style as any).display = 'none';

    window.addEventListener('resize', this.onResize);
    this.placeOnGrid();

    this.clock.start();
    this.loop();
  }

  private makeOverlayText(size: string): HTMLElement {
    const e = document.createElement('div');
    e.style.cssText = `
      position:absolute; left:50%; top:30%; transform:translate(-50%,-50%);
      font-size:${size}; font-weight:900; color:#fff;
      text-shadow:0 4px 18px rgba(0,0,0,.7); z-index:11;
      font-family: -apple-system, "PingFang SC", sans-serif;
    `;
    e.textContent = '';
    document.body.appendChild(e);
    return e;
  }

  private createKarts(): void {
    this.player = new Kart({
      track: this.track,
      name: '玩家',
      color: 0xffd23c,
      config: PLAYER_CONFIG,
      isPlayer: true,
    });
    this.karts.push(this.player);
    this.scene.add(this.player.group);

    for (const d of AI_DATA) {
      const ai = new Kart({
        track: this.track,
        name: d.name,
        color: d.color,
        config: AI_CONFIG,
        isAI: true,
      });
      this.karts.push(ai);
      this.scene.add(ai.group);
    }
  }

  private placeOnGrid(): void {
    const grid = this.track.gridPositions(this.karts.length);
    // 玩家放最后一个起跑位（较后），制造追赶感
    for (let i = 0; i < this.karts.length; i++) {
      const slot = grid[i];
      this.karts[i].reset(slot.pos, slot.dir);
    }
  }

  private onResize = (): void => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  };

  private startRace(): void {
    this.placeOnGrid();
    this.items.reset();
    this.hud.setMenuVisible(false);
    this.hud.setResultVisible(false);
    this.paused = false;
    this.pauseEl.style.display = 'none';
    this.state = 'countdown';
    this.countdown = 3.0;
    this.goFlash = 0;
  }

  private loop = (): void => {
    this.rafId = requestAnimationFrame(this.loop);
    let dt = this.clock.getDelta();
    if (dt > 0.05) dt = 0.05; // 钳制大跳变

    this.handleMetaInput();

    if (this.state === 'menu') {
      // 菜单：缓慢俯视绕场
      const t = performance.now() * 0.0001;
      this.camera.position.set(Math.sin(t) * 40, 70, Math.cos(t) * 40 + 20);
      this.camera.lookAt(0, 0, 0);
    } else {
      if (!this.paused) this.update(dt);
      this.updateCamera(dt);
    }

    this.renderer.render(this.scene, this.camera);
    this.input.endFrame();
  };

  /** 处理开始/重启/暂停等元输入 */
  private handleMetaInput(): void {
    if (this.input.wasPressed('Enter')) {
      if (this.state === 'menu' || this.state === 'finished') {
        this.startRace();
      }
    }
    if (this.input.wasPressed('Escape') && this.state === 'racing') {
      this.paused = !this.paused;
      this.pauseEl.style.display = this.paused ? 'block' : 'none';
    }
  }

  private update(dt: number): void {
    const now = performance.now() / 1000;

    if (this.state === 'countdown') {
      this.countdown -= dt;
      if (this.countdown > 0) {
        this.countdownEl.textContent = String(Math.ceil(this.countdown));
        this.countdownEl.style.display = 'block';
      } else {
        if (this.goFlash <= 0) this.goFlash = 0.9;
        this.goFlash -= dt;
        this.countdownEl.textContent = 'GO!';
        if (this.goFlash <= 0) {
          this.countdownEl.style.display = 'none';
          this.state = 'racing';
        }
      }
    } else {
      this.countdownEl.style.display = 'none';
    }

    const frozen = this.state === 'countdown' && this.countdown > 0;

    // 更新赛车
    for (const k of this.karts) {
      if (k === this.player) {
        // 倒计时期间冻结玩家输入
        if (frozen) {
          k.update(dt, now);
        } else {
          k.update(dt, now, this.input);
          // 使用道具
          if (this.input.wasPressed('KeyE') || this.input.wasPressed('ControlLeft')) {
            this.items.useItem(k);
          }
        }
      } else {
        k.update(dt, now);
        if (!frozen && k.aiWantsUseItem(dt)) {
          this.items.useItem(k);
        }
      }
    }

    if (!frozen) this.items.update(dt);

    // rubber-band 调节 AI
    const playerProg = this.player.totalProgress;
    for (const k of this.karts) {
      if (k === this.player) continue;
      k.setRubberBand(playerProg, k.totalProgress);
    }

    this.updateHud();

    if (this.state === 'racing' && this.player.finished) {
      this.state = 'finished';
      const rank = this.ranking();
      const pos = rank.indexOf(this.player) + 1;
      this.hud.showResult(pos, this.karts.length, this.player.finishTime);
    }
  }

  private ranking(): Kart[] {
    const finished = this.karts
      .filter((k) => k.finished)
      .sort((a, b) => a.finishTime - b.finishTime);
    const unfinished = this.karts
      .filter((k) => !k.finished)
      .sort((a, b) => b.totalProgress - a.totalProgress);
    return [...finished, ...unfinished];
  }

  private updateCamera(dt: number): void {
    const desired = this.player.pos.clone().add(CAM_OFFSET);
    this.camera.position.lerp(desired, Math.min(1, dt * 4));
    const look = this.player.pos.clone();
    this.camera.lookAt(look);
  }

  private updateHud(): void {
    const rank = this.ranking();
    const pos = rank.indexOf(this.player) + 1;
    const s = this.player.status;
    this.hud.update({
      lap: s.lap,
      totalLaps: TOTAL_LAPS,
      lapTime: s.lapTime,
      bestLap: s.bestLap,
      position: pos,
      totalRacers: this.karts.length,
      speed: s.speed,
      item: s.item ? this.items.itemName(s.item) : null,
      nitro: s.nitro,
      finished: s.finished,
      finishTime: s.finishTime,
    });
  }

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.input.detach();
    window.removeEventListener('resize', this.onResize);
    this.renderer.dispose();
  }
}
