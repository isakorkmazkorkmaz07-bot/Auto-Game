import { useState } from 'react';
import {
  EquipmentState,
  HELPER_CATALOG,
  HelperId,
  HelpersState,
  HelperUpgradeStat,
  SkillState,
} from '../economy/OrderSystem';
import { RimStyle } from '../entities/CarBuilder';
import { GarageLevel } from '../environment/GarageBuilder';
import { DecalStyle } from '../graphics/TextureGenerator';

export interface ShopModalProps {
  cash: number;
  garageLevel: GarageLevel;
  autoDryer: boolean;
  proMode: boolean;
  equipment: EquipmentState;
  skills: SkillState;
  helpers: HelpersState;
  ownedPaints: string[];
  activePaint: string;
  ownedDecals: DecalStyle[];
  activeDecal: DecalStyle;
  ownedRims: RimStyle[];
  activeRim: RimStyle;
  onClose: () => void;
  onBuyEquipment: (key: keyof EquipmentState, price: number) => void;
  onBuySkill: (key: keyof SkillState, price: number) => void;
  onHireHelper: (id: HelperId, price: number) => void;
  onUpgradeHelper: (id: HelperId, stat: HelperUpgradeStat, price: number) => void;
  onUpgradeGarage: (nextLevel: GarageLevel, price: number) => void;
  onBuyAutoDryer: (price: number) => void;
  onToggleProMode: () => void;
  onSelectPaint: (id: string, price: number) => void;
  onSelectDecal: (id: DecalStyle, price: number) => void;
  onSelectRim: (id: RimStyle, price: number) => void;
}

type TabId = 'equipment' | 'skills' | 'helpers' | 'garage' | 'custom';

const EQUIPMENT_ITEMS: {
  key: keyof EquipmentState;
  title: string;
  levels: string[];
  desc: string;
  max: number;
  cost: (nextLv: number) => number;
}[] = [
  {
    key: 'nozzle',
    title: 'Форсунка пистолета',
    levels: ['Ур.1 Стандарт', 'Ур.2 Веерная', 'Ур.3 Турбо-фреза'],
    desc: 'Увеличивает ширину факела и ударную силу водяной струи.',
    max: 3,
    cost: (next) => (next === 2 ? 180 : 420),
  },
  {
    key: 'foamGen',
    title: 'Пеногенератор',
    levels: ['Ур.1 Базовый', 'Ур.2 Густая пена', 'Ур.3 Нано-шампунь (+15% чаевые)'],
    desc: 'Ускоряет растворение глины. На 3 уровне даёт +15% чаевых за блеск.',
    max: 3,
    cost: (next) => (next === 2 ? 210 : 480),
  },
  {
    key: 'tank',
    title: 'Бак и давление',
    levels: ['Ур.1 Базовый напор', 'Ур.2 Усиленный насос', 'Ур.3 Про-станция'],
    desc: 'Увеличивает дальность струи до 9.8 м и напор смыва грязи.',
    max: 3,
    cost: (next) => (next === 2 ? 160 : 360),
  },
  {
    key: 'dryer',
    title: 'Турбо-сушилка воздуха',
    levels: ['Закрыто', 'Ур.1 Компакт-фен', 'Ур.2 Профи-турбина', 'Ур.3 Вихревой обдув'],
    desc: 'Открывает режим обдува [4] для быстрого снятия разводов и остатков влаги.',
    max: 3,
    cost: (next) => (next === 1 ? 190 : next === 2 ? 320 : 520),
  },
];

const SKILL_ITEMS: {
  key: keyof SkillState;
  title: string;
  desc: string;
  max: number;
  cost: (nextLv: number) => number;
}[] = [
  {
    key: 'moveSpeed',
    title: 'Скорость шага',
    desc: 'Позволяет быстрее обходить крупные внедорожники и фургоны (+10% за ур.).',
    max: 4,
    cost: (next) => 110 * next,
  },
  {
    key: 'washMastery',
    title: 'Мастерство мойки',
    desc: 'Увеличивает эффективность и радиус очистки каждого прохода (+12% за ур.).',
    max: 4,
    cost: (next) => 130 * next,
  },
  {
    key: 'charisma',
    title: 'Харизма и сервис',
    desc: 'Повышает базовый чек (+8%), чаевые (+5%) и шанс появления VIP-заказов.',
    max: 4,
    cost: (next) => 150 * next,
  },
  {
    key: 'eagleEye',
    title: 'Навык «Орлиный глаз»',
    desc: 'Автоматически подсвечивает оставшиеся пятна грязи на кузове, когда чистота достигает 90%.',
    max: 1,
    cost: () => 280,
  },
];

