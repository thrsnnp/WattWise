// Typical rated wattages for common Philippine household appliances.
// `watts` is the starting value; `range` is the usual spread on product labels.
// Users can edit the wattage of any added appliance to match their own label.

export const CATEGORIES = [
  {
    id: 'kitchen',
    name: 'Kitchen Appliances',
    items: [
      { name: 'Refrigerator', watts: 150, range: [100, 200], hours: 24 },
      { name: 'Rice cooker', watts: 500, range: [300, 700], hours: 1 },
      { name: 'Microwave oven', watts: 1000, range: [700, 1200], hours: 0.25 },
      { name: 'Electric kettle', watts: 1500, range: [1200, 2000], hours: 0.25 },
      { name: 'Induction cooker', watts: 1800, range: [1200, 2200], hours: 1 },
      { name: 'Electric stove (1 burner)', watts: 1500, range: [1000, 2000], hours: 1 },
      { name: 'Air fryer', watts: 1400, range: [1200, 1800], hours: 0.5 },
      { name: 'Blender', watts: 350, range: [300, 600], hours: 0.1 },
      { name: 'Toaster', watts: 800, range: [700, 1200], hours: 0.1 },
      { name: 'Water dispenser', watts: 500, range: [400, 600], hours: 4 },
      { name: 'Chest freezer', watts: 200, range: [150, 300], hours: 24 }
    ]
  },
  {
    id: 'cooling',
    name: 'Cooling and Ventilation',
    items: [
      { name: 'Electric fan', watts: 60, range: [50, 75], hours: 8 },
      { name: 'Stand fan', watts: 65, range: [50, 75], hours: 8 },
      { name: 'Ceiling fan', watts: 75, range: [60, 100], hours: 8 },
      { name: 'Air conditioner (window, 1 HP)', watts: 900, range: [750, 1100], hours: 8 },
      { name: 'Air conditioner (split, 1.5 HP)', watts: 1300, range: [1000, 1600], hours: 8 },
      { name: 'Air conditioner (2 HP)', watts: 2000, range: [1600, 2200], hours: 8 },
      { name: 'Air cooler', watts: 120, range: [80, 200], hours: 8 },
      { name: 'Exhaust fan', watts: 40, range: [25, 60], hours: 4 },
      { name: 'Dehumidifier', watts: 300, range: [200, 500], hours: 6 }
    ]
  },
  {
    id: 'lighting',
    name: 'Lighting',
    items: [
      { name: 'LED bulb', watts: 10, range: [9, 15], hours: 6 },
      { name: 'LED tube light', watts: 18, range: [16, 22], hours: 6 },
      { name: 'Fluorescent tube', watts: 36, range: [20, 40], hours: 6 },
      { name: 'CFL bulb', watts: 18, range: [14, 25], hours: 6 },
      { name: 'Incandescent bulb', watts: 60, range: [40, 100], hours: 4 },
      { name: 'Outdoor flood light', watts: 50, range: [30, 100], hours: 10 }
    ]
  },
  {
    id: 'entertainment',
    name: 'Entertainment',
    items: [
      { name: 'Television (LED, 32–43")', watts: 80, range: [60, 100], hours: 5 },
      { name: 'Television (LED, 50–65")', watts: 150, range: [100, 200], hours: 5 },
      { name: 'Sound system / speaker', watts: 60, range: [20, 150], hours: 3 },
      { name: 'Game console', watts: 150, range: [100, 200], hours: 3 },
      { name: 'Wi-Fi router', watts: 10, range: [6, 15], hours: 24 },
      { name: 'Cable / streaming box', watts: 15, range: [10, 25], hours: 5 },
      { name: 'Phone charger', watts: 10, range: [5, 25], hours: 3 }
    ]
  },
  {
    id: 'laundry',
    name: 'Laundry',
    items: [
      { name: 'Washing machine', watts: 500, range: [400, 800], hours: 1 },
      { name: 'Electric iron', watts: 1000, range: [1000, 1200], hours: 0.5 },
      { name: 'Clothes dryer', watts: 2000, range: [1800, 3000], hours: 1 },
      { name: 'Spin dryer', watts: 300, range: [200, 400], hours: 0.5 }
    ]
  },
  {
    id: 'office',
    name: 'Office Equipment',
    items: [
      { name: 'Desktop computer', watts: 200, range: [100, 300], hours: 6 },
      { name: 'Laptop', watts: 60, range: [40, 100], hours: 6 },
      { name: 'Computer monitor', watts: 30, range: [20, 50], hours: 6 },
      { name: 'Inkjet printer', watts: 30, range: [20, 50], hours: 0.25 },
      { name: 'Laser printer', watts: 400, range: [300, 600], hours: 0.25 }
    ]
  },
  {
    id: 'other',
    name: 'Other Household Appliances',
    items: [
      { name: 'Water heater (shower)', watts: 3500, range: [3000, 4500], hours: 0.5 },
      { name: 'Water pump', watts: 750, range: [370, 1100], hours: 1 },
      { name: 'Vacuum cleaner', watts: 1000, range: [800, 1400], hours: 0.25 },
      { name: 'Hair dryer', watts: 1200, range: [1000, 1800], hours: 0.15 },
      { name: 'Aquarium pump', watts: 10, range: [5, 20], hours: 24 },
      { name: 'CCTV system', watts: 40, range: [20, 60], hours: 24 }
    ]
  }
];

export const CATALOG = CATEGORIES.flatMap(c =>
  c.items.map(item => ({ ...item, category: c.id, categoryName: c.name }))
);
