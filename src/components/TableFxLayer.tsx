import React from 'react';
import type { FlyingCardAnim, GameEventBanner } from '../game/types';
import { UnoCardSvg } from './UnoCardSvg';

const ORIGIN_OFFSETS: Record<FlyingCardAnim['from'], { x: string; y: string; r: string }> = {
  deck: { x: '-58px', y: '0px', r: '-12deg' },
  player: { x: '0px', y: '34vh', r: '14deg' },
  top: { x: '0px', y: '-30vh', r: '-16deg' },
  left: { x: '-36vw', y: '-15px', r: '-32deg' },
  right: { x: '36vw', y: '-15px', r: '32deg' },
};

const TARGET_OFFSETS: Record<FlyingCardAnim['to'], { x: string; y: string; r: string }> = {
  discard: { x: '0px', y: '0px', r: '-4deg' },
  player: { x: '0px', y: '33vh', r: '10deg' },
  top: { x: '0px', y: '-30vh', r: '-8deg' },
  left: { x: '-35vw', y: '-15px', r: '-24deg' },
  right: { x: '35vw', y: '-15px', r: '24deg' },
};

const CONFETTI_COLORS = ['#E13B33', '#F2B705', '#169C54', '#1E6FD9', '#FFF9EE', '#FFD859'];

interface TableFxLayerProps {
  flyingCards: FlyingCardAnim[];
  eventBanner: GameEventBanner | null;
  confettiBurstKey: number;
}

export const TableFxLayer: React.FC<TableFxLayerProps> = ({
  flyingCards,
  eventBanner,
  confettiBurstKey,
}) => {
  const bannerToneClass =
    eventBanner?.tone === 'red'
      ? 'bg-[#E13B33] text-white'
      : eventBanner?.tone === 'yellow' || eventBanner?.tone === 'gold'
      ? 'bg-[#F4BE2A] text-[#14161C]'
      : eventBanner?.tone === 'green'
      ? 'bg-[#169C54] text-white'
      : eventBanner?.tone === 'blue'
      ? 'bg-[#1E6FD9] text-white'
      : 'bg-[#1F1B2B] text-[#FFD859]';

  return (
    <div className="pointer-events-none fixed inset-0 z-30 overflow-hidden" aria-hidden="true">
      {/* Flying card arcs */}
      {flyingCards.map((anim) => {
        const from = ORIGIN_OFFSETS[anim.from];
        const to = TARGET_OFFSETS[anim.to];
        return (
          <div
            key={anim.id}
            className="flying-card fixed left-1/2 top-1/2 -ml-9 -mt-[52px] w-[72px] h-[104px] drop-shadow-2xl"
            style={
              {
                '--fx': from.x,
                '--fy': from.y,
                '--fr': from.r,
                '--tx': to.x,
                '--ty': to.y,
                '--tr': to.r,
              } as React.CSSProperties
            }
          >
            <UnoCardSvg card={anim.card} faceDown={anim.faceDown} />
          </div>
        );
      })}

      {/* Floating event banner */}
      {eventBanner && (
        <div
          key={eventBanner.id}
          className={`pop-banner fixed left-1/2 top-[16%] sm:top-[20%] z-40 max-w-[90vw] truncate px-4 sm:px-5 py-1.5 sm:py-2 rounded-xl border-[3px] border-[#14161C] shadow-[0_4px_0_#14161C] font-display font-bold text-sm sm:text-xl tracking-wide whitespace-nowrap ${bannerToneClass}`}
        >
          {eventBanner.text}
        </div>
      )}

      {/* Confetti burst */}
      {confettiBurstKey > 0 && (
        <div key={confettiBurstKey} className="fixed inset-0 flex items-center justify-center">
          {Array.from({ length: 28 }).map((_, i) => {
            const angle = (i / 28) * Math.PI * 2;
            const dist = 110 + (i % 4) * 55;
            const cx = Math.cos(angle) * dist;
            const cy = Math.sin(angle) * dist - 40;
            const cr = (i % 2 === 0 ? 1 : -1) * (180 + i * 24);
            return (
              <span
                key={i}
                className="confetti-piece absolute w-3 h-3 rounded-sm border border-[#14161C]"
                style={
                  {
                    backgroundColor: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
                    '--cx': `${Math.round(cx)}px`,
                    '--cy': `${Math.round(cy + 120)}px`,
                    '--cr': `${cr}deg`,
                  } as React.CSSProperties
                }
              />
            );
          })}
        </div>
      )}
    </div>
  );
};
