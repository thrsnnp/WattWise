import { monthLabel } from './format';

// Axis styling shared by the Overview and Budget charts.
export const tick = { fontSize: 12, fill: '#5d6f8c' };
export const axisLine = { stroke: '#cdd9ec' };
export const grid = '#e6edf8';
export const hoverFill = '#eff5ff';

// "2026-11-05" -> "Nov ’26"
export const shortMonth = d => monthLabel(d, 'short').replace(/ 20/, ' ’');
