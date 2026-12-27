interface ImageSkeletonProps {
  className?: string;
  label?: string;
}

export function ImageSkeleton({
  className = "",
  label = "Loading media",
}: ImageSkeletonProps) {
  return (
    <div
      role="status"
      aria-label={label}
      className={`animate-pulse bg-gradient-to-br from-slate-800/90 via-slate-900 to-slate-800/80 ${className}`}
    />
  );
}
