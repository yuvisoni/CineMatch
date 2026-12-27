export default function DiscoverLoading() {
  return (
    <div className="min-h-screen bg-[#08090D] text-[#F8FAFC]">
      <div className="mx-auto max-w-[1440px] space-y-8 px-4 pb-12 pt-24 sm:px-8 lg:px-12">
        <div className="space-y-3">
          <div className="h-4 w-36 animate-pulse rounded bg-white/10" />
          <div className="h-10 w-64 animate-pulse rounded bg-white/15" />
          <div className="h-12 w-full animate-pulse rounded-2xl bg-[#101117]" />
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 18 }).map((_, i) => (
            <div
              key={i}
              className="aspect-[2/3] animate-pulse rounded-xl bg-[#171820]"
            />
          ))}
        </div>
      </div>
    </div>
  );
}
