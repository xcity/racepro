/** 键盘输入管理：按下状态 + 边沿触发 */
export class Input {
  private down = new Set<string>();
  private pressedThisFrame = new Set<string>();

  private onKeyDown = (e: KeyboardEvent) => {
    // 阻止方向键/空格滚动页面
    if (
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)
    ) {
      e.preventDefault();
    }
    if (!this.down.has(e.code)) {
      this.pressedThisFrame.add(e.code);
    }
    this.down.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.down.delete(e.code);
  };

  private onBlur = () => {
    this.down.clear();
  };

  attach(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  detach(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }

  /** 当前是否按下 */
  isDown(code: string): boolean {
    return this.down.has(code);
  }

  /** 本帧刚按下（边沿触发） */
  wasPressed(code: string): boolean {
    return this.pressedThisFrame.has(code);
  }

  /** 帧末清理边沿状态 */
  endFrame(): void {
    this.pressedThisFrame.clear();
  }
}
