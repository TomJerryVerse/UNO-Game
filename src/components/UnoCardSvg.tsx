import React, { useId } from 'react';
import type { Card, CardColor, CardSuit } from '../game/types';

export const SUIT_PALETTE: Record<
  CardSuit,
  { main: string; deep: string; light: string; ink: string; label: string }
> = {
  red: { main: '#E13B33', deep: '#A7221B', light: '#FF7068', ink: '#FFFFFF', label: 'Red' },
  yellow: { main: '#F2B705', deep: '#C08A00', light: '#FFE066', ink: '#1D180C', label: 'Yellow' },
  green: { main: '#169C54', deep: '#0E6B38', light: '#4ADE80', ink: '#FFFFFF', label: 'Green' },
  blue: { main: '#1E6FD9', deep: '#124A97', light: '#60A5FA', ink: '#FFFFFF', label: 'Blue' },
  wild: { main: '#1F1B2B', deep: '#110F18', light: '#3A334F', ink: '#FFF9EE', label: 'Wild' },
};

// Accessible geometric suit emblem (unique shape per color!)
export const ColorShapeMark: React.FC<{ color: CardColor; size?: number; className?: string }> = ({
  color,
  size = 16,
  className = '',
}) => {
  const fill = SUIT_PALETTE[color].main;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={className} aria-hidden="true">
      {color === 'red' && (
        <path
          d="M12 2.5 21.5 12 12 21.5 2.5 12Z"
          fill={fill}
          stroke="#14161C"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
      )}
      {color === 'yellow' && (
        <path
          d="M12 2 14.9 8.6 22 9.3 16.6 14 18.2 21 12 17.3 5.8 21 7.4 14 2 9.3 9.1 8.6Z"
          fill={fill}
          stroke="#14161C"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      )}
      {color === 'green' && (
        <path
          d="M12 2.5C7 6.5 4 10.6 4 14.5a8 8 0 0 0 16 0c0-3.9-3-8-8-12Z"
          fill={fill}
          stroke="#14161C"
          strokeWidth="2.1"
          strokeLinejoin="round"
        />
      )}
      {color === 'blue' && (
        <circle
          cx="12"
          cy="12"
          r="8.8"
          fill={fill}
          stroke="#14161C"
          strokeWidth="2.2"
        />
      )}
    </svg>
  );
};

interface UnoCardSvgProps {
  card?: Card;
  faceDown?: boolean;
  className?: string;
  chosenColor?: CardColor;
  highlight?: boolean;
}

function cornerSymbol(value: Card['value']): string {
  if (value === 'skip') return '⊘';
  if (value === 'reverse') return '⇄';
  if (value === 'draw2') return '+2';
  if (value === 'wild') return 'W';
  if (value === 'wild4') return '+4';
  return value;
}

function renderCornerGlyph(value: Card['value'], fill: string, stroke: string) {
  if (value === 'skip') {
    return (
      <g>
        <circle cx="0" cy="0" r="9.5" fill="none" stroke={stroke} strokeWidth="5.2" />
        <line x1="-6.8" y1="6.8" x2="6.8" y2="-6.8" stroke={stroke} strokeWidth="5.2" strokeLinecap="round" />
        <circle cx="0" cy="0" r="9.5" fill="none" stroke={fill} strokeWidth="2.8" />
        <line x1="-6.8" y1="6.8" x2="6.8" y2="-6.8" stroke={fill} strokeWidth="2.8" strokeLinecap="round" />
      </g>
    );
  }
  if (value === 'reverse') {
    return (
      <g transform="scale(0.88)">
        <path
          d="M-10 -3 H6 M2 -8 L8 -3 L2 2"
          fill="none"
          stroke={stroke}
          strokeWidth="5.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M10 5 H-6 M-2 0 L-8 5 L-2 10"
          fill="none"
          stroke={stroke}
          strokeWidth="5.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M-10 -3 H6 M2 -8 L8 -3 L2 2"
          fill="none"
          stroke={fill}
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M10 5 H-6 M-2 0 L-8 5 L-2 10"
          fill="none"
          stroke={fill}
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    );
  }
  return (
    <text
      x="0"
      y="7"
      textAnchor="middle"
      fontFamily="Fredoka, Plus Jakarta Sans, sans-serif"
      fontWeight="700"
      fontSize={value.length > 1 ? '18' : '21'}
      fill={fill}
      stroke={stroke}
      strokeWidth="3.5"
      paintOrder="stroke fill"
      strokeLinejoin="round"
    >
      {cornerSymbol(value)}
    </text>
  );
}

