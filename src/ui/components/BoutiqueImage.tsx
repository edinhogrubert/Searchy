import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';

interface BoutiqueImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  aspectClassName?: string;
  fallbackLabel?: string;
  priority?: boolean;
}

export const BoutiqueImage: React.FC<BoutiqueImageProps> = ({
  src,
  alt,
  className = '',
  fallbackLabel,
  priority = false,
}) => {
  const [hasError, setHasError] = useState(false);

  if (!src || hasError) {
    return (
      <div
        className={`w-full h-full flex flex-col items-center justify-center p-4 text-center bg-gradient-to-br from-[#EDE6DB] via-[#F8F6F1] to-[#D8CBBB] text-[#171717] ${className}`}
        role="img"
        aria-label={alt}
      >
        <Sparkles className="w-5 h-5 text-[#A58B64] mb-2 stroke-[1.5]" />
        <span className="font-serif text-sm tracking-wide text-[#171717] line-clamp-2 max-w-[16ch]">
          {fallbackLabel || alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading={priority ? 'eager' : 'lazy'}
      onError={() => setHasError(true)}
      className={className}
    />
  );
};
