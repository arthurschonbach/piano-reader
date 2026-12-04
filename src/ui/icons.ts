/**
 * A small set of line icons, drawn for the app: one stroke weight, round
 * ends, 24-unit grid. They take the text colour.
 */
const PATHS: Record<string, string> = {
  back: '<path d="M14.5 6 8.5 12l6 6"/>',
  arrow: '<path d="M5 12h13M13 6.5 18.5 12 13 17.5"/>',
  restart: '<path d="M5.2 12a6.8 6.8 0 1 0 2-4.8"/><path d="M5 4.5v3.6h3.6"/>',
  gear: '<path d="M4 7.5h9.5M18.5 7.5H20M4 16.5h3.5M12.5 16.5H20"/><circle cx="16" cy="7.5" r="2.3"/><circle cx="10" cy="16.5" r="2.3"/>',
  sun: '<circle cx="12" cy="12" r="3.6"/><path d="M12 3.5v1.8M12 18.7v1.8M3.5 12h1.8M18.7 12h1.8M6 6l1.3 1.3M16.7 16.7 18 18M6 18l1.3-1.3M16.7 7.3 18 6"/>',
  moon: '<path d="M18.6 14.6A7 7 0 0 1 9.4 5.4a7 7 0 1 0 9.2 9.2Z"/>',
  play: '<path d="M8.5 6.2v11.6L18 12Z"/>',
  check: '<path d="m5.5 12.5 4 4 9-9.5"/>',
  loop: '<path d="M7 9.5h9.5a3 3 0 0 1 0 6H15"/><path d="M9.5 7 7 9.5 9.5 12"/><path d="M17 14.5H7.5a3 3 0 0 1 0-6H9"/>',
  import: '<path d="M12 4v10.5M7.5 10 12 14.5 16.5 10"/><path d="M5 17.5v1.5h14v-1.5"/>',
  plus: '<path d="M12 6v12M6 12h12"/>',
  minus: '<path d="M6 12h12"/>',
  close: '<path d="m7 7 10 10M17 7 7 17"/>'
};

export type IconName = keyof typeof PATHS;

export function iconSvg(name: IconName, size = 20): string {
  return `<svg class="ico" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name]}</svg>`;
}

export function icon(name: IconName, size = 20): HTMLElement {
  const span = document.createElement('span');
  span.className = 'ico-wrap';
  span.innerHTML = iconSvg(name, size);
  return span;
}