function renderCenterArt(card: Card, suit: CardSuit) {
  const pal = SUIT_PALETTE[suit];

  if (card.value === 'wild') {
    return (
      <g transform="translate(50 72)">
        {/* Crisp 4-quadrant geometric pinwheel */}
        <circle cx="0" cy="0" r="29" fill="#14161C" />
        <path d="M0 0 L0 -26 A26 26 0 0 1 26 0 Z" fill="#F2B705" stroke="#FFF9EE" strokeWidth="2" />
        <path d="M0 0 L26 0 A26 26 0 0 1 0 26 Z" fill="#169C54" stroke="#FFF9EE" strokeWidth="2" />
        <path d="M0 0 L0 26 A26 26 0 0 1 -26 0 Z" fill="#1E6FD9" stroke="#FFF9EE" strokeWidth="2" />
        <path d="M0 0 L-26 0 A26 26 0 0 1 0 -26 Z" fill="#E13B33" stroke="#FFF9EE" strokeWidth="2" />
        <circle cx="0" cy="0" r="7.5" fill="#FFF9EE" stroke="#14161C" strokeWidth="2.5" />
      </g>
    );
  }

  if (card.value === 'wild4') {
    return (
      <g transform="translate(50 72)">
        {/* Four fanned mini colored cards */}
        <rect x="-26" y="-22" width="22" height="32" rx="4" transform="rotate(-22 -15 -6)" fill="#E13B33" stroke="#14161C" strokeWidth="3" />
        <rect x="-12" y="-26" width="22" height="32" rx="4" transform="rotate(-8 -1 -10)" fill="#1E6FD9" stroke="#14161C" strokeWidth="3" />
        <rect x="2" y="-22" width="22" height="32" rx="4" transform="rotate(8 13 -6)" fill="#169C54" stroke="#14161C" strokeWidth="3" />
        <rect x="8" y="-12" width="22" height="32" rx="4" transform="rotate(22 19 4)" fill="#F2B705" stroke="#14161C" strokeWidth="3" />
        <text
          x="0"
          y="22"
          textAnchor="middle"
          fontFamily="Fredoka, Plus Jakarta Sans, sans-serif"
          fontWeight="700"
          fontSize="28"
          fill="#FFF9EE"
          stroke="#14161C"
          strokeWidth="6"
          paintOrder="stroke fill"
        >
          +4
        </text>
      </g>
    );
  }

  if (card.value === 'draw2') {
    return (
      <g transform="translate(50 72)">
        <rect x="-22" y="-24" width="27" height="38" rx="4.5" transform="rotate(-12 -8 -5)" fill={pal.main} stroke="#14161C" strokeWidth="3.2" />
        <rect x="-18" y="-20" width="19" height="30" rx="2.5" transform="rotate(-12 -8 -5)" fill="none" stroke="#FFF9EE" strokeWidth="2.2" />
        <rect x="-3" y="-12" width="27" height="38" rx="4.5" transform="rotate(10 10 7)" fill={pal.light} stroke="#14161C" strokeWidth="3.2" />
        <rect x="1" y="-8" width="19" height="30" rx="2.5" transform="rotate(10 10 7)" fill="none" stroke="#FFF9EE" strokeWidth="2.2" />
        <text
          x="0"
          y="23"
          textAnchor="middle"
          fontFamily="Fredoka, Plus Jakarta Sans, sans-serif"
          fontWeight="700"
          fontSize="29"
          fill={pal.main === '#F2B705' ? '#FFE066' : '#FFF9EE'}
          stroke="#14161C"
          strokeWidth="6"
          paintOrder="stroke fill"
        >
          +2
        </text>
      </g>
    );
  }

  if (card.value === 'skip') {
    return (
      <g transform="translate(50 72)">
        <circle cx="0" cy="0" r="24" fill="none" stroke="#14161C" strokeWidth="14" />
        <line x1="-17" y1="17" x2="17" y2="-17" stroke="#14161C" strokeWidth="14" strokeLinecap="round" />
        <circle cx="0" cy="0" r="24" fill="none" stroke={pal.main} strokeWidth="8.5" />
        <line x1="-17" y1="17" x2="17" y2="-17" stroke={pal.main} strokeWidth="8.5" strokeLinecap="round" />
      </g>
    );
  }

  if (card.value === 'reverse') {
    return (
      <g transform="translate(50 72)">
        {/* Bold double arrows */}
        <path
          d="M-21 -10 H12 M3 -21 L18 -10 L3 1"
          fill="none"
          stroke="#14161C"
          strokeWidth="12.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M21 12 H-12 M-3 1 L-18 12 L-3 23"
          fill="none"
          stroke="#14161C"
          strokeWidth="12.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M-21 -10 H12 M3 -21 L18 -10 L3 1"
          fill="none"
          stroke={pal.main}
          strokeWidth="7.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M21 12 H-12 M-3 1 L-18 12 L-3 23"
          fill="none"
          stroke={pal.main}
          strokeWidth="7.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    );
  }

  // Number card (0-9) with subtle underline on 6 and 9
  const needsBar = card.value === '6' || card.value === '9';
  return (
    <g transform="translate(50 72)">
      {/* Thick comic shadow */}
      <text
        x="3.5"
        y="22"
        textAnchor="middle"
        fontFamily="Fredoka, Plus Jakarta Sans, sans-serif"
        fontWeight="700"
        fontSize="62"
        fill="#14161C"
      >
        {card.value}
      </text>
      <text
        x="0"
        y="18.5"
        textAnchor="middle"
        fontFamily="Fredoka, Plus Jakarta Sans, sans-serif"
        fontWeight="700"
        fontSize="62"
        fill={pal.main}
        stroke="#14161C"
        strokeWidth="5.2"
        paintOrder="stroke fill"
        strokeLinejoin="round"
      >
        {card.value}
      </text>
      {needsBar && (
        <rect x="-15" y="25" width="30" height="5.5" rx="2.75" fill={pal.main} stroke="#14161C" strokeWidth="2.5" />
      )}
    </g>
  );
}

export const UnoCardSvg: React.FC<UnoCardSvgProps> = ({
  card,
  faceDown = false,
  className = '',
  chosenColor,
  highlight = false,
}) => {
  const rawUid = useId();
  const uid = rawUid.replace(/[^a-zA-Z0-9_-]/g, '');

  if (faceDown || !card) {
    return (
      <svg
        viewBox="0 0 100 144"
        className={`block w-full h-full select-none ${className}`}
        aria-hidden="true"
      >
        {/* Outer card stock */}
        <rect x="2" y="2" width="96" height="140" rx="13" fill="#FFF9EE" stroke="#14161C" strokeWidth="4" />
        {/* Deep obsidian face */}
        <rect x="8.5" y="8.5" width="83" height="127" rx="9" fill="#181A24" />
        {/* Inner golden pinstripe */}
        <rect x="13" y="13" width="74" height="118" rx="6.5" fill="none" stroke="rgba(244,190,42,0.35)" strokeWidth="1.8" />
        {/* Subtle 4-color corner triangles */}
        <path d="M13 28 L28 13 L13 13 Z" fill="#E13B33" />
        <path d="M87 28 L72 13 L87 13 Z" fill="#F2B705" />
        <path d="M13 116 L28 131 L13 131 Z" fill="#1E6FD9" />
        <path d="M87 116 L72 131 L87 131 Z" fill="#169C54" />
        {/* Tilted coral-gold oval emblem */}
        <ellipse cx="50" cy="72" rx="34" ry="50" transform="rotate(24 50 72)" fill="#E13B33" stroke="#FFF9EE" strokeWidth="3.5" />
        <ellipse cx="50" cy="72" rx="28" ry="43" transform="rotate(24 50 72)" fill="#C62B23" stroke="rgba(244,190,42,0.65)" strokeWidth="2" />
        {/* Bold tilted UNO lettering */}
        <g transform="translate(50 75) rotate(-14)">
          <text
            x="2.5"
            y="8"
            textAnchor="middle"
            fontFamily="Fredoka, Plus Jakarta Sans, sans-serif"
            fontWeight="700"
            fontSize="30"
            letterSpacing="-0.5"
            fill="#14161C"
          >
            UNO
          </text>
          <text
            x="0"
            y="5.5"
            textAnchor="middle"
            fontFamily="Fredoka, Plus Jakarta Sans, sans-serif"
            fontWeight="700"
            fontSize="30"
            letterSpacing="-0.5"
            fill="#FFD859"
            stroke="#14161C"
            strokeWidth="4.5"
            paintOrder="stroke fill"
          >
            UNO
          </text>
        </g>
      </svg>
    );
  }

  const pal = SUIT_PALETTE[card.color];
  const isWild = card.color === 'wild';
  const rimColor = chosenColor ? SUIT_PALETTE[chosenColor].main : '#FFF9EE';

  const glossId = `uno-gloss-${uid}`;
  const innerClipId = `uno-clip-${uid}`;
  const haloGlowId = `uno-halo-${uid}`;

  return (
    <svg
      viewBox="0 0 100 144"
      overflow={highlight ? 'visible' : 'hidden'}
      className={`block w-full h-full select-none ${className}`}
      aria-hidden="true"
    >
      <defs>
        <clipPath id={innerClipId}>
          <rect x="8.5" y="8.5" width="83" height="127" rx="9" />
        </clipPath>
        <linearGradient id={glossId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.34" />
          <stop offset="30%" stopColor="#FFFFFF" stopOpacity="0.14" />
          <stop offset="48%" stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.14" />
        </linearGradient>
        {highlight && (
          <linearGradient id={haloGlowId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FFF0A8" />
            <stop offset="50%" stopColor="#FFD859" />
            <stop offset="100%" stopColor="#F2A900" />
          </linearGradient>
        )}
      </defs>

      {/* Smooth contour-hugging golden halo for playable hand cards */}
      {highlight && (
        <rect
          x="0.5"
          y="0.5"
          width="99"
          height="143"
          rx="14.5"
          fill="none"
          stroke={`url(#${haloGlowId})`}
          strokeWidth="3.6"
        />
      )}

      {/* Solid opaque card stock with dark ink outline */}
      <rect x="2" y="2" width="96" height="140" rx="13" fill={rimColor} stroke="#14161C" strokeWidth="3.8" />
      {/* Subtle inner bevel along the bottom of the cream frame */}
      <rect
        x="5.5"
        y="5.5"
        width="89"
        height="133"
        rx="10.5"
        fill="none"
        stroke="rgba(20,22,28,0.08)"
        strokeWidth="1.2"
      />
      {/* Inner color field */}
      <rect x="8.5" y="8.5" width="83" height="127" rx="9" fill={pal.main} />
      {/* Clipped inner sheen & subtle corner tone arcs */}
      <g clipPath={`url(#${innerClipId})`}>
        {!isWild && (
          <g opacity="0.18">
            <circle cx="90" cy="10" r="26" fill={pal.deep} />
            <circle cx="10" cy="134" r="26" fill={pal.deep} />
          </g>
        )}
        <path
          d="M8.5 8.5 H91.5 V46 Q50 62 8.5 46 Z"
          fill={pal.light}
          opacity="0.22"
        />
      </g>
      {/* Classic tilted cream oval stage */}
      <ellipse
        cx="50"
        cy="72"
        rx="34"
        ry="52"
        transform="rotate(24 50 72)"
        fill={isWild ? '#2C263D' : '#FFF9EE'}
        stroke={isWild ? '#FFF9EE' : '#14161C'}
        strokeWidth={isWild ? '3.5' : '3'}
      />
      {/* Top-left corner index */}
      <g transform="translate(22 25)">
        {renderCornerGlyph(card.value, '#FFFFFF', '#14161C')}
      </g>
      {/* Bottom-right corner index (upside down) */}
      <g transform="translate(78 119) rotate(180)">
        {renderCornerGlyph(card.value, '#FFFFFF', '#14161C')}
      </g>
      {/* Center artwork */}
      {renderCenterArt(card, card.color)}
      {/* Subtle tiny suit shape mark near top-right for color-blind clarity */}
      {card.color !== 'wild' && (
        <g transform="translate(79 20) scale(0.62)">
          <ColorShapeMark color={card.color} size={22} />
        </g>
      )}
      {/* Crisp diagonal laminated gloss sheen over inner card face */}
      <g clipPath={`url(#${innerClipId})`} pointerEvents="none">
        <polygon points="8.5,8.5 64,8.5 8.5,78" fill="#FFFFFF" opacity="0.16" />
        <rect x="8.5" y="8.5" width="83" height="127" rx="9" fill={`url(#${glossId})`} />
      </g>
    </svg>
  );
};
