import { useRef, useCallback, useState, useEffect } from 'react';

interface PullToRefreshOptions {
  onRefresh: () => Promise<void> | void;
  threshold?: number;
  maxPull?: number;
  resistance?: number;
  enabled?: boolean;
}

export const usePullToRefresh = (options: PullToRefreshOptions) => {
  const {
    onRefresh,
    threshold = 80,
    maxPull = 120,
    resistance = 2.5,
    enabled = true
  } = options;

  const [isPulling, setIsPulling] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  
  const startY = useRef(0);
  const currentY = useRef(0);
  const containerRef = useRef<HTMLElement>(null);

  const handleTouchStart = useCallback((e: TouchEvent) => {
    if (!enabled || isRefreshing) return;
    
    const touch = e.touches[0];
    startY.current = touch.clientY;
    
    // Check if we're at the top of the scrollable container
    const container = containerRef.current;
    if (container) {
      const scrollTop = container.scrollTop;
      if (scrollTop > 0) return;
    }
    
    setIsPulling(true);
  }, [enabled, isRefreshing]);

  const handleTouchMove = useCallback((e: TouchEvent) => {
    if (!isPulling || !enabled || isRefreshing) return;
    
    const touch = e.touches[0];
    currentY.current = touch.clientY;
    
    const deltaY = currentY.current - startY.current;
    
    // Only prevent default if pulling down
    if (deltaY > 0) {
      if (e.cancelable) {
        e.preventDefault();
      }
      
      // Apply resistance to make it feel more natural
      let pullDistance = deltaY;
      if (pullDistance > 0) {
        pullDistance = Math.pow(pullDistance / resistance, 0.8) * resistance;
      }
      
      // Limit the maximum pull distance
      pullDistance = Math.min(pullDistance, maxPull);
      
      setPullDistance(pullDistance);
    } else {
      // If scrolling up (pushing content down) or no movement, let native scroll happen
      // and stop tracking pull gesture
      setIsPulling(false);
      setPullDistance(0);
    }
  }, [isPulling, enabled, isRefreshing, resistance, maxPull]);

  const handleTouchEnd = useCallback(async () => {
    if (!isPulling || !enabled) return;
    
    setIsPulling(false);
    
    if (pullDistance >= threshold && !isRefreshing) {
      setIsRefreshing(true);
      setPullDistance(0);
      
      try {
        await onRefresh();
      } catch (error) {
        console.error('Refresh failed:', error);
      } finally {
        setIsRefreshing(false);
      }
    } else {
      // Animate back to position
      setPullDistance(0);
    }
  }, [isPulling, enabled, pullDistance, threshold, isRefreshing, onRefresh]);

  const bindEvents = useCallback((element: HTMLElement | null) => {
    if (!element) return;
    
    containerRef.current = element;
    
    element.addEventListener('touchstart', handleTouchStart, { passive: false });
    element.addEventListener('touchmove', handleTouchMove, { passive: false });
    element.addEventListener('touchend', handleTouchEnd, { passive: true });

    return () => {
      element.removeEventListener('touchstart', handleTouchStart);
      element.removeEventListener('touchmove', handleTouchMove);
      element.removeEventListener('touchend', handleTouchEnd);
    };
  }, [handleTouchStart, handleTouchMove, handleTouchEnd]);

  // Progress indicator (0 to 1)
  const progress = Math.min(pullDistance / threshold, 1);
  
  // Whether to show the refresh indicator
  const shouldShowIndicator = pullDistance > 0;

  return {
    bindEvents,
    isPulling,
    isRefreshing,
    pullDistance,
    progress,
    shouldShowIndicator
  };
};
