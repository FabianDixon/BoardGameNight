export function getPlayYear(play) {
  const value = play?.playedAt;
  if (value == null || value === "") return null;
  const millis = typeof value?.toMillis === "function" ? value.toMillis() : Number(value);
  if (!Number.isFinite(millis)) return null;
  const year = new Date(millis).getFullYear();
  return Number.isFinite(year) ? year : null;
}

export function getStatisticsYears(plays) {
  return [...new Set((Array.isArray(plays) ? plays : [])
    .map(getPlayYear)
    .filter((year) => year !== null))]
    .sort((a, b) => b - a);
}

export function filterStatisticsPlays(plays, period) {
  const rows = Array.isArray(plays) ? plays : [];
  if (period === "all") return rows;
  return rows.filter((play) => String(getPlayYear(play)) === period);
}
