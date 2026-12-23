import { describe, expect, it } from 'vitest';
import { cameraAt, cameraTransform } from './camera';

describe('The camera', () => {
  const looks = [
    { at: 1, zoom: 1, x: 0.5, y: 0.5 },
    { at: 2, zoom: 2, x: 0.5, y: 1 },
  ];

  it('stays still before the first look and after the last one', () => {
    expect(cameraAt(0, looks)).toEqual({ zoom: 1, x: 0.5, y: 0.5 });
    expect(cameraAt(9, looks)).toEqual({ zoom: 2, x: 0.5, y: 1 });
  });

  it('centres what it looks at, but never goes past the edges', () => {
    expect(cameraTransform({ zoom: 2, x: 0.5, y: 1 })).toBe('translate(-50%, -100%) scale(2)');
    expect(cameraTransform({ zoom: 2, x: 0, y: 0.5 })).toContain(', -50%)');
  });
});
