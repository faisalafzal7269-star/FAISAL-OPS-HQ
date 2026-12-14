export type DayInputs = {
  grossSales: number | null;
  returns: number | null;
  discounts: number | null;
  shippingIncome: number | null;
  googleAdsNative: number | null;
  otherAds: number | null;
  cogs: number | null;
  fulfilment: number | null;
  platformFees: number | null;
  txnFeesActual: number | null;
};

export type MonthSettings = {
  txnFeePct: number;
  adsFxToReport: number | null;
  useActualFees: boolean;
};

export type BrandCalc = { hasAedProfit: boolean };

export type DayCalc = {
  netRevenue: number;
  googleAds: number;
  totalAds: number;
  txnFees: number;
  grossProfit: number;
  netProfit: number;
  netProfitAed: number | null;
  netMargin: number;
  roas: number;
  poas: number;
};

export function n(value: number | null | undefined): number {
  return value == null || Number.isNaN(value) ? 0 : value;
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calcDay(input: DayInputs, settings: MonthSettings, brand: BrandCalc): DayCalc {
  const netRevenue = n(input.grossSales) - n(input.returns) - n(input.discounts) + n(input.shippingIncome);
  const googleAds = brand.hasAedProfit ? n(input.googleAdsNative) * n(settings.adsFxToReport) : n(input.googleAdsNative);
  const totalAds = googleAds + n(input.otherAds);
  const txnFees =
    settings.useActualFees && input.txnFeesActual != null ? input.txnFeesActual : netRevenue * settings.txnFeePct;
  const grossProfit = netRevenue - n(input.cogs);
  const netProfit = grossProfit - totalAds - txnFees - n(input.fulfilment) - n(input.platformFees);
  const netProfitAed = brand.hasAedProfit && settings.adsFxToReport ? netProfit / settings.adsFxToReport : null;
  return {
    netRevenue,
    googleAds,
    totalAds,
    txnFees,
    grossProfit,
    netProfit,
    netProfitAed,
    netMargin: netRevenue === 0 ? 0 : netProfit / netRevenue,
    roas: totalAds === 0 ? 0 : netRevenue / totalAds,
    poas: totalAds === 0 ? 0 : netProfit / totalAds,
  };
}

export function sumInputs(rows: DayInputs[]): DayInputs {
  const keys: Array<keyof DayInputs> = [
    "grossSales",
    "returns",
    "discounts",
    "shippingIncome",
    "googleAdsNative",
    "otherAds",
    "cogs",
    "fulfilment",
    "platformFees",
    "txnFeesActual",
  ];
  const total = {} as DayInputs;
  for (const key of keys) {
    const present = rows.some((row) => row[key] != null);
    total[key] = present ? rows.reduce((sum, row) => sum + n(row[key]), 0) : null;
  }
  if (rows.some((row) => row.txnFeesActual == null)) total.txnFeesActual = null;
  return total;
}

export function calcTotals(rows: DayInputs[], settings: MonthSettings, brand: BrandCalc): DayCalc {
  return calcDay(sumInputs(rows), settings, brand);
}
