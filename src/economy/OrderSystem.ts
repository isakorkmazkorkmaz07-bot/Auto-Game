import { CarTypeId } from '../entities/CarBuilder';
import { WeatherState } from '../audio/SoundEngine';

export type OrderTypeId = 'standard' | 'offroad' | 'express' | 'vip';

export interface EquipmentState {
  nozzle: number;   // 1: Стандарт, 2: Веерная, 3: Турбо-фреза
  foamGen: number;  // 1: Базовый, 2: Густая пена, 3: Нано-шампунь
  tank: number;     // 1..3: Бак и давление
  dryer: number;    // 0..3: Сушилка воздуха
}

export interface SkillState {
  moveSpeed: number;   // 0..4
  washMastery: number; // 0..4
  charisma: number;    // 0..4
  eagleEye: number;    // 0..1 (auto-highlights dirt at 90%+)
}

export type HelperId = 'ivan' | 'elena' | 'maks';
export type HelperUpgradeStat = 'speed' | 'power';

export interface HelperProgress {
  hired: boolean;
  speed: number; // 1..4
  power: number; // 1..4
}

export type HelpersState = Record<HelperId, HelperProgress>;

export interface HelperCatalogEntry {
  id: HelperId;
  name: string;
  role: string;
  toolLabel: string;
  desc: string;
  hirePrice: number;
  speedCost: (nextLv: number) => number;
  powerCost: (nextLv: number) => number;
  accentColor: string;
}

export const DEFAULT_HELPERS: HelpersState = {
  ivan: { hired: false, speed: 1, power: 1 },
  elena: { hired: false, speed: 1, power: 1 },
  maks: { hired: false, speed: 1, power: 1 },
};

export const HELPER_CATALOG: HelperCatalogEntry[] = [
  {
    id: 'ivan',
    name: 'Иван «Керхер»',
    role: 'Мойщик-универсал',
    toolLabel: 'Водяное копьё',
    desc: 'Обходит кузов по кругу, смывает основную грязь с бортов, бамперов и колёсных дисков.',
    hirePrice: 280,
    speedCost: (next) => 120 * next,
    powerCost: (next) => 140 * next,
    accentColor: '#38bdf8',
  },
  {
    id: 'elena',
    name: 'Елена «Пена-Про»',
    role: 'Мастер пены и крыши',
    toolLabel: 'Пенная пушка + смыв',
    desc: 'Наносит густую активную пену на сильную грязь, растворяет глину и помогает домывать крышу.',
    hirePrice: 460,
    speedCost: (next) => 150 * next,
    powerCost: (next) => 170 * next,
    accentColor: '#2dd4bf',
  },
  {
    id: 'maks',
    name: 'Макс «Турбо-Блеск»',
    role: 'VIP-детейлер',
    toolLabel: 'Турбо-фреза высокого давления',
    desc: 'Быстро находит оставшиеся трудные пятна и вычищает тяжёлую глину мощным турбо-факелом.',
    hirePrice: 720,
    speedCost: (next) => 200 * next,
    powerCost: (next) => 220 * next,
    accentColor: '#f59e0b',
  },
];

export interface OrderConfig {
  orderType: OrderTypeId;
  orderTitle: string;
  orderBadge: string;
  targetCleanliness: number; // e.g. 98.0 or 99.0 for VIP
  timeLimitSec: number | null; // non-null for Express
  rewardMultiplier: number;
  heavyClayMud: boolean;
}

export interface PaycheckReceipt {
  carName: string;
  orderTitle: string;
  cleanPercent: number;
  elapsedSec: number;
  basePay: number;
  cleanBonus: number;
  speedBonus: number;
  clumpsPopped: number;
  clumpBonus: number;
  waxBonus: number;
  comboBonus: number;
  tips: number;
  resourceCost: number;
  totalNet: number;
  proMode: boolean;
}

