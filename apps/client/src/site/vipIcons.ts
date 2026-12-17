// The VIP page's small line icons, drawn here (the site carries no game art): one per perk, the tier's star, and the
// QR's two buttons. All are decoration (aria-hidden): the words beside them say the same.

const PATHS = {
  star: 'M12 2.8l2.8 5.7 6.3.9-4.5 4.4 1 6.3L12 17.1l-5.6 3 1-6.3-4.5-4.4 6.3-.9z',
  gift: 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7C9 7 7.5 6 7.5 4.8 7.500 3 11 2.5 12 7c1-4.500 4.5-4 4.5-2.2C16.5 6 15 7 12 7z',
  autoPlay: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM10 8.500l6 3.5-6 3.500z',
  death: 'M12 20S3.5 15 3.500 9.2C3.500 6.300 5.6 4.5 8 4.500c1.800 0 3.200 1 4 2.400.8-1.400 2.200-2.400 4-2.400 2.400 0 4.500 1.800 4.500 4.700C20.500 15 12 20 12 20z',
  shop: 'M3 4v8l9 9 8-8-9-9zM7.500 8.500h.01',
  teleport: 'M12 21s-7-6.2-7-11.500a7 7 0 0 1 14 0C19 14.800 12 21 12 21zM12 7a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5z',
  assist: 'M9 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM3.500 20c0-3.500 2.500-6 5.500-6s5.500 2.500 5.500 6M16 6a2.500 2.500 0 0 1 0 5M17 14.500c2.200.6 3.500 2.700 3.500 5.500',
  bag: 'M5 8h14l1 13H4zM9 10V7a3 3 0 0 1 6 0v3',
  hunger: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3.500 2',
  enlarge: 'M10.500 3.500a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20.500 20.500l-5-5M10.500 7.500v6M7.500 10.500h6',
  download: 'M12 3v12M7 10.500l5 5 5-5M4 20.500h16',
} as const;

export type IconName = keyof typeof PATHS;

const SVG = 'http://www.w3.org/2000/svg';

export function icon(name: IconName, className = 'vip-icon'): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  return svg;
}