const GARAGE_LEVELS: {
  level: GarageLevel;
  name: string;
  desc: string;
  bonus: string;
  price: number;
}[] = [
  {
    level: 1,
    name: 'Уровень 1 — Старый гараж',
    desc: 'Тусклый индустриальный свет, потёртый бетон и базовые стеллажи.',
    bonus: '+4% базовых чаевых',
    price: 0,
  },
  {
    level: 2,
    name: 'Уровень 2 — Профи-бокс',
    desc: 'Яркие LED-панели, эпоксидный наливной пол с разметкой, новые стеллажи и неон.',
    bonus: '+12% чаевых + больше VIP-заказов',
    price: 650,
  },
  {
    level: 3,
    name: 'Уровень 3 — Детейлинг-центр ATOMARKER VIP',
    desc: 'Зеркальный тёмный пол, потолочные соты (hex-lights) и премиальная отделка.',
    bonus: 'Автоматический бонус +30% к чаевым',
    price: 1500,
  },
];

const PAINTS = [
  { id: '#c81e28', name: 'Crimson', price: 0 },
  { id: '#1d4ed8', name: 'Sapphire', price: 0 },
  { id: '#e2e8f0', name: 'Pearl White', price: 0 },
  { id: '#059669', name: 'Emerald', price: 120 },
  { id: '#ea580c', name: 'Racing Orange', price: 150 },
  { id: '#18181b', name: 'Obsidian', price: 180 },
  { id: '#6d28d9', name: 'Midnight', price: 220 },
  { id: '#ca8a04', name: 'Liquid Gold', price: 320 },
];

const DECALS: { id: DecalStyle; name: string; price: number; color: string }[] = [
  { id: 'none', name: 'Без декалей', price: 0, color: '#334155' },
  { id: 'stripe', name: 'Двойные полосы', price: 140, color: '#f8fafc' },
  { id: 'atom_pro', name: 'ATOMARKER Pro', price: 240, color: '#0ea5e9' },
  { id: 'racing_vip', name: 'ATOMARKER Gold', price: 380, color: '#f59e0b' },
];

const RIMS: { id: RimStyle; name: string; price: number; color: string }[] = [
  { id: 'standard', name: 'Базовые диски', price: 0, color: '#94a3b8' },
  { id: 'sport_5', name: 'Sport 5-Spoke', price: 190, color: '#cbd5e1' },
  { id: 'turbo_mesh', name: 'Turbo 10-Mesh', price: 290, color: '#e2e8f0' },
  { id: 'forged_gold', name: 'Forged Gold VIP', price: 450, color: '#d4a644' },
];

