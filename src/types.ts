import * as THREE from 'three';

/** 道具类型 */
export type ItemType = 'boost' | 'missile' | 'oil' | 'shield';

export interface ItemDef {
  type: ItemType;
  name: string;
  color: number;
  icon: string;
}

export const ITEM_DEFS: Record<ItemType, ItemDef> = {
  boost: { type: 'boost', name: '加速冲刺', color: 0xff5a3c, icon: 'BOOST' },
  missile: { type: 'missile', name: '导弹', color: 0xffd23c, icon: 'MISSILE' },
  oil: { type: 'oil', name: '油污陷阱', color: 0x6b7280, icon: 'OIL' },
  shield: { type: 'shield', name: '护盾', color: 0x3cc8ff, icon: 'SHIELD' },
};

/** 玩家/赛车在 XZ 平面上的运动状态 */
export interface KartConfig {
  maxSpeed: number; // 单位/秒
  accel: number; // 加速度
  brake: number; // 刹车减速度
  reverseSpeed: number;
  drag: number; // 自然阻力
  turnSpeed: number; // 转向角速度
  normalGrip: number; // 侧向抓地（越高越不滑）
  driftGrip: number; // 漂移时侧向抓地（低则侧滑）
  boostSpeed: number; // 氮气/加速峰值
}
