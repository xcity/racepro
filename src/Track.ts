import * as THREE from 'three';

/**
 * 赛道：基于 Catmull-Rom 闭合曲线生成路面网格，
 * 提供中心线采样点用于 AI 寻路与圈数/名次进度计算。
 */
export class Track {
  readonly halfWidth = 6;
  readonly sampleCount = 240;
  readonly group = new THREE.Group();

  curve: THREE.CatmullRomCurve3;
  samples: THREE.Vector3[] = [];
  tangents: THREE.Vector3[] = [];
  perps: THREE.Vector3[] = []; // 中心线处指向赛道左侧的法向量

  startPos: THREE.Vector3;
  startDir: THREE.Vector3;

  constructor() {
    const raw: [number, number, number][] = [
      [0, 0, 42],
      [28, 0, 38],
      [44, 0, 18],
      [46, 0, -8],
      [30, 0, -30],
      [4, 0, -28],
      [-6, 0, -10],
      [-22, 0, -34],
      [-48, 0, -20],
      [-50, 0, 8],
      [-34, 0, 30],
      [-12, 0, 26],
    ];
    const pts = raw.map((p) => new THREE.Vector3(...p));
    this.curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);

    for (let i = 0; i < this.sampleCount; i++) {
      const t = i / this.sampleCount;
      const p = this.curve.getPoint(t);
      const tan = this.curve.getTangent(t).normalize();
      // XZ 平面内的垂直方向
      const perp = new THREE.Vector3(tan.z, 0, -tan.x).normalize();
      this.samples.push(p);
      this.tangents.push(tan);
      this.perps.push(perp);
    }

    this.startPos = this.samples[0].clone();
    this.startDir = this.tangents[0].clone();

    this.build();
  }

  private build(): void {
    // 草地地面
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(400, 400),
      new THREE.MeshStandardMaterial({ color: 0x2f7d3a, roughness: 1 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.05;
    this.group.add(ground);

    this.group.add(this.buildRoadMesh());
    this.group.add(this.buildCenterStripe());
    this.group.add(this.buildStartLine());
    this.group.add(this.buildBarriers());
  }

  private buildRoadMesh(): THREE.Mesh {
    const hw = this.halfWidth;
    const n = this.sampleCount;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i < n; i++) {
      const p = this.samples[i];
      const perp = this.perps[i];
      const left = p.clone().addScaledVector(perp, hw);
      const right = p.clone().addScaledVector(perp, -hw);
      positions.push(left.x, left.y + 0.01, left.z, right.x, right.y + 0.01, right.z);
      const v = (i / 8) % 1;
      uvs.push(0, v, 1, v);
    }
    for (let i = 0; i < n; i++) {
      const a = i * 2;
      const b = i * 2 + 1;
      const c = ((i + 1) % n) * 2;
      const d = ((i + 1) % n) * 2 + 1;
      indices.push(a, b, d, a, d, c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: 0x33373f, roughness: 0.85 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
  }

  /** 路面中央虚线 */
  private buildCenterStripe(): THREE.Object3D {
    const grp = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0xf2c14e });
    for (let i = 0; i < this.sampleCount; i += 8) {
      const p = this.samples[i];
      const tan = this.tangents[i];
      const len = 2.2;
      const geo = new THREE.PlaneGeometry(0.4, len);
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = Math.atan2(tan.x, tan.z);
      m.position.set(p.x, 0.02, p.z);
      grp.add(m);
    }
    return grp;
  }

  /** 起终点黑白格线 */
  private buildStartLine(): THREE.Object3D {
    const tex = makeCheckerTexture(8, 2);
    const p = this.samples[0];
    const tan = this.tangents[0];
    const geo = new THREE.PlaneGeometry(this.halfWidth * 2, 2.5);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = Math.atan2(tan.x, tan.z);
    mesh.position.set(p.x, 0.03, p.z);
    return mesh;
  }

  /** 赛道边缘反光锥作为视觉边界 */
  private buildBarriers(): THREE.Object3D {
    const grp = new THREE.Group();
    const coneGeo = new THREE.ConeGeometry(0.5, 1.2, 8);
    const matL = new THREE.MeshStandardMaterial({ color: 0xff5a3c, emissive: 0x331008 });
    const matR = new THREE.MeshStandardMaterial({ color: 0x3cc8ff, emissive: 0x08222e });
    for (let i = 0; i < this.sampleCount; i += 12) {
      const p = this.samples[i];
      const perp = this.perps[i];
      const left = p.clone().addScaledVector(perp, this.halfWidth + 1);
      const right = p.clone().addScaledVector(perp, -(this.halfWidth + 1));
      const mL = new THREE.Mesh(coneGeo, matL);
      mL.position.set(left.x, 0.6, left.z);
      const mR = new THREE.Mesh(coneGeo, matR);
      mR.position.set(right.x, 0.6, right.z);
      grp.add(mL, mR);
    }
    return grp;
  }

  /** 沿中心线放置道具箱位置 */
  itemBoxPlacements(): THREE.Vector3[] {
    const out: THREE.Vector3[] = [];
    for (let i = 30; i < this.sampleCount; i += 40) {
      out.push(this.samples[i].clone());
      // 偏移一行三列
      const perp = this.perps[i];
      const p = this.samples[i];
      out.push(p.clone().addScaledVector(perp, 3.2));
      out.push(p.clone().addScaledVector(perp, -3.2));
    }
    return out;
  }

  /** 起跑网格位置（沿起终点后方的若干车位） */
  gridPositions(count: number): { pos: THREE.Vector3; dir: THREE.Vector3 }[] {
    const out: { pos: THREE.Vector3; dir: THREE.Vector3 }[] = [];
    for (let i = 0; i < count; i++) {
      // 向起终点前方微移，交错左右站位
      const idx = (10 + i * 6) % this.sampleCount;
      const p = this.samples[idx];
      const perp = this.perps[idx];
      const offset = (i % 2 === 0 ? 1 : -1) * 2.4;
      out.push({
        pos: p.clone().addScaledVector(perp, offset),
        dir: this.tangents[idx].clone(),
      });
    }
    return out;
  }

  /** 查找离 pos 最近的中心线采样索引及横向偏移 */
  nearest(pos: THREE.Vector3, hintIndex = -1): { index: number; lateral: number } {
    const n = this.sampleCount;
    let best = 0;
    let bestDist = Infinity;
    // 若提供了上一次索引，先做局部窗口搜索
    if (hintIndex >= 0) {
      const w = 16;
      for (let k = -w; k <= w; k++) {
        const i = ((hintIndex + k) % n + n) % n;
        const d = this.samples[i].distanceToSquared(pos);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      }
    } else {
      for (let i = 0; i < n; i++) {
        const d = this.samples[i].distanceToSquared(pos);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      }
    }
    const lateral = pos.clone().sub(this.samples[best]).dot(this.perps[best]);
    return { index: best, lateral };
  }

  /** 取中心线某处前方的采样点（循环） */
  sampleAt(index: number): THREE.Vector3 {
    return this.samples[((index % this.sampleCount) + this.sampleCount) % this.sampleCount];
  }

  tangentAt(index: number): THREE.Vector3 {
    return this.tangents[((index % this.sampleCount) + this.sampleCount) % this.sampleCount];
  }
}

function makeCheckerTexture(cols: number, rows: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const cw = c.width / cols;
  const ch = c.height / rows;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#ffffff' : '#111111';
      ctx.fillRect(x * cw, y * ch, cw, ch);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}
