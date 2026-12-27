export default function MovieDetailsLoading() {
  return (
    <div className="min-h-screen bg-[#08090D] text-[#F8FAFC]">
      <div className="relative h-[520px] w-full bg-[#101117] sm:h-[600px]">
        <div className="mx-auto flex h-full max-w-[1440px] flex-col justify-end px-4 pb-12 sm:px-8 lg:px-12">
          <div className="flex flex-col gap-7 md:flex-row md:items-end lg:gap-10">
            <div className="mx-auto aspect-[2/3] w-44 animate-pulse rounded-xl bg-white/10 sm:w-52 md:mx-0 md:w-60" />
            <div className="flex-1 space-y-4">
              <div className="h-4 w-36 animate-pulse rounded bg-white/10" />
              <div className="h-11 w-2/3 animate-pulse rounded bg-white/15" />
              <div className="h-4 w-1/2 animate-pulse rounded bg-white/10" />
              <div className="h-20 max-w-2xl animate-pulse rounded bg-white/10" />
              <div className="flex gap-3 pt-2">
                <div className="h-11 w-36 animate-pulse rounded-lg bg-[#8B5CF6]/40" />
                <div className="h-11 w-36 animate-pulse rounded-lg bg-white/10" />
                <div className="h-11 w-36 animate-pulse rounded-lg bg-white/10" />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[1440px] space-y-10 px-4 py-12 sm:px-8 lg:px-12">
        <div className="flex gap-4 overflow-hidden">
          {Array.from({ length: 7 }).map((_, i) => (
            <div
              key={i}
              className="flex w-28 shrink-0 flex-col items-center gap-2"
            >
              <div className="h-24 w-24 animate-pulse rounded-full bg-white/10" />
              <div className="h-3 w-20 animate-pulse rounded bg-white/10" />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="aspect-[2/3] animate-pulse rounded-xl bg-white/10"
            />
          ))}
        </div>
      </div>
    </div>
  );
}
