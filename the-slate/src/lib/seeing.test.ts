import { describe, expect, it } from 'vitest';
import { fitSize, isImageFile } from './seeing';

describe('reading pictures: what is sent', () => {
  it('draws a page no bigger than 1400 px on its long side, keeps the shape, and never enlarges a small picture', () => {
    expect(fitSize(2480, 3508)).toEqual({ w: 990, h: 1400 }); expect(fitSize(4000, 3000)).toEqual({ w: 1400, h: 1050 }); expect(fitSize(800, 600)).toEqual({ w: 800, h: 600 }); expect(fitSize(0, 0)).toEqual({ w: 1, h: 1 });
  });
  it('accepts a JPEG or PNG by type or by name, and nothing else (no PDF, no GIF, no HEIC)', () => {
    expect(isImageFile({ name: 'cv.JPG', type: '' })).toBe(true); expect(isImageFile({ name: 'x', type: 'image/png' })).toBe(true); expect(isImageFile({ name: 'scan.jpeg', type: 'image/jpeg' })).toBe(true);
    expect(isImageFile({ name: 'cv.pdf', type: 'application/pdf' })).toBe(false); expect(isImageFile({ name: 'a.gif', type: 'image/gif' })).toBe(false); expect(isImageFile({ name: 'a.heic', type: 'image/heic' })).toBe(false);
  });
});
