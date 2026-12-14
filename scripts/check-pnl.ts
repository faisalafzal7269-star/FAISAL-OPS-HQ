import { calcTotals, roundMoney } from "../src/lib/pnl/calc";
import { loadSheetHistory } from "../src/lib/pnl/history";

const expected = {
  curvay: { net: 21791.33, ads: 13258.44, cogs: 7249.68, profit: -754.47 },
  drenn: { net: 41625.65, ads: 17110.21, cogs: 13011.64, profit: 10084.89 },
  blank19: { net: 1114.5, ads: 257.96, cogs: 255.57, profit: 556.39 },
} as const;

const { days, params } = loadSheetHistory();
let failed = false;

for (const brand of ["curvay", "drenn", "blank19"] as const) {
  const rows = days.filter((day) => day.brand === brand && (brand !== "blank19" || day.month.startsWith("2026")));
  const months = [...new Set(rows.map((day) => day.month))];
  let net = 0;
  let ads = 0;
  let cogs = 0;
  let profit = 0;
  for (const month of months) {
    const settings = params.find((item) => item.brand === brand && item.month === month);
    if (!settings) throw new Error(`Missing params ${brand} ${month}`);
    const monthDays = rows.filter((day) => day.month === month);
    const totals = calcTotals(monthDays, { txnFeePct: settings.txnFeePct, adsFxToReport: settings.adsFxToReport, useActualFees: false }, { hasAedProfit: brand === "curvay" });
    net += totals.netRevenue;
    ads += totals.totalAds;
    cogs += monthDays.reduce((sum, day) => sum + (day.cogs ?? 0), 0);
    profit += totals.netProfit;
  }
  const got = { net: roundMoney(net), ads: roundMoney(ads), cogs: roundMoney(cogs), profit: roundMoney(profit) };
  const want = expected[brand];
  const ok = got.net === want.net && got.ads === want.ads && got.cogs === want.cogs && got.profit === want.profit;
  console.log(brand, ok ? "ok" : "FAIL", got);
  if (!ok) failed = true;
}

if (failed) process.exit(1);
console.log("P&L sheet totals match to the cent.");
