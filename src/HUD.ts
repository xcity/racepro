/** DOM 覆盖层 HUD：圈数、计时、名次、速度、道具栏、氮气槽 */
export interface HudState {
  lap: number;
  totalLaps: number;
  lapTime: number; // 当前圈用时（秒）
  bestLap: number | null;
  position: number; // 名次 1..N
  totalRacers: number;
  speed: number; // 0..1 归一化速度
  item: string | null; // 道具图标文字
  nitro: number; // 0..1 氮气槽
  finished: boolean;
  finishTime: number;
}

export class HUD {
  private root: HTMLElement;
  private lapEl!: HTMLElement;
  private timeEl!: HTMLElement;
  private bestEl!: HTMLElement;
  private posEl!: HTMLElement;
  private speedFill!: HTMLElement;
  private itemBox!: HTMLElement;
  private nitroFill!: HTMLElement;
  private menuEl!: HTMLElement;
  private resultEl!: HTMLElement;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.style.cssText = `
      position:fixed; inset:0; pointer-events:none; z-index:10;
      font-family: -apple-system, "Segoe UI", "PingFang SC", sans-serif;
      color:#fff; user-select:none;
    `;
    parent.appendChild(this.root);
    this.build();
  }

  private el(style: string, text = ''): HTMLElement {
    const e = document.createElement('div');
    e.style.cssText = style;
    e.textContent = text;
    return e;
  }

  private build(): void {
    // 左上：圈数 + 计时
    const topLeft = this.el('position:absolute; top:18px; left:22px; text-shadow:0 2px 6px rgba(0,0,0,.6);');
    this.lapEl = this.el('font-size:30px; font-weight:800; letter-spacing:1px;', 'LAP 1/3');
    this.timeEl = this.el('font-size:20px; font-weight:600; color:#ffd23c; margin-top:4px;', '0:00.00');
    this.bestEl = this.el('font-size:14px; color:#9fb4d6; margin-top:2px;', '最佳: --');
    topLeft.append(this.lapEl, this.timeEl, this.bestEl);

    // 右上：名次
    const topRight = this.el('position:absolute; top:18px; right:22px; text-align:right; text-shadow:0 2px 6px rgba(0,0,0,.6);');
    this.posEl = this.el('font-size:34px; font-weight:800;', '1st / 4');

    // 右下：速度表
    const speedWrap = this.el('position:absolute; bottom:24px; right:24px; width:170px;');
    const speedLabel = this.el('font-size:12px; color:#9fb4d6; margin-bottom:4px;', 'SPEED');
    const speedTrack = this.el('width:100%; height:12px; background:rgba(255,255,255,.15); border-radius:6px; overflow:hidden;');
    this.speedFill = this.el('width:0%; height:100%; background:linear-gradient(90deg,#3cc8ff,#3caaff); border-radius:6px;');
    speedTrack.appendChild(this.speedFill);
    speedWrap.append(speedLabel, speedTrack);

    // 左下：道具栏 + 氮气
    const bottomLeft = this.el('position:absolute; bottom:24px; left:24px; min-width:150px;');
    const itemLabel = this.el('font-size:12px; color:#9fb4d6; margin-bottom:4px;', '道具 (E)');
    this.itemBox = this.el(`
      width:64px; height:64px; border-radius:12px;
      background:rgba(255,255,255,.08); border:2px solid rgba(255,255,255,.2);
      display:flex; align-items:center; justify-content:center;
      font-size:12px; font-weight:800; color:#fff; text-align:center;
      box-shadow:0 4px 16px rgba(0,0,0,.4);
    `, '空');
    const nitroWrap = this.el('margin-top:10px; width:140px;');
    const nitroLabel = this.el('font-size:12px; color:#9fb4d6; margin-bottom:4px;', '氮气 (空格)');
    const nitroTrack = this.el('width:100%; height:10px; background:rgba(255,255,255,.15); border-radius:5px; overflow:hidden;');
    this.nitroFill = this.el('width:0%; height:100%; background:linear-gradient(90deg,#ffd23c,#ff5a3c); border-radius:5px;');
    nitroTrack.appendChild(this.nitroFill);
    nitroWrap.append(nitroLabel, nitroTrack);
    bottomLeft.append(itemLabel, this.itemBox, nitroWrap);

    this.root.append(topLeft, topRight, speedWrap, bottomLeft);

    // 菜单覆盖层
    this.menuEl = this.el(`
      position:absolute; inset:0; display:flex; flex-direction:column;
      align-items:center; justify-content:center; pointer-events:auto;
      background:radial-gradient(circle at 50% 40%, rgba(20,28,56,.85), rgba(8,12,28,.96));
    `);
    this.menuEl.innerHTML = `
      <div style="font-size:72px; font-weight:900; letter-spacing:6px;
        background:linear-gradient(180deg,#ffd23c,#ff5a3c); -webkit-background-clip:text;
        background-clip:text; color:transparent; text-shadow:0 8px 30px rgba(255,90,60,.4);">RACEPRO</div>
      <div style="margin-top:10px; font-size:18px; color:#9fb4d6;">3D 俯视角汽车竞赛</div>
      <div style="margin-top:36px; font-size:16px; line-height:2; color:#cdd9ee; text-align:center;">
        <b style="color:#ffd23c">W/↑</b> 加速 &nbsp; <b style="color:#ffd23c">S/↓</b> 刹车/倒车<br/>
        <b style="color:#ffd23c">A/D ←/→</b> 转向 &nbsp; <b style="color:#ffd23c">Shift</b> 漂移<br/>
        <b style="color:#ffd23c">空格</b> 氮气 &nbsp; <b style="color:#ffd23c">E/Ctrl</b> 使用道具<br/>
        <b style="color:#ffd23c">Esc</b> 暂停
      </div>
      <div style="margin-top:40px; font-size:22px; font-weight:700; color:#fff;">
        按 <span style="color:#3cc8ff">Enter</span> 开始比赛
      </div>`;
    this.root.appendChild(this.menuEl);

    // 结算覆盖层
    this.resultEl = this.el(`
      position:absolute; inset:0; display:none; flex-direction:column;
      align-items:center; justify-content:center; pointer-events:auto;
      background:radial-gradient(circle at 50% 40%, rgba(20,28,56,.88), rgba(8,12,28,.97));
    `);
    this.root.appendChild(this.resultEl);
  }

  setMenuVisible(v: boolean): void {
    this.menuEl.style.display = v ? 'flex' : 'none';
  }

  setResultVisible(v: boolean): void {
    this.resultEl.style.display = v ? 'flex' : 'none';
  }

  showResult(position: number, total: number, time: number): void {
    const medal = position === 1 ? '🥇 第1名' : position === 2 ? '🥈 第2名' : position === 3 ? '🥉 第3名' : `第${position}名`;
    this.resultEl.innerHTML = `
      <div style="font-size:46px; font-weight:900; color:#ffd23c;">比赛结束</div>
      <div style="margin-top:18px; font-size:34px; font-weight:800; color:#fff;">${medal}</div>
      <div style="margin-top:10px; font-size:18px; color:#9fb4d6;">总用时 ${fmtTime(time)}</div>
      <div style="margin-top:36px; font-size:20px; color:#cdd9ee;">按 <b style="color:#3cc8ff">Enter</b> 再来一局</div>`;
    this.setResultVisible(true);
  }

  update(s: HudState): void {
    this.lapEl.textContent = `LAP ${Math.min(s.lap, s.totalLaps)}/${s.totalLaps}`;
    this.timeEl.textContent = fmtTime(s.lapTime);
    this.bestEl.textContent = s.bestLap == null ? '最佳: --' : `最佳: ${fmtTime(s.bestLap)}`;
    this.posEl.textContent = `${ordinal(s.position)} / ${s.totalRacers}`;
    this.speedFill.style.width = `${Math.round(s.speed * 100)}%`;
    this.itemBox.textContent = s.item ?? '空';
    this.itemBox.style.borderColor = s.item ? 'rgba(255,210,60,.9)' : 'rgba(255,255,255,.2)';
    this.nitroFill.style.width = `${Math.round(s.nitro * 100)}%`;
  }
}

function fmtTime(t: number): string {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

function ordinal(n: number): string {
  const suffix = n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th';
  return `${n}${suffix}`;
}
