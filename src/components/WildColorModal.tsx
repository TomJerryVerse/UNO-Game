import React from 'react';
import type { CardColor } from '../game/types';
import { ColorShapeMark, SUIT_PALETTE } from './UnoCardSvg';
import { X } from 'lucide-react';

interface WildColorModalProps {
  isWild4: boolean;
  onPick: (color: CardColor) => void;
  onCancel: () => void;
}

const OPTIONS: CardColor[] = ['red', 'yellow', 'green', 'blue'];

export const WildColorModal: React.FC<WildColorModalProps> = ({ isWild4, onPick, onCancel }) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/65 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Choose a wild color"
    >
      <div className="relative my-auto max-h-[88dvh] w-full max-w-[340px] overflow-y-auto rounded-2xl border-[3px] border-[#14161C] bg-[#FFF9EE] p-4 sm:p-5 text-[#14161C] shadow-[0_8px_0_#14161C]">
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel Wild card"
          className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[#14161C] bg-[#EFE3CA] text-[#14161C] hover:bg-[#E5D4B3] cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        <h2 className="font-display text-2xl font-bold text-center">
          {isWild4 ? 'Wild +4 Color' : 'Pick a Color'}
        </h2>
        <p className="mt-0.5 text-center text-xs font-semibold text-[#5C4B38]">
          {isWild4 ? 'Next player draws 4 & you pick the suit' : 'Choose the next active color'}
        </p>

        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-3">
          {OPTIONS.map((color) => {
            const pal = SUIT_PALETTE[color];
            return (
              <button
                key={color}
                type="button"
                onClick={() => onPick(color)}
                aria-label={`Choose ${pal.label}`}
                className="tactile-btn flex flex-col items-center justify-center gap-1.5 rounded-2xl border-[3px] border-[#14161C] py-3.5 sm:py-5 shadow-[0_5px_0_#14161C] cursor-pointer hover:brightness-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F4BE2A]"
                style={{ backgroundColor: pal.main, color: pal.ink }}
              >
                <span className="flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-full border-2 border-[#14161C] bg-[#FFF9EE]">
                  <ColorShapeMark color={color} size={22} />
                </span>
                <span className="font-display text-base sm:text-lg font-bold tracking-wide">{pal.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