export class OrderSystem {
  public static generateOrder(
    carType: CarTypeId,
    weather: WeatherState,
    charismaLv: number,
    garageLevel: number
  ): OrderConfig {
    const roll = Math.random();
    const vipChanceBoost = charismaLv * 0.06 + (garageLevel - 1) * 0.05;

    if (carType === 'vip' || roll < 0.16 + vipChanceBoost) {
      return {
        orderType: 'vip',
        orderTitle: 'VIP-детейлинг (Требуется 97.5%+)',
        orderBadge: 'VIP 97.5%+',
        targetCleanliness: 97.5,
        timeLimitSec: null,
        rewardMultiplier: 1.85,
        heavyClayMud: weather === 'storm',
      };
    }

    if (weather === 'rain' || weather === 'storm' || carType === 'pickup' || roll < 0.48) {
      return {
        orderType: 'offroad',
        orderTitle: 'Глина после бездорожья (2x оплата)',
        orderBadge: 'БЕЗДОРОЖЬЕ 2x',
        targetCleanliness: 95.0,
        timeLimitSec: null,
        rewardMultiplier: 2.0,
        heavyClayMud: true,
      };
    }

    if (roll < 0.76 || carType === 'police' || carType === 'taxi') {
      const limit = carType === 'van' ? 75 : carType === 'suv' ? 65 : 58;
      return {
        orderType: 'express',
        orderTitle:
          carType === 'police'
            ? `Срочный выезд патруля (${limit}с)`
            : carType === 'taxi'
              ? `Такси между заказами (${limit}с)`
              : `Экспресс-мойка на время (${limit}с)`,
        orderBadge:
          carType === 'police' ? `ПАТРУЛЬ ${limit}с` : carType === 'taxi' ? `ТАКСИ ${limit}с` : `ЭКСПРЕСС ${limit}с`,
        targetCleanliness: 94.5,
        timeLimitSec: limit,
        rewardMultiplier: carType === 'police' ? 1.45 : carType === 'taxi' ? 1.38 : 1.3,
        heavyClayMud: false,
      };
    }

    return {
      orderType: 'standard',
      orderTitle: 'Стандартная мойка',
      orderBadge: 'СТАНДАРТ',
      targetCleanliness: 95.0,
      timeLimitSec: null,
      rewardMultiplier: 1.0,
      heavyClayMud: false,
    };
  }

  public static calculateReceipt(params: {
    carName: string;
    baseCarReward: number;
    order: OrderConfig;
    cleanPercent: number;
    elapsedSec: number;
    garageLevel: number;
    foamGenLv: number;
    charismaLv: number;
    customTipBoost: number;
    waterUnitsUsed: number;
    clumpsPopped?: number;
    clumpBonusCash?: number;
    waxScore?: number;
    maxCombo?: number;
    proMode: boolean;
  }): PaycheckReceipt {
    const charismaMult = 1 + params.charismaLv * 0.08;
    const basePay = Math.round(params.baseCarReward * params.order.rewardMultiplier * charismaMult);

    // Perfection cleanliness bonus
    let cleanBonus = 0;
    if (params.cleanPercent >= 99.7) {
      cleanBonus = Math.round(basePay * 0.25);
    } else if (params.cleanPercent >= 99.0) {
      cleanBonus = Math.round(basePay * 0.14);
    } else {
      cleanBonus = Math.round(basePay * 0.05);
    }

    // Speed bonus (extra generous if Express deadline met)
    let speedBonus = 0;
    if (params.order.timeLimitSec !== null) {
      const remaining = params.order.timeLimitSec - params.elapsedSec;
      speedBonus = remaining >= 0 ? Math.round(70 + remaining * 2.4) : 15;
    } else {
      speedBonus = Math.max(10, Math.round(95 - params.elapsedSec * 1.15));
    }

    const clumpsPopped = params.clumpsPopped ?? 0;
    const clumpBonus = Math.round(params.clumpBonusCash ?? 0);
    const waxBonus = (params.waxScore ?? 0) >= 6 ? Math.round(18 + Math.min(42, (params.waxScore ?? 0) * 0.6)) : 0;
    const comboBonus = (params.maxCombo ?? 0) >= 3 ? Math.round((params.maxCombo ?? 0) * 6) : 0;

    // Tips: Garage Level 3 (+30%), Nano-shampoo Lv3 (+15%), Charisma (+5%/lv), Styling
    const garageTipMult = params.garageLevel === 3 ? 0.30 : params.garageLevel === 2 ? 0.12 : 0.04;
    const shampooTipMult = params.foamGenLv >= 3 ? 0.15 : 0;
    const charismaTipMult = params.charismaLv * 0.05;
    const tips = Math.round(
      basePay * (garageTipMult + shampooTipMult + charismaTipMult + params.customTipBoost)
    );

    // Pro mode resource deduction (water & chemical consumption)
    const resourceCost = params.proMode ? Math.min(Math.round(basePay * 0.25), Math.round(params.waterUnitsUsed * 0.55)) : 0;

    const totalNet = Math.max(
      25,
      basePay + cleanBonus + speedBonus + clumpBonus + waxBonus + comboBonus + tips - resourceCost
    );

    return {
      carName: params.carName,
      orderTitle: params.order.orderTitle,
      cleanPercent: params.cleanPercent,
      elapsedSec: params.elapsedSec,
      basePay,
      cleanBonus,
      speedBonus,
      clumpsPopped,
      clumpBonus,
      waxBonus,
      comboBonus,
      tips,
      resourceCost,
      totalNet,
      proMode: params.proMode,
    };
  }
}
