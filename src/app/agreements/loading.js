export default function AgreementsLoading() {
  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 flex flex-col gap-6 animate-pulse">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-slate-200 dark:bg-slate-800" />
          <div className="space-y-2">
            <div className="h-6 w-52 rounded-lg bg-slate-200 dark:bg-slate-800" />
            <div className="h-3.5 w-72 rounded-md bg-slate-200/80 dark:bg-slate-800/70" />
          </div>
        </div>
        <div className="h-10 w-24 rounded-xl bg-slate-200 dark:bg-slate-800" />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-28 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 space-y-3"
          >
            <div className="h-3 w-24 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-7 w-16 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-2.5 w-32 rounded bg-slate-200/80 dark:bg-slate-800/70" />
          </div>
        ))}
      </div>

      <div className="h-28 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800" />

      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="p-5 flex items-center justify-between gap-4">
            <div className="space-y-2 flex-1">
              <div className="h-4 w-48 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-4 w-64 rounded bg-slate-200/80 dark:bg-slate-800/70" />
              <div className="h-3 w-80 max-w-full rounded bg-slate-200/60 dark:bg-slate-800/50" />
            </div>
            <div className="h-9 w-28 rounded-xl bg-slate-200 dark:bg-slate-800 shrink-0" />
          </div>
        ))}
      </div>
    </div>
  );
}
