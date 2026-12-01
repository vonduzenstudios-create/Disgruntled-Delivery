// The map. The van's route is a closed loop through these waypoints (driven in
// order, corners rounded with CONFIG.world.cornerRadius). Seen from above, +X
// is east and +Z is south; the loop runs clockwise, so the van's right side
// faces the inside of the loop.
//
// Each leg of the loop is split into zones by "along" distance (metres from
// the leg's starting waypoint). A zone's district decides what gets built on
// both sides of the road: suburban houses, downtown shops and apartments, or a
// bridge over the river.
//
// Cross streets are straight roads that cut across the route. They carry cross
// traffic, and where they meet the route there's a stop sign (suburbs) or a
// traffic light (downtown) for the van to blow through.

export const LAYOUT = {
  waypoints: [
    [-600, 200],
    [-600, -150],
    [380, -150],
    [380, 200],
  ],

  legs: [
    // W0 -> W1, heading north
    { zones: [{ from: 0, to: 350, district: 'suburb', name: 'Birch Ln' }] },
    // W1 -> W2, heading east: suburbs, the north bridge, then Main St downtown
    {
      zones: [
        { from: 0, to: 365, district: 'suburb', name: 'Maple St' },
        { from: 365, to: 535, district: 'bridge', name: 'North Bridge' },
        { from: 535, to: 980, district: 'city', name: 'Main St' },
      ],
    },
    // W2 -> W3, heading south through downtown
    { zones: [{ from: 0, to: 350, district: 'city', name: '5th Ave' }] },
    // W3 -> W0, heading west: the harbor strip, the south bridge, suburbs
    {
      zones: [
        { from: 0, to: 445, district: 'city', name: 'Harbor Blvd' },
        { from: 445, to: 615, district: 'bridge', name: 'South Bridge' },
        { from: 615, to: 980, district: 'suburb', name: 'Oak Ave' },
      ],
    },
  ],

  // The river runs north-south across the whole map.
  river: { x0: -200, x1: -100, waterY: -3.6 },

  // Downtown: everything east of the river.
  cityX: -100,

  crossStreets: [
    { axis: 'z', at: -420, min: -330, max: 380, district: 'suburb', name: 'Willow Way' },
    { axis: 'x', at: 25, min: -780, max: -235, district: 'suburb', name: 'Cedar Ct' },
    { axis: 'z', at: 60, min: -330, max: 380, district: 'city', name: '2nd St' },
    { axis: 'z', at: 225, min: -330, max: 380, district: 'city', name: '3rd St' },
    { axis: 'x', at: 25, min: -65, max: 560, district: 'city', name: 'Market St' },
  ],

  // Speed bumps, as fractions of the route length (suburban stretches only).
  bumps: [0.04, 0.1, 0.19, 0.93, 0.97],
};
