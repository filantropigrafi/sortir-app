import React from 'react';
import { useLazyImage } from '../hooks/useIntersectionObserver';

interface LazyImageProps {
  src: string;
  alt?: string;
  className?: string;
  onClick?: () => void;
  onLoad?: () => void;
  onError?: () => void;
  loading?: 'lazy' | 'eager';
  decoding?: 'async' | 'sync' | 'auto';
  referrerPolicy?: React.ImgHTMLAttributes<HTMLImageElement>['referrerPolicy'];
}

const LazyImage: React.FC<LazyImageProps> = ({
  src,
  alt = '',
  className,
  onClick,
  onLoad,
  onError,
  loading = 'lazy',
  decoding = 'async',
  referrerPolicy = 'no-referrer',
}) => {
  const lazy = useLazyImage(src, { rootMargin: '250px 0px', threshold: 0.01, triggerOnce: true });

  return (
    <img
      ref={lazy.ref}
      src={lazy.src || undefined}
      alt={alt}
      loading={loading}
      decoding={decoding}
      referrerPolicy={referrerPolicy}
      onClick={onClick}
      onLoad={(e) => {
        lazy.onLoad();
        onLoad?.();
      }}
      onError={(e) => {
        lazy.onError();
        onError?.();
      }}
      className={className}
    />
  );
};

export default LazyImage;
