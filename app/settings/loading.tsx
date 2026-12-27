export default function SettingsLoading() {
  return (
    <div className="min-h-screen bg-[#08090D] text-[#F8FAFC]">
      <div className="mx-auto max-w-4xl space-y-6 px-4 pb-16 pt-28 sm:px-8">
        <div className="h-32 animate-pulse rounded-2xl bg-[#101117]" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-2xl bg-[#101117]"
            />
          ))}
        </div>
        <div className="h-44 animate-pulse rounded-2xl bg-[#101117]" />
      </div>
    </div>
  );
}
