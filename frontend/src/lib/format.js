// Number and date formatting shared by the user pages.
export const money = n => Number(n).toLocaleString('en-PH', {
  style: 'currency', currency: 'PHP'
});

// Whole pesos, for chart axes and headlines where centavos are noise.
export const pesos = n => Number(n).toLocaleString('en-PH', {
  style: 'currency', currency: 'PHP', maximumFractionDigits: 0
});

export const kwh = (n, digits = 1) => Number(n).toLocaleString('en-PH', {
  maximumFractionDigits: digits
}) + ' kWh';

// "2026-11" or "2026-11-05" -> "November 2026" / "Nov 2026"
export const monthLabel = (ym, month = 'long') =>
  new Date(String(ym).slice(0, 7) + '-01T00:00:00')
    .toLocaleDateString('en-PH', { month, year: 'numeric' });

export const dateLabel = ymd =>
  new Date(String(ymd).slice(0, 10) + 'T00:00:00')
    .toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' });

export const currentMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
};

// Pesos per kWh actually paid on a bill, or null when it can't be computed.
export const billRate = b => {
  const rate = Number(b?.effective_rate ?? b?.bill_amount / b?.consumption_kwh);
  return Number.isFinite(rate) && rate > 0 ? rate : null;
};
