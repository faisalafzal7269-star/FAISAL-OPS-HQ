export type PnlBrandKey = "curvay" | "drenn" | "blank19";

export type PnlBrand = {
  key: PnlBrandKey;
  storeId: string;
  name: string;
  currency: "EUR" | "GBP" | "USD";
  adsCurrency: "AED" | "GBP" | "USD";
  hasAedProfit: boolean;
  firstMonth: string;
  lastMonth: string;
  summary: "calendar" | "rolling13";
  timezone: string;
};

export const PNL_BRANDS: PnlBrand[] = [
  {
    key: "curvay",
    storeId: "store_curvay",
    name: "Curvay",
    currency: "EUR",
    adsCurrency: "AED",
    hasAedProfit: true,
    firstMonth: "2026-07",
    lastMonth: "2026-12",
    summary: "calendar",
    timezone: "Europe/London",
  },
  {
    key: "drenn",
    storeId: "store_drenn",
    name: "The Drenn",
    currency: "GBP",
    adsCurrency: "GBP",
    hasAedProfit: false,
    firstMonth: "2026-09",
    lastMonth: "2026-12",
    summary: "calendar",
    timezone: "Europe/London",
  },
  {
    key: "blank19",
    storeId: "store_blank19",
    name: "BLANK19",
    currency: "USD",
    adsCurrency: "USD",
    hasAedProfit: false,
    firstMonth: "2026-12",
    lastMonth: "2027-12",
    summary: "rolling13",
    timezone: "America/New_York",
  },
];

export function brandForStore(storeId: string, brandKey: string): PnlBrand {
  return PNL_BRANDS.find((brand) => brand.storeId === storeId || brand.key === brandKey) ?? PNL_BRANDS[0];
}

export function monthsBetween(start: string, end: string): string[] {
  const [sy, sm] = start.split("-").map(Number);
  const [ey, em] = end.split("-").map(Number);
  const out: string[] = [];
  let y = sy;
  let m = sm;
  while (y < ey || (y === ey && m <= em)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m === 13) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

export function daysInMonth(month: string): string[] {
  const [year, mon] = month.split("-").map(Number);
  const count = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  return Array.from({ length: count }, (_, index) => `${month}-${String(index + 1).padStart(2, "0")}`);
}
