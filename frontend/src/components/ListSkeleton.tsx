export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="flex flex-col divide-y divide-hairline" aria-hidden="true">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="px-4 py-3 md:px-6">
          <div className="h-4 w-2/3 animate-pulse rounded bg-subtle" />
          <div className="mt-2 h-3 w-1/3 animate-pulse rounded bg-subtle" />
        </div>
      ))}
    </div>
  );
}
