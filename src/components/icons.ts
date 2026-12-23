/**
 * Icons drawn as SVG. Text characters such as ⌨ depend on the device's fonts,
 * and some phones show them as colour emoji.
 */
const PATHS = {
  keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  bookmark: '<path d="M6 3.5h12v17l-6-4.5-6 4.5z"/>',
  warning: '<path d="M12 4 2.5 20h19L12 4Z"/><path d="M12 10v4.5M12 17.5h.01"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z"/>',
  backspace: '<path d="M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-6-7 6-7Z"/><path d="m12 9.5 5 5M17 9.5l-5 5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
} as const;

export function icon(name: keyof typeof PATHS): string {
  return `<svg class="icon" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true" focusable="false">${PATHS[name]}</svg>`;
}

/**
 * The logo: an amphora, after the jar Diogenes is said to have lived in, with a
 * Δ cut out of it. The app icons in public/ hold the same shape.
 */
export const LOGO = `<svg class="logo" viewBox="8 2 48 60" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="4.6" d="M29 11.6C14.5 6.5 9.5 15.5 17.5 30M35 11.6C49.5 6.5 54.5 15.5 46.5 30"/><path fill="currentColor" fill-rule="evenodd" d="M21.5 3H42.5L41 9H38.4C37.9 14.5 38.3 18.8 39.8 21.4C46.5 23 52.5 27.2 52.5 35C52.5 44 42 50 37.2 55.5H41L43 61H21L23 55.5H26.8C22 50 11.5 44 11.5 35C11.5 27.2 17.5 23 24.2 21.4C25.7 18.8 26.1 14.5 25.6 9H23Z M30.8 26H33.2L41.5 46.5H22.5Z"/></svg>`;