export function ShopModal(props: ShopModalProps) {
  const [tab, setTab] = useState<TabId>('equipment');

  const hiredCount = HELPER_CATALOG.filter((h) => props.helpers[h.id].hired).length;

  const tabs: { id: TabId; label: string }[] = [
    { id: 'equipment', label: 'Оборудование' },
    { id: 'skills', label: 'Навыки' },
    { id: 'helpers', label: `Персонал (${hiredCount}/3)` },
    { id: 'garage', label: 'Гараж' },
    { id: 'custom', label: 'Тюнинг' },
  ];

  return (
    <div
      data-modal="true"
      className="fixed inset-0 z-40 bg-black/80 flex items-center justify-center p-2 sm:p-4 pointer-events-auto"
    >
      <div className="w-[min(940px,98vw)] max-h-[92vh] bg-[#101723] border border-white/15 rounded-2xl flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-white/10 bg-[#0b1019]">
          <div className="flex items-center gap-3">
            <div className="text-base sm:text-lg font-extrabold tracking-wide text-white">
              ПЛАНШЕТ <span className="text-amber-400">ATOMARKER</span>
            </div>
            <div className="bg-amber-500/15 border border-amber-500/40 rounded-lg px-2.5 py-1 font-mono tabular-nums font-bold text-sm text-amber-400">
              ${props.cash}
            </div>
          </div>

          <button
            type="button"
            onClick={props.onClose}
            className="border border-white/20 bg-white/10 hover:bg-white/20 text-white rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold min-h-[44px] cursor-pointer"
          >
            Закрыть [E]
          </button>
        </div>

        {/* Large Touch-Friendly Tabs */}
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 px-4 py-2.5 bg-[#0d1420] border-b border-white/10">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`min-h-[46px] px-2 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                tab === t.id
                  ? 'bg-sky-600 text-white border border-sky-400'
                  : 'bg-[#161f2e] text-slate-300 border border-white/10 hover:bg-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex flex-col gap-4">
          {tab === 'equipment' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {EQUIPMENT_ITEMS.map((item) => {
                const lv = props.equipment[item.key];
                const isMax = lv >= item.max;
                const nextPrice = item.cost(lv + 1);
                const levelLabel = item.levels[Math.min(lv, item.levels.length - 1)];
                return (
                  <div
                    key={item.key}
                    className="bg-[#161f2e] border border-white/10 rounded-xl p-4 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <div className="text-sm sm:text-base font-bold text-white">{item.title}</div>
                        <div className="font-mono text-xs text-sky-400 whitespace-nowrap font-semibold">
                          {lv}/{item.max}
                        </div>
                      </div>
                      <div className="text-xs font-semibold text-amber-300 mb-1.5">{levelLabel}</div>
                      <div className="text-xs text-slate-300 leading-relaxed">{item.desc}</div>
                    </div>
                    <button
                      type="button"
                      disabled={isMax || props.cash < nextPrice}
                      onClick={() => props.onBuyEquipment(item.key, nextPrice)}
                      className="w-full py-3 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:bg-white/10 disabled:text-slate-400 text-white text-xs sm:text-sm font-bold min-h-[46px] cursor-pointer disabled:cursor-not-allowed tabular-nums"
                    >
                      {isMax ? 'Максимальный уровень' : `Улучшить за $${nextPrice}`}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'skills' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {SKILL_ITEMS.map((sk) => {
                const lv = props.skills[sk.key];
                const isMax = lv >= sk.max;
                const price = sk.cost(lv + 1);
                return (
                  <div
                    key={sk.key}
                    className="bg-[#161f2e] border border-white/10 rounded-xl p-4 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-1.5">
                        <div className="text-sm sm:text-base font-bold text-white">{sk.title}</div>
                        <div className="font-mono text-xs text-emerald-400 whitespace-nowrap font-semibold">
                          Ур. {lv}/{sk.max}
                        </div>
                      </div>
                      <div className="text-xs text-slate-300 leading-relaxed">{sk.desc}</div>
                    </div>
                    <button
                      type="button"
                      disabled={isMax || props.cash < price}
                      onClick={() => props.onBuySkill(sk.key, price)}
                      className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-white/10 disabled:text-slate-400 text-white text-xs sm:text-sm font-bold min-h-[46px] cursor-pointer disabled:cursor-not-allowed tabular-nums"
                    >
                      {isMax ? 'Изучено полностью' : `Изучить за $${price}`}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'helpers' && (
            <div className="flex flex-col gap-3.5">
              <div className="bg-[#0d1420] border border-sky-500/25 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                  Нанятые помощники сразу выходят в бокс, сами обходят машины, наносят пену и смывают грязь вместе с вами.
                </div>
                <div className="font-mono text-xs font-bold text-sky-400 bg-sky-500/15 border border-sky-400/30 rounded-lg px-2.5 py-1 whitespace-nowrap">
                  Активно: {hiredCount} / {HELPER_CATALOG.length}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3">
                {HELPER_CATALOG.map((h) => {
                  const prog = props.helpers[h.id];
                  const maxLv = 4;
                  const nextSpeedCost = h.speedCost(prog.speed + 1);
                  const nextPowerCost = h.powerCost(prog.power + 1);

                  return (
                    <div
                      key={h.id}
                      className={`rounded-xl p-4 border flex flex-col gap-3.5 ${
                        prog.hired
                          ? 'bg-[#161f2e] border-sky-500/40'
                          : 'bg-[#161f2e] border-white/10'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div
                            className="w-10 h-10 rounded-xl border border-white/25 shrink-0 flex items-center justify-center font-extrabold text-sm text-slate-950"
                            style={{ background: h.accentColor }}
                          >
                            {h.name.slice(0, 1)}
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm sm:text-base font-bold text-white">{h.name}</span>
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-white/10 text-slate-200">
                                {h.role}
                              </span>
                              {prog.hired && (
                                <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-300">
                                  В бригаде
                                </span>
                              )}
                            </div>
                            <div className="text-xs font-semibold text-amber-300 mt-0.5">
                              Инструмент: {h.toolLabel}
                            </div>
                            <div className="text-xs text-slate-300 mt-1 leading-relaxed">{h.desc}</div>
                          </div>
                        </div>

                        {!prog.hired && (
                          <button
                            type="button"
                            disabled={props.cash < h.hirePrice}
                            onClick={() => props.onHireHelper(h.id, h.hirePrice)}
                            className="sm:w-48 shrink-0 py-3 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:bg-white/10 disabled:text-slate-400 text-white text-xs sm:text-sm font-bold min-h-[46px] cursor-pointer disabled:cursor-not-allowed tabular-nums"
                          >
                            Нанять за ${h.hirePrice}
                          </button>
                        )}
                      </div>

                      {prog.hired && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-white/10">
                          {/* Speed upgrade */}
                          <div className="bg-[#0e1522] border border-white/10 rounded-xl p-3 flex flex-col justify-between gap-2.5">
                            <div>
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-slate-100">Скорость работы</span>
                                <span className="font-mono text-xs font-bold text-sky-400">
                                  Ур. {prog.speed}/{maxLv}
                                </span>
                              </div>
                              <div className="grid grid-cols-4 gap-1 mt-2">
                                {[1, 2, 3, 4].map((lv) => (
                                  <div
                                    key={lv}
                                    className={`h-1.5 rounded ${
                                      lv <= prog.speed ? 'bg-sky-400' : 'bg-white/10'
                                    }`}
                                  />
                                ))}
                              </div>
                              <div className="text-[11px] text-slate-400 mt-1.5">
                                Быстрее бегает вокруг авто и чаще меняет зоны.
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={prog.speed >= maxLv || props.cash < nextSpeedCost}
                              onClick={() => props.onUpgradeHelper(h.id, 'speed', nextSpeedCost)}
                              className="w-full py-2.5 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:bg-white/10 disabled:text-slate-400 text-white text-xs font-bold min-h-[40px] cursor-pointer disabled:cursor-not-allowed tabular-nums"
                            >
                              {prog.speed >= maxLv ? 'Максимум' : `Ускорить за $${nextSpeedCost}`}
                            </button>
                          </div>

                          {/* Power upgrade */}
                          <div className="bg-[#0e1522] border border-white/10 rounded-xl p-3 flex flex-col justify-between gap-2.5">
                            <div>
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-slate-100">Мощность и радиус</span>
                                <span className="font-mono text-xs font-bold text-amber-400">
                                  Ур. {prog.power}/{maxLv}
                                </span>
                              </div>
                              <div className="grid grid-cols-4 gap-1 mt-2">
                                {[1, 2, 3, 4].map((lv) => (
                                  <div
                                    key={lv}
                                    className={`h-1.5 rounded ${
                                      lv <= prog.power ? 'bg-amber-400' : 'bg-white/10'
                                    }`}
                                  />
                                ))}
                              </div>
                              <div className="text-[11px] text-slate-400 mt-1.5">
                                Шире факел, сильнее напор смыва и выше дальность до крыши.
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={prog.power >= maxLv || props.cash < nextPowerCost}
                              onClick={() => props.onUpgradeHelper(h.id, 'power', nextPowerCost)}
                              className="w-full py-2.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-white/10 disabled:text-slate-400 text-white text-xs font-bold min-h-[40px] cursor-pointer disabled:cursor-not-allowed tabular-nums"
                            >
                              {prog.power >= maxLv ? 'Максимум' : `Усилить за $${nextPowerCost}`}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'garage' && (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 gap-3">
                {GARAGE_LEVELS.map((g) => {
                  const unlocked = props.garageLevel >= g.level;
                  const isNext = props.garageLevel + 1 === g.level;
                  return (
                    <div
                      key={g.level}
                      className={`rounded-xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        props.garageLevel === g.level
                          ? 'bg-sky-950/40 border-sky-400'
                          : unlocked
                            ? 'bg-[#161f2e] border-emerald-500/40'
                            : 'bg-[#161f2e] border-white/10'
                      }`}
                    >
                      <div className="flex-1">
                        <div className="text-sm sm:text-base font-bold text-white">{g.name}</div>
                        <div className="text-xs text-slate-300 mt-1">{g.desc}</div>
                        <div className="text-xs font-semibold text-amber-400 mt-1.5">{g.bonus}</div>
                      </div>
                      <div className="sm:w-48">
                        {unlocked ? (
                          <div className="w-full py-3 px-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-bold text-center">
                            {props.garageLevel === g.level ? 'Текущий бокс' : 'Открыто'}
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={!isNext || props.cash < g.price}
                            onClick={() => props.onUpgradeGarage(g.level, g.price)}
                            className="w-full py-3 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:bg-white/10 disabled:text-slate-400 text-white text-xs sm:text-sm font-bold min-h-[46px] cursor-pointer disabled:cursor-not-allowed tabular-nums"
                          >
                            {isNext ? `Обновить за $${g.price}` : `Нужен ур. ${g.level - 1}`}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Auto Dryer */}
                <div className="bg-[#161f2e] border border-white/10 rounded-xl p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-sm sm:text-base font-bold text-white">Авто-сушилка бокса</div>
                    <div className="text-xs text-slate-300 mt-1 leading-relaxed">
                      Потолочные турбины автоматически досушивают и убирают последние 2–3% разводов, когда кузов почти чист.
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={props.autoDryer || props.cash < 580}
                    onClick={() => props.onBuyAutoDryer(580)}
                    className="w-full py-3 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:bg-white/10 disabled:text-slate-400 text-white text-xs sm:text-sm font-bold min-h-[46px] cursor-pointer disabled:cursor-not-allowed tabular-nums"
                  >
                    {props.autoDryer ? 'Установлена в боксе' : 'Установить за $580'}
                  </button>
                </div>

                {/* Pro Mode Toggle */}
                <div className="bg-[#161f2e] border border-white/10 rounded-xl p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-sm sm:text-base font-bold text-white">Профи-режим расхода</div>
                    <div className="text-xs text-slate-300 mt-1 leading-relaxed">
                      Включает учёт расхода воды и химии в чеке: чем точнее вы моете без лишнего полива, тем меньше издержки.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={props.onToggleProMode}
                    className={`w-full py-3 px-4 rounded-xl text-xs sm:text-sm font-bold min-h-[46px] cursor-pointer border ${
                      props.proMode
                        ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                        : 'bg-white/5 border-white/15 text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    {props.proMode ? 'Профи-режим: ВКЛЮЧЁН' : 'Профи-режим: ВЫКЛЮЧЕН'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'custom' && (
            <div className="flex flex-col gap-5">
              <div>
                <div className="text-sm font-bold text-slate-100 mb-2">
                  Автоэмаль кузова (+5% к чаевым за нестандартный цвет)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {PAINTS.map((p) => {
                    const owned = props.ownedPaints.includes(p.id);
                    const active = props.activePaint === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => props.onSelectPaint(p.id, p.price)}
                        className={`rounded-xl p-3 border flex flex-col items-center gap-2 text-xs font-semibold cursor-pointer min-h-[96px] ${
                          active
                            ? 'border-amber-400 bg-amber-500/15 text-white'
                            : 'border-white/10 bg-[#161f2e] text-slate-200'
                        }`}
                      >
                        <div className="w-8 h-8 rounded-full border-2 border-white/35" style={{ background: p.id }} />
                        <span>{p.name}</span>
                        <span className={`font-mono text-[11px] ${owned ? 'text-emerald-400' : 'text-amber-400'}`}>
                          {active ? 'Выбрано' : owned ? 'Куплено' : `$${p.price}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-sm font-bold text-slate-100 mb-2">
                  Фирменные декали ATOMARKER (+10% к чаевым)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {DECALS.map((d) => {
                    const owned = props.ownedDecals.includes(d.id);
                    const active = props.activeDecal === d.id;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => props.onSelectDecal(d.id, d.price)}
                        className={`rounded-xl p-3 border flex flex-col items-center gap-2 text-xs font-semibold cursor-pointer min-h-[96px] ${
                          active
                            ? 'border-amber-400 bg-amber-500/15 text-white'
                            : 'border-white/10 bg-[#161f2e] text-slate-200'
                        }`}
                      >
                        <div className="w-8 h-8 rounded-full border-2 border-white/35" style={{ background: d.color }} />
                        <span>{d.name}</span>
                        <span className={`font-mono text-[11px] ${owned ? 'text-emerald-400' : 'text-amber-400'}`}>
                          {active ? 'Активно' : owned ? 'Куплено' : `$${d.price}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-sm font-bold text-slate-100 mb-2">
                  Колёсные диски (+15% к чаевым)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {RIMS.map((r) => {
                    const owned = props.ownedRims.includes(r.id);
                    const active = props.activeRim === r.id;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => props.onSelectRim(r.id, r.price)}
                        className={`rounded-xl p-3 border flex flex-col items-center gap-2 text-xs font-semibold cursor-pointer min-h-[96px] ${
                          active
                            ? 'border-amber-400 bg-amber-500/15 text-white'
                            : 'border-white/10 bg-[#161f2e] text-slate-200'
                        }`}
                      >
                        <div className="w-8 h-8 rounded-full border-2 border-white/35" style={{ background: r.color }} />
                        <span>{r.name}</span>
                        <span className={`font-mono text-[11px] ${owned ? 'text-emerald-400' : 'text-amber-400'}`}>
                          {active ? 'Установлено' : owned ? 'Куплено' : `$${r.price}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
