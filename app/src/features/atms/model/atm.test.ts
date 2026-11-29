import { formatDistance, sortByDistance, sortByName } from './atm';

describe('formatDistance', () => {
  it.each([
    [0, '0 m'],
    [350, '350 m'],
    [999, '999 m'],
    [1000, '1,0 km'],
    [1240, '1,2 km'],
    [2960, '3,0 km'],
    [12_340, '12,3 km'],
  ])('formats %i m as %s', (meters, expected) => {
    expect(formatDistance(meters)).toBe(expected);
  });
});

describe('sortByDistance', () => {
  it('orders by distance without mutating the input', () => {
    const atms = [
      { id: 'b', distanceMeters: 900 },
      { id: 'a', distanceMeters: 100 },
      { id: 'c', distanceMeters: 450 },
    ];

    const sorted = sortByDistance(atms);

    expect(sorted.map((atm) => atm.id)).toEqual(['a', 'c', 'b']);
    expect(atms.map((atm) => atm.id)).toEqual(['b', 'a', 'c']);
  });
});

describe('sortByName', () => {
  it('orders alphabetically with Polish letters', () => {
    const sorted = sortByName([
      { name: 'Żabka' },
      { name: 'Łódzka' },
      { name: 'Lidl' },
      { name: 'Ząbkowicka' },
    ]);

    expect(sorted.map((atm) => atm.name)).toEqual(['Lidl', 'Łódzka', 'Ząbkowicka', 'Żabka']);
  });
});
