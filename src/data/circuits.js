export const CIRCUIT_PRESETS = [
  {
    id: 'spa',
    name: 'Spa-Francorchamps',
    country: 'Belgium',
    subtitle: 'High-speed Ardennes classic',
    sectors: [0.30, 0.72],
    nodes: [
      { x: -160, y: 240, w: 34, label: 'Start/Finish', mode: 'straight', drs: true },
      { x: -340, y: 190, w: 32, label: 'La Source', mode: 'spline', drs: false },
      { x: -240, y: 80, w: 34, label: 'Eau Rouge', mode: 'spline', drs: false },
      { x: -190, y: -15, w: 34, label: 'Raidillon', mode: 'straight', drs: true },
      { x: -40, y: -230, w: 34, label: 'Kemmel', mode: 'spline', drs: false },
      { x: 130, y: -260, w: 32, label: 'Les Combes', mode: 'spline', drs: false },
      { x: 205, y: -195, w: 32, label: 'Malmedy', mode: 'spline', drs: false },
      { x: 145, y: -120, w: 32, label: 'Rivage', mode: 'spline', drs: false },
      { x: 265, y: -60, w: 34, label: 'Pouhon', mode: 'spline', drs: false },
      { x: 350, y: 30, w: 32, label: 'Fagnes', mode: 'spline', drs: false },
      { x: 260, y: 120, w: 32, label: 'Stavelot', mode: 'spline', drs: false },
      { x: 110, y: 185, w: 34, label: 'Blanchimont', mode: 'spline', drs: false },
      { x: -25, y: 245, w: 32, label: 'Bus Stop', mode: 'street', drs: false },
      { x: -75, y: 210, w: 32, label: '', mode: 'spline', drs: false }
    ]
  },
  {
    id: 'monza',
    name: 'Autodromo di Monza',
    country: 'Italy',
    subtitle: 'Temple of Speed',
    sectors: [0.32, 0.68],
    nodes: [
      { x: -220, y: 220, w: 34, label: 'Main Straight', mode: 'straight', drs: true },
      { x: 185, y: 220, w: 34, label: '', mode: 'spline', drs: false },
      { x: 260, y: 205, w: 30, label: 'Rettifilo', mode: 'street', drs: false },
      { x: 280, y: 165, w: 30, label: '', mode: 'spline', drs: false },
      { x: 340, y: 90, w: 36, label: 'Curva Grande', mode: 'spline', drs: false },
      { x: 310, y: -40, w: 32, label: 'Roggia', mode: 'street', drs: false },
      { x: 265, y: -80, w: 30, label: '', mode: 'spline', drs: false },
      { x: 210, y: -200, w: 34, label: 'Lesmo 1', mode: 'spline', drs: false },
      { x: 90, y: -215, w: 34, label: 'Lesmo 2', mode: 'straight', drs: true },
      { x: -40, y: -100, w: 34, label: 'Serraglio', mode: 'spline', drs: false },
      { x: -175, y: -115, w: 32, label: 'Ascari', mode: 'spline', drs: false },
      { x: -245, y: -60, w: 32, label: '', mode: 'straight', drs: false },
      { x: -330, y: 120, w: 36, label: 'Parabolica', mode: 'spline', drs: false },
      { x: -290, y: 210, w: 36, label: '', mode: 'spline', drs: false }
    ]
  },
  {
    id: 'suzuka',
    name: 'Suzuka Circuit',
    country: 'Japan',
    subtitle: 'Iconic Figure-8 technical test',
    sectors: [0.35, 0.70],
    nodes: [
      { x: 130, y: 160, w: 34, label: 'Start/Finish', mode: 'straight', drs: true },
      { x: 340, y: 90, w: 34, label: 'First Curve', mode: 'spline', drs: false },
      { x: 300, y: -10, w: 32, label: 'Esses', mode: 'spline', drs: false },
      { x: 210, y: 25, w: 32, label: '', mode: 'spline', drs: false },
      { x: 135, y: -45, w: 32, label: '', mode: 'spline', drs: false },
      { x: 55, y: -95, w: 34, label: 'Dunlop', mode: 'spline', drs: false },
      { x: -55, y: -35, w: 32, label: 'Degner', mode: 'spline', drs: false },
      { x: -95, y: 55, w: 32, label: 'Underpass', mode: 'spline', drs: false },
      { x: -200, y: 145, w: 30, label: 'Hairpin', mode: 'spline', drs: false },
      { x: -260, y: 90, w: 32, label: '', mode: 'spline', drs: false },
      { x: -345, y: -15, w: 34, label: 'Spoon', mode: 'spline', drs: false },
      { x: -315, y: -145, w: 34, label: '', mode: 'straight', drs: false },
      { x: -130, y: -140, w: 34, label: 'Back Straight', mode: 'spline', drs: false },
      { x: 15, y: -5, w: 34, label: '130R', mode: 'spline', drs: false },
      { x: 55, y: 125, w: 30, label: 'Casio Triangle', mode: 'street', drs: false },
      { x: 85, y: 170, w: 30, label: '', mode: 'spline', drs: false }
    ]
  },
  {
    id: 'silverstone',
    name: 'Silverstone GP',
    country: 'United Kingdom',
    subtitle: 'High-downforce flowing sweeps',
    sectors: [0.33, 0.67],
    nodes: [
      { x: -170, y: 220, w: 36, label: 'Hamilton Straight', mode: 'straight', drs: false },
      { x: 25, y: 210, w: 36, label: 'Abbey', mode: 'spline', drs: false },
      { x: 125, y: 140, w: 34, label: 'Village', mode: 'spline', drs: false },
      { x: 65, y: 75, w: 34, label: 'The Loop', mode: 'spline', drs: false },
      { x: 145, y: -15, w: 36, label: 'Wellington', mode: 'straight', drs: true },
      { x: 290, y: -85, w: 34, label: 'Brooklands', mode: 'spline', drs: false },
      { x: 345, y: -185, w: 34, label: 'Luffield', mode: 'spline', drs: false },
      { x: 220, y: -235, w: 36, label: 'Copse', mode: 'spline', drs: false },
      { x: 55, y: -195, w: 34, label: 'Maggotts', mode: 'spline', drs: false },
      { x: -25, y: -240, w: 34, label: 'Becketts', mode: 'spline', drs: false },
      { x: -105, y: -175, w: 34, label: 'Chapel', mode: 'straight', drs: true },
      { x: -295, y: -45, w: 36, label: 'Hangar Straight', mode: 'spline', drs: false },
      { x: -345, y: 95, w: 34, label: 'Stowe', mode: 'spline', drs: false },
      { x: -275, y: 195, w: 34, label: 'Club', mode: 'spline', drs: false }
    ]
  },
  {
    id: 'monaco',
    name: 'Circuit de Monaco',
    country: 'Monaco',
    subtitle: 'Tight street circuit precision',
    sectors: [0.34, 0.69],
    nodes: [
      { x: -220, y: 185, w: 28, label: 'Start/Finish', mode: 'straight', drs: true },
      { x: -325, y: 95, w: 28, label: 'Ste Devote', mode: 'street', drs: false },
      { x: -260, y: -70, w: 28, label: 'Beau Rivage', mode: 'spline', drs: false },
      { x: -135, y: -185, w: 28, label: 'Casino', mode: 'street', drs: false },
      { x: -30, y: -145, w: 26, label: 'Mirabeau', mode: 'street', drs: false },
      { x: 65, y: -205, w: 26, label: 'Fairmont', mode: 'spline', drs: false },
      { x: 115, y: -170, w: 26, label: '', mode: 'spline', drs: false },
      { x: 40, y: -95, w: 26, label: 'Portier', mode: 'spline', drs: false },
      { x: 220, y: -55, w: 30, label: 'Tunnel', mode: 'spline', drs: false },
      { x: 315, y: 55, w: 28, label: 'Nouvelle', mode: 'street', drs: false },
      { x: 240, y: 105, w: 28, label: 'Tabac', mode: 'spline', drs: false },
      { x: 140, y: 145, w: 28, label: 'Swimming Pool', mode: 'street', drs: false },
      { x: 65, y: 180, w: 28, label: '', mode: 'street', drs: false },
      { x: -45, y: 235, w: 26, label: 'Rascasse', mode: 'street', drs: false },
      { x: -120, y: 220, w: 28, label: 'Noghes', mode: 'spline', drs: false }
    ]
  },
  {
    id: 'laguna',
    name: 'Laguna Seca',
    country: 'USA',
    subtitle: 'Home of the Corkscrew',
    sectors: [0.33, 0.66],
    nodes: [
      { x: -220, y: 195, w: 34, label: 'Start/Finish', mode: 'straight', drs: true },
      { x: -325, y: 80, w: 32, label: 'Andretti Hairpin', mode: 'spline', drs: false },
      { x: -230, y: 15, w: 32, label: '', mode: 'spline', drs: false },
      { x: -135, y: 65, w: 34, label: 'T3', mode: 'spline', drs: false },
      { x: 15, y: 105, w: 34, label: 'T4', mode: 'spline', drs: false },
      { x: 165, y: 35, w: 34, label: 'T5', mode: 'spline', drs: false },
      { x: 295, y: -75, w: 34, label: 'T6', mode: 'spline', drs: false },
      { x: 240, y: -215, w: 32, label: 'Corkscrew', mode: 'street', drs: false },
      { x: 150, y: -175, w: 32, label: '', mode: 'spline', drs: false },
      { x: 55, y: -210, w: 34, label: 'Rainey Curve', mode: 'spline', drs: false },
      { x: -95, y: -135, w: 34, label: 'T10', mode: 'spline', drs: false },
      { x: -185, y: 40, w: 32, label: 'T11', mode: 'spline', drs: false },
      { x: -130, y: 175, w: 32, label: '', mode: 'spline', drs: false }
    ]
  },
  {
    id: 'oval',
    name: 'Starter Circuit',
    country: 'Custom',
    subtitle: 'Clean canvas ready for famous corners',
    sectors: [0.33, 0.66],
    nodes: [
      { x: -220, y: 170, w: 36, label: 'Start/Finish', mode: 'straight', drs: true },
      { x: 220, y: 170, w: 36, label: '', mode: 'spline', drs: false },
      { x: 320, y: 0, w: 36, label: 'East Sweeper', mode: 'spline', drs: false },
      { x: 220, y: -170, w: 36, label: '', mode: 'straight', drs: true },
      { x: -220, y: -170, w: 36, label: 'Back Straight', mode: 'spline', drs: false },
      { x: -320, y: 0, w: 36, label: 'West Sweeper', mode: 'spline', drs: false }
    ]
  }
];
