import React, { useRef, useEffect, useCallback, useState } from 'react';

interface IntersectionObserverOptions {
  threshold?: number | number[];
  root?: Element | null;
  rootMargin?: string;
  triggerOnce?: boolean;
  enabled?: boolean;
}

interface UseIntersectionObserverReturn<T extends HTMLElement> {
  ref: React.RefObject<T>;
  isIntersecting: boolean;
  entry?: IntersectionObserverEntry;
}

export const useIntersectionObserver = <T extends HTMLElement>(
  options: IntersectionObserverOptions = {}
): UseIntersectionObserverReturn<T> => {
  const {
    threshold = 0,
    root = null,
    rootMargin = '0px',
    triggerOnce = false,
    enabled = true
  } = options;

  const [isIntersecting, setIsIntersecting] = useState(false);
  const [entry, setEntry] = useState<IntersectionObserverEntry>();
  const ref = useRef<T>(null);
  const hasIntersected = useRef(false);

  const updateEntry = useCallback((entries: IntersectionObserverEntry[]) => {
    const [entry] = entries;
    
    if (entry) {
      setEntry(entry);
      
      // Check if we should trigger once
      if (triggerOnce) {
        if (entry.isIntersecting && !hasIntersected.current) {
          setIsIntersecting(true);
          hasIntersected.current = true;
        }
      } else {
        setIsIntersecting(entry.isIntersecting);
      }
    }
  }, [triggerOnce]);

  useEffect(() => {
    if (!enabled) return;

    const node = ref.current;
    if (!node) return;

    const hasIOSupport = !!window.IntersectionObserver;
    
    if (!hasIOSupport) {
      // Fallback for browsers that don't support IntersectionObserver
      setIsIntersecting(true);
      return;
    }

    const observer = new IntersectionObserver(updateEntry, {
      threshold,
      root,
      rootMargin
    });

    observer.observe(node);

    return () => {
      observer.disconnect();
    };
  }, [threshold, root, rootMargin, updateEntry, enabled]);

  return {
    ref,
    isIntersecting,
    entry
  };
};

// Hook for lazy loading images
export const useLazyImage = (src: string, options?: IntersectionObserverOptions) => {
  const [imageSrc, setImageSrc] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  const { ref, isIntersecting } = useIntersectionObserver<HTMLImageElement>({
    triggerOnce: true,
    ...options
  });

  useEffect(() => {
    if (isIntersecting && src && !imageSrc) {
      setImageSrc(src);
      setIsLoading(true);
      setHasError(false);
    }
  }, [isIntersecting, src, imageSrc]);

  const handleLoad = useCallback(() => {
    setIsLoading(false);
    setHasError(false);
  }, []);

  const handleError = useCallback(() => {
    setIsLoading(false);
    setHasError(true);
  }, []);

  // Combine refs
  const combinedRef = useCallback((node: HTMLImageElement) => {
    ref.current = node;
    imgRef.current = node;
  }, [ref]);

  return {
    ref: combinedRef,
    src: imageSrc,
    isLoading,
    hasError,
    onLoad: handleLoad,
    onError: handleError
  };
};

// Hook for animating elements when they come into view
export const useAnimateOnScroll = (
  animationClass: string,
  options?: IntersectionObserverOptions
) => {
  const { ref, isIntersecting } = useIntersectionObserver<HTMLDivElement>({
    threshold: 0.1,
    triggerOnce: true,
    ...options
  });

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    if (isIntersecting) {
      element.classList.add(animationClass);
    }
  }, [isIntersecting, animationClass]);

  return ref;
};
