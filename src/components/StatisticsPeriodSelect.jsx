import { useId } from "react";

export default function StatisticsPeriodSelect({ period, years, onChange }) {
  const id = useId();
  const options = period !== "all" && !years.includes(Number(period))
    ? [...years, Number(period)].sort((a, b) => b - a)
    : years;

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium text-neutral-300">Statistics period</label>
      <select
        id={id}
        value={period}
        onChange={(event) => onChange(event.target.value)}
        className="w-full sm:w-auto rounded-xl border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-white"
      >
        <option value="all">All time</option>
        {options.map((year) => <option key={year} value={String(year)}>{year}</option>)}
      </select>
      <p className="text-xs text-neutral-500">Undated sessions are included only in all-time statistics.</p>
    </div>
  );
}
