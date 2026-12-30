import React from 'react';
import { f4tSdk } from '../free4talk/sdk';

interface F4TAvatarProps {
  f4tUserId?: string;
  inFree4Talk: boolean;
  fallbackText: string;
  bgColor: string;
  className?: string;
  title?: string;
}

export const F4TAvatar: React.FC<F4TAvatarProps> = ({
  f4tUserId,
  inFree4Talk,
  fallbackText,
  bgColor,
  className = '',
  title = 'Player avatar',
}) => (
  <span
    className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#14161C] font-display font-bold ${className}`}
    style={{ backgroundColor: bgColor }}
  >
    {f4tUserId && inFree4Talk ? (
      <iframe
        src={f4tSdk.getAvatarIframeUrl(f4tUserId)}
        title={title}
        className="block h-full w-full border-0 bg-transparent pointer-events-none"
        sandbox="allow-scripts allow-same-origin"
      />
    ) : (
      fallbackText
    )}
  </span>
);

interface F4TNameProps {
  f4tUserId?: string;
  inFree4Talk: boolean;
  fallbackName: string;
  className?: string;
  color?: string;
  fontSize?: string;
  fontWeight?: string;
  lineHeight?: string;
  textAlign?: string;
  fontFamily?: string;
}

export const F4TName: React.FC<F4TNameProps> = ({
  f4tUserId,
  inFree4Talk,
  fallbackName,
  className = 'h-[18px] w-[76px]',
  color = '#FFF9EE',
  fontSize = '12px',
  fontWeight = '700',
  lineHeight = '18px',
  textAlign,
  fontFamily = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif",
}) => {
  if (!f4tUserId || !inFree4Talk) {
    return (
      <span className={`font-f4t inline-flex items-center truncate leading-none ${className}`}>
        {fallbackName}
      </span>
    );
  }

  return (
    <iframe
      src={f4tSdk.getNameIframeUrl(f4tUserId, {
        color,
        fontSize,
        fontWeight,
        lineHeight,
        textAlign,
        fontFamily,
      })}
      title="Player name"
      className={`block shrink-0 border-0 bg-transparent pointer-events-none ${className}`}
      sandbox="allow-scripts allow-same-origin"
    />
  );
};
