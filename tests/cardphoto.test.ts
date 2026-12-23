import { describe, expect, it } from 'vitest';
import { CARD_PHOTO, cardPhoto } from '../shared/cardphoto.ts';

describe('the address of a card picture', () => {
  const at = (u: string) => new URL(cardPhoto(u), 'https://x');
  it('ends like a picture, or a CDN will not keep it', () => {
    expect(at('https://upload.wikimedia.org/a/b.png?width=640').pathname).toMatch(/\.(jpe?g|png|webp)$/);
    expect(at('https://upload.wikimedia.org/a/b.png').pathname).toBe(CARD_PHOTO);
  });
  it('hands the server back the exact picture, or it is refused as not on the list', () => {
    for (const u of ['https://upload.wikimedia.org/a/Caf%C3%A9_%26_Bar.jpg', 'https://thumb.wikimedia.org/x.jpg?a=1&b=2#c', 'https://upload.wikimedia.org/a+b.jpg']) expect(at(u).searchParams.get('u')).toBe(u);
  });
  it('is different for each picture, or the CDN would show one for all', () => expect(cardPhoto('https://upload.wikimedia.org/1.jpg')).not.toBe(cardPhoto('https://upload.wikimedia.org/2.jpg')));
});
