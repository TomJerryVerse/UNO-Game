import React from 'react';
import type { FlyingCardAnim, GameEventBanner } from '../game/types';
import { UnoCardSvg } from './UnoCardSvg';
import { F4TName } from './F4TProfile';

const ORIGIN_OFFSETS: Record<FlyingCardAnim['from'], { x: string; y: string; r: string }> = {
  deck: { x: '-58px', y: '0px', r: '-12deg' },
  player: { x: '0px', y: 'min(220px, 31vh)', r: '14deg' },
  top: { x: '0px', y: 'max(-220px, -28vh)', r: '-16deg' },
  left: { x: 'max(-220px, -26vw)', y: '-12px', r: '-26deg' },
  right: { x: 'min(220px, 26vw)', y: '-12px', r: '26deg' },
};

const TARGET_OFFSETS: Record<FlyingCardAnim['to'], { x: string; y: string; r: string }> = {
  discard: { x: '0px', y: '0px', r: '-4deg' },
  player: { x: '0px', y: 'min(215px, 30vh)', r: '10deg' },
  top: { x: '0px', y: 'max(-215px, -28vh)', r: '-8deg' },
  left: { x: 'max(-215px, -25vw)', y: '-12px', r: '-20deg' },
  right: { x: 'min(215px, 25vw)', y: '-12px', r: '20deg' },
};

const CONFETTI_COLORS = ['#E13B33', '#F2B705', '#169C54', '#1E6FD9', '#FFF9EE', '#FFD859'];

interface TableFxLayerProps {
  flyingCards: FlyingCardAnim[];
  eventBanner: GameEventBanner | null;
  confettiBurstKey: number;
  inFree4Talk?: boolean;
  stageOffsetClassName?: string;
  bannerTopClassName?: string;
}

export const TableFxLayer: React.FC<TableFxLayerProps> = ({
  flyingCards,
  eventBanner,
  confettiBurstKey,
  inFree4Talk = false,
  stageOffsetClassName = '',
  bannerTopClassName = 'top-[15%] sm:top-[19%]',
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

  const bannerTextColor =
    eventBanner?.tone === 'yellow' || eventBanner?.tone === 'gold'
      ? '#14161C'
      : eventBanner?.tone === 'red' ||
        eventBanner?.tone === 'green' ||
        eventBanner?.tone === 'blue'
      ? '#FFFFFF'
      : '#FFD859';

  const hasF4tSubject = Boolean(eventBanner?.subjectF4tUserId && inFree4Talk);
  const nameAlign =
    eventBanner?.prefixText && !eventBanner?.suffixText
      ? 'left'
      : !eventBanner?.prefixText && eventBanner?.suffixText
      ? 'right'
      : 'center';

  return (
    <div
      className={`pointer-events-none fixed inset-0 z-30 overflow-hidden ${stageOffsetClassName}`}
      aria-hidden="true"
    >
      {/* Flying card arcs */}
      {flyingCards.map((anim) => {
        const from = ORIGIN_OFFSETS[anim.from];
        const to = TARGET_OFFSETS[anim.to];
        return (
          <div
            key={`fly-${anim.id}`}
            className="flying-card absolute left-1/2 top-1/2 -ml-9 -mt-[52px] w-[72px] h-[104px] drop-shadow-2xl"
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
          key={`banner-${eventBanner.id}`}
          className={`pop-banner absolute left-1/2 z-40 max-w-[92vw] overflow-hidden py-1 sm:py-1.5 rounded-xl border-[2.5px] sm:border-[3px] border-[#14161C] shadow-[0_4px_0_#14161C] font-f4t font-bold text-[13px] sm:text-[15px] leading-[20px] sm:leading-[22px] tracking-normal whitespace-nowrap ${bannerTopClassName} ${
            hasF4tSubject && nameAlign === 'right'
              ? 'pl-2 pr-3 sm:pl-2.5 sm:pr-4'
              : hasF4tSubject && nameAlign === 'left'
              ? 'pl-3 pr-2 sm:pl-4 sm:pr-2.5'
              : 'px-3 sm:px-4'
          } ${bannerToneClass}`}
        >
          {hasF4tSubject ? (
            <span className="inline-flex h-[22px] items-center justify-center gap-1.5">
              {eventBanner.prefixText && (
                <span className="inline-flex h-[22px] items-center leading-[22px]">
                  {eventBanner.prefixText}
                </span>
              )}
              <F4TName
                f4tUserId={eventBanner.subjectF4tUserId}
                inFree4Talk={inFree4Talk}
                fallbackName={eventBanner.subjectName ?? 'Player'}
                className="h-[22px] w-[82px] sm:w-[96px]"
                color={bannerTextColor}
                fontSize="15px"
                fontWeight="700"
                lineHeight="22px"
                textAlign={nameAlign}
                fontFamily="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif"
              />
              {eventBanner.suffixText && (
                <span className="inline-flex h-[22px] items-center leading-[22px]">
                  {eventBanner.suffixText}
                </span>
              )}
            </span>
          ) : (
            <span className="block truncate">{eventBanner.text}</span>
          )}
        </div>
      )}

      {/* Confetti burst */}
      {confettiBurstKey > 0 && (
        <div key={`confetti-${confettiBurstKey}`} className="absolute inset-0 flex items-center justify-center">
          {Array.from({ length: 28 }).map((_, i) => {
            const angle = (i / 28) * Math.PI * 2;
            const dist = 110 + (i % 4) * 55;
            const cx = Math.cos(angle) * dist;
            const cy = Math.sin(angle) * dist - 40;
            const cr = (i % 2 === 0 ? 1 : -1) * (180 + i * 24);
            return (
              <span
                key={`cp-${i}`}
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
