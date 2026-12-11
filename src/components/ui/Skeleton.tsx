import React from 'react';

export function Skeleton({ className = 'h-4 w-full' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-md bg-[var(--border)]/65 ${className}`}
    />
  );
}

export function TableSkeletonRows({ rows = 5, columns = 6 }: { rows?: number; columns?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, rIdx) => (
        <tr key={rIdx} className="border-b border-[var(--border)]">
          {Array.from({ length: columns }).map((__, cIdx) => (
            <td key={cIdx} className="px-4 py-3.5">
              <Skeleton className={`h-4 ${cIdx === 1 ? 'w-48' : 'w-20'}`} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}
