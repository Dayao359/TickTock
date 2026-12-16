export function generateTrend(items: { createdAt: Date }[], days: number): { date: string; count: number }[] {
  const trendMap: Record<string, number> = {};
  for (let i = 0; i < days; i++) {
    const d = new Date();
    d.setDate(d.getDate() - (days - 1 - i));
    trendMap[d.toISOString().slice(0, 10)] = 0;
  }
  items.forEach((item) => {
    const key = item.createdAt.toISOString().slice(0, 10);
    if (key in trendMap) trendMap[key]++;
  });
  return Object.entries(trendMap).map(([date, count]) => ({ date, count }));
}
