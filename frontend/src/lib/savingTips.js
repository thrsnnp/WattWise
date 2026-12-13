import { PlugZap, Sun, Gauge, TimerOff, Users } from 'lucide-react';

// Content for the "How to Save Electricity" page.
// Ids are saved in the browser when someone ticks a tip, so keep them stable.

export const APPLIANCE_TIPS = [
  {
    id: 'aircon', name: 'Air conditioner', wide: true,
    why: 'Often the biggest user at home when it runs for hours.',
    tips: [
      ['aircon-temp', 'Set it to about 24–26°C.'],
      ['aircon-filter', 'Clean the filters regularly.'],
      ['aircon-doors', 'Keep doors and windows closed while it’s on.'],
      ['aircon-fan', 'Run a fan with it, so a higher setting still feels cool.']
    ]
  },
  {
    id: 'fridge', name: 'Refrigerator',
    why: 'It runs day and night, so small habits add up.',
    tips: [
      ['fridge-open', 'Decide what you need before opening it.'],
      ['fridge-seal', 'Check that the door seals close tightly.'],
      ['fridge-hot', 'Let hot food cool first, but store it within two hours.'],
      ['fridge-temp', 'Use the recommended setting, not the coldest one.']
    ]
  },
  {
    id: 'fan', name: 'Electric fan',
    why: 'Low wattage, but often left running for nobody.',
    tips: [
      ['fan-off', 'Turn it off when you leave the room.'],
      ['fan-clean', 'Clean the blades regularly. Unplug it first.'],
      ['fan-air', 'Open the windows when there’s a breeze.']
    ]
  },
  {
    id: 'tv', name: 'TV and entertainment',
    why: 'Many devices still draw a little power when “off”.',
    tips: [
      ['tv-off', 'Turn devices off when nobody is watching.'],
      ['tv-standby', 'Don’t leave them on standby overnight.']
    ]
  },
  {
    id: 'lighting', name: 'Lighting',
    why: 'An easy place to start, with savings every night.',
    tips: [
      ['light-led', 'Replace old bulbs with LED ones.'],
      ['light-off', 'Switch off lights when you leave a room.'],
      ['light-day', 'Use daylight for as long as you can.']
    ]
  },
  {
    id: 'washer', name: 'Washing machine',
    why: 'Fewer loads means less electricity and less water.',
    tips: [
      ['wash-full', 'Wash full loads when you can, without overfilling.'],
      ['wash-setting', 'Match the setting to the load and how dirty it is.'],
      ['wash-repeat', 'Skip extra cycles your clothes don’t need.']
    ]
  },
  {
    id: 'kitchen', name: 'Rice cooker and kitchen appliances', wide: true,
    why: 'High wattage for short periods, so time matters most.',
    tips: [
      ['kitchen-warm', 'Turn off “keep warm” once everyone has eaten.'],
      ['kitchen-time', 'Switch appliances off as soon as the food is done.'],
      ['kitchen-unplug', 'Unplug them after use, once they’re off and your hands are dry.']
    ]
  }
];

export const HABITS = [
  ['habit-unplug', PlugZap, 'Unplug what you’re not using', 'Chargers and small appliances. Leave the refrigerator and medical devices on.'],
  ['habit-light', Sun, 'Let daylight in', 'Open the curtains and work near a window during the day.'],
  ['habit-monitor', Gauge, 'Check your usage', 'Read your meter weekly, or compare each new bill with the last.'],
  ['habit-need', TimerOff, 'Use it only when you need it', 'Ask whether it has to be on right now, and for how long.'],
  ['habit-family', Users, 'Make it a family routine', 'Give everyone a job, such as a last check of the lights at night.']
];

export const ALL_TIP_IDS = [
  ...APPLIANCE_TIPS.flatMap(a => a.tips.map(([id]) => id)),
  ...HABITS.map(([id]) => id)
];

export const REMINDERS = [
  'Start with the appliance that runs the longest. One hour less a day there can beat many smaller changes.',
  'Going out? Take ten seconds to check the lights, fans and TV.',
  'Watts tell you how fast an appliance uses electricity. Hours tell you how much you pay.',
  'Buying a new appliance? Compare the energy label, not only the price tag.',
  'Saving isn’t about going without. It’s about not paying for what nobody is using.',
  'Compare your next bill with your last one. Seeing it drop makes the habit easier to keep.'
];
