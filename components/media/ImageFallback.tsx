import { Film, User } from "lucide-react";

interface ImageFallbackProps {
  title: string;
  subtitle?: string;
  variant?: "poster" | "backdrop" | "avatar";
  className?: string;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}

export function ImageFallback({
  title,
  subtitle,
  variant = "poster",
  className = "",
}: ImageFallbackProps) {
  if (variant === "avatar") {
    return (
      <div
        role="img"
        aria-label={`${title} portrait unavailable`}
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-slate-800 via-slate-900 to-indigo-950/70 p-2 text-center text-slate-300 ${className}`}
      >
        <User className="mb-1 h-5 w-5 text-violet-400/80" aria-hidden="true" />
        <span className="text-xs font-semibold tracking-wider text-slate-300">
          {getInitials(title)}
        </span>
      </div>
    );
  }

  return (
    <div
      role="img"
      aria-label={`${title} ${variant} unavailable`}
      className={`flex flex-col justify-between bg-[radial-gradient(circle_at_top_right,rgba(139,92,246,0.28),transparent_55%),linear-gradient(160deg,#0f172a_0%,#090d16_100%)] p-4 text-left ${className}`}
    >
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-500/30 bg-violet-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-violet-300">
          <Film className="h-3 w-3" aria-hidden="true" />
          CineMatch
        </span>
      </div>
      <div>
        <p className="line-clamp-3 text-sm font-semibold leading-snug text-slate-100">
          {title}
        </p>
        {subtitle ? (
          <p className="mt-1 text-xs text-slate-400">{subtitle}</p>
        ) : null}
      </div>
    </div>
  );
}
