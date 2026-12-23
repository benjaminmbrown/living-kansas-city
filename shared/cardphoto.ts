/**
 * The address of a picture on a neighborhood's card. A CDN such as Cloudflare decides what to keep by the ending of an
 * address, so this one ends like a picture; `/api/img` has no ending, and each visitor's pictures were fetched again.
 * Pictures that change (cameras, radar) stay on `/api/img`, where nothing may keep them long.
 */
export const CARD_PHOTO = '/api/img/card.jpg';
export const cardPhoto = (url: string) => `${CARD_PHOTO}?u=${encodeURIComponent(url)}`;
