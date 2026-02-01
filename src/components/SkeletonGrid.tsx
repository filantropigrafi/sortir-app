import React from 'react';

interface SkeletonGridProps {
  count?: number;
  className?: string;
  itemClassName?: string;
}

const SkeletonGrid: React.FC<SkeletonGridProps> = ({
  count = 12,
  className = 'grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-6',
  itemClassName = 'aspect-[4/5] rounded-[2rem] overflow-hidden bg-stone-100',
}) => {
  return (
    <div className={className}>
      {[...Array(count)].map((_, i) => (
        <div key={i} className={itemClassName}>
          <div className="w-full h-full loading-shimmer" />
        </div>
      ))}
    </div>
  );
};

export default SkeletonGrid;
