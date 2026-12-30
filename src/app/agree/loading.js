export default function AgreeLoading() {
  return (
    <main className="min-h-[100dvh] bg-[radial-gradient(circle_at_top,#2e1065,#050510_62%)] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-lg rounded-3xl bg-[#0f1024]/95 border border-violet-500/35 p-6 sm:p-8 flex flex-col gap-5">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-44 rounded-xl bg-white/10 animate-pulse" />
          <div className="h-5 w-56 rounded-lg bg-white/10 animate-pulse" />
        </div>
        <div className="h-24 w-full rounded-2xl bg-white/[0.06] animate-pulse" />
        <div className="space-y-2.5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-4 w-full rounded bg-white/[0.08] animate-pulse" />
          ))}
        </div>
        <div className="h-14 w-full rounded-2xl bg-violet-600/40 animate-pulse" />
      </div>
    </main>
  );
}
