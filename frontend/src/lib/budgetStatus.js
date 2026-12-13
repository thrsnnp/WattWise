// One rule for "within / close / over", used everywhere a budget is shown.
export const NEAR = 0.8;

export const budgetLevel = (amount, budget) =>
  amount > budget ? 'over' : amount >= budget * NEAR ? 'near' : 'under';
