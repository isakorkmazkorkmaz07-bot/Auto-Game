import { useEffect } from 'react';
import { PaycheckReceipt } from '../economy/OrderSystem';

interface ReceiptModalProps {
  receipt: PaycheckReceipt;
  onNextClient: () => void;
}

export function ReceiptModal({ receipt, onNextClient }: ReceiptModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        onNextClient();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onNextClient]);

  return (
    <div
      data-modal="true"
      className="fixed inset-0 z-40 bg-black/80 flex items-center justify-center p-4 pointer-events-auto"
    >
      <div className="w-[min(460px,95vw)] bg-[#101723] border border-emerald-500/40 rounded-2xl overflow-hidden shadow-2xl">
        <div className="px-5 py-4 bg-[#0b1019] border-b border-white/10 flex items-center justify-between">
          <div>
            <div className="text-xs font-bold tracking-wider uppercase text-emerald-400">
              Заказ выполнен · Чек ATOMARKER
            </div>
            <div className="text-lg font-extrabold text-white mt-0.5">{receipt.carName}</div>
          </div>
          <div className="text-right font-mono tabular-nums">
            <div className="text-xs text-slate-400">Чистота</div>
            <div className="text-base font-extrabold text-sky-400">{receipt.cleanPercent.toFixed(1)}%</div>
          </div>
        </div>

        <div className="p-5 flex flex-col gap-3">
          <div className="text-xs font-semibold text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-2">
            {receipt.orderTitle} · Время: {receipt.elapsedSec.toFixed(1)} сек
          </div>

          <div className="flex flex-col gap-2 text-sm border-y border-white/10 py-3 font-mono tabular-nums">
            <div className="flex justify-between text-slate-200">
              <span>Базовая ставка заказа</span>
              <span>+${receipt.basePay}</span>
            </div>
            <div className="flex justify-between text-sky-300">
              <span>Бонус за чистоту ({receipt.cleanPercent.toFixed(1)}%)</span>
              <span>+${receipt.cleanBonus}</span>
            </div>
            <div className="flex justify-between text-emerald-300">
              <span>Бонус за скорость</span>
              <span>+${receipt.speedBonus}</span>
            </div>
            {receipt.clumpBonus > 0 && (
              <div className="flex justify-between text-orange-300">
                <span>Сбито комков грязи ({receipt.clumpsPopped})</span>
                <span>+${receipt.clumpBonus}</span>
              </div>
            )}
            {receipt.waxBonus > 0 && (
              <div className="flex justify-between text-yellow-300">
                <span>Полировка воском</span>
                <span>+${receipt.waxBonus}</span>
              </div>
            )}
            {receipt.comboBonus > 0 && (
              <div className="flex justify-between text-fuchsia-300">
                <span>Бонус за комбо-серию</span>
                <span>+${receipt.comboBonus}</span>
              </div>
            )}
            <div className="flex justify-between text-amber-300">
              <span>Чаевые клиента (Бокс + Навыки)</span>
              <span>+${receipt.tips}</span>
            </div>
            {receipt.proMode && (
              <div className="flex justify-between text-rose-400">
                <span>Расход воды и автохимии</span>
                <span>-${receipt.resourceCost}</span>
              </div>
            )}
          </div>

          <div className="flex items-baseline justify-between pt-1">
            <span className="text-sm font-bold text-slate-200 uppercase tracking-wide">Зачислено на счёт</span>
            <span className="text-2xl font-extrabold font-mono tabular-nums text-emerald-400">
              +${receipt.totalNet}
            </span>
          </div>

          <button
            type="button"
            onClick={onNextClient}
            className="mt-2 w-full py-3.5 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm sm:text-base font-extrabold min-h-[50px] cursor-pointer transition-colors"
          >
            Следующий клиент [Enter]
          </button>
        </div>
      </div>
    </div>
  );
}
