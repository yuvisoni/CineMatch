import { CineMatchLogo } from "@/components/ui/CineMatchLogo";

export default function Loading() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#08090D] px-6 text-[#A1A1AA]">
      <CineMatchLogo size="lg" />
      <div className="flex items-center gap-2.5 text-sm">
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#8B5CF6] border-t-transparent" />
        <span>Curating cinema...</span>
      </div>
    </div>
  );
}
