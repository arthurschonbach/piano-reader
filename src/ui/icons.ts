/**
 * Line icons drawn for the app on a 16-unit grid: one 1.5 stroke, square
 * ends, mitred corners, like marks screen-printed on a front panel. They
 * take the text colour.
 */
const PATHS: Record<string, string> = {
  back: '<path d="M7 3.5 2.5 8 7 12.5M3 8h10.5"/>',
  arrow: '<path d="M2.5 8h10.5M9 3.5 13.5 8 9 12.5"/>',
  restart: '<path d="M3.6 9.5a4.6 4.6 0 1 0 .9-4.6"/><path d="M3.5 2.5v3h3"/>',
  gear: '<path d="M2 4.5h7M12.5 4.5H14M2 11.5h2.5M8 11.5h6"/><rect x="9" y="3" width="3" height="3"/><rect x="4.5" y="10" width="3" height="3"/>',
  sun: '<rect x="5.5" y="5.5" width="5" height="5"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4"/>',
  moon: '<path d="M12.5 10.2A5.5 5.5 0 0 1 5.8 3.5a5.5 5.5 0 1 0 6.7 6.7Z"/>',
  play: '<path d="M5 3v10l8-5Z"/>',
  check: '<path d="m3 8.5 3 3 7-7"/>',
  loop: '<path d="M4.5 6h7a2.5 2.5 0 0 1 0 5H10"/><path d="M6.5 4 4.5 6l2 2"/><path d="M11.5 11h-7a2.5 2.5 0 0 1 0-5H6"/>',
  import: '<path d="M8 2v8M4.5 6.5 8 10l3.5-3.5"/><path d="M2.5 12v1.5h11V12"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  minus: '<path d="M3 8h10"/>',
  close: '<path d="m3.5 3.5 9 9M12.5 3.5l-9 9"/>',
  focus: '<path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/>'
};

export type IconName = keyof typeof PATHS;

export function iconSvg(name: IconName, size = 16): string {
  return `<svg class="ico" viewBox="0 0 16 16" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">${PATHS[name]}</svg>`;
}

export function icon(name: IconName, size = 16): HTMLElement {
  const span = document.createElement('span');
  span.className = 'ico-wrap';
  span.innerHTML = iconSvg(name, size);
  return span;
}
