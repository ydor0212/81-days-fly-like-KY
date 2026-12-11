import { useState } from 'react';
import { Activity } from 'lucide-react';

interface ImageWithFallbackProps {
  src: string;
  alt: string;
  fallbackTitle: string;
  className?: string;
}

export function ImageWithFallback({
  src,
  alt,
  fallbackTitle,
  className = 'w-full h-full object-cover',
}: ImageWithFallbackProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-zinc-900 via-neutral-950 to-black flex flex-col items-center justify-center p-6 text-zinc-400">
        <Activity className="w-8 h-8 text-white/80 mb-2" aria-hidden="true" />
        <span className="font-display text-lg font-semibold text-zinc-100 text-center">
          {fallbackTitle}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
