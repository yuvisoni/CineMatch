export default function LibraryLoading() {
  return (
    <div className="min-h-screen bg-[#08090D] text-[#F8FAFC]">
      <div className="mx-auto max-w-[1440px] space-y-6 px-4 pb-12 pt-24 sm:px-8 lg:px-12">
        <div className="space-y-3">
          <div className="h-4 w-32 animate-pulse rounded bg-white/10" />
          <div className="h-10 w-56 animate-pulse rounded bg-white/15" />
          <div className="flex gap-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-10 w-32 animate-pulse rounded-xl bg-[#101117]"
              />
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {Array.from({ length: 12 }).map((_, i) => (
            <div
              key={i}
              className="aspect-[2/3] animate-pulse rounded-2xl bg-[#171820]"
            />
          ))}
        </div>
      </div>
    </div>
  );
}
