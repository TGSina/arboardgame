// Consistent outline SVG icons (round caps/joins, one meaning per icon).

export const svgIcon = (body, size = 20) =>
  `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICON = Object.freeze({
  book: svgIcon('<path d="M12 6.5c-2-1.6-4.6-2-8-1.6v13c3.4-.4 6 0 8 1.6 2-1.6 4.6-2 8-1.6v-13c-3.4-.4-6 0-8 1.6z"/><path d="M12 6.5v13"/>'),
  gear: svgIcon('<path d="M18.99 10.29 L21.89 10.51 L21.89 13.49 L18.99 13.71 L18.16 15.74 L20.05 17.93 L17.93 20.05 L15.74 18.16 L13.71 18.99 L13.49 21.89 L10.51 21.89 L10.29 18.99 L8.26 18.16 L6.07 20.05 L3.95 17.93 L5.84 15.74 L5.01 13.71 L2.11 13.49 L2.11 10.51 L5.01 10.29 L5.84 8.26 L3.95 6.07 L6.07 3.95 L8.26 5.84 L10.29 5.01 L10.51 2.11 L13.49 2.11 L13.71 5.01 L15.74 5.84 L17.93 3.95 L20.05 6.07 L18.16 8.26Z" stroke-width="1.9"/><circle cx="12" cy="12" r="3.2"/>'),
  sound: svgIcon('<path d="M4 10v4h4l5 4V6L8 10z" fill="currentColor"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/>'),
  mute: svgIcon('<path d="M4 10v4h4l5 4V6L8 10z" fill="currentColor"/><path d="M17 9.5l5 5M22 9.5l-5 5"/>'),
  close: svgIcon('<path d="M6 6l12 12M18 6L6 18"/>', 18),
  move: svgIcon('<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>', 18),
  play: svgIcon('<path d="M7 5v14l11-7z" fill="currentColor"/>', 18),
  replace: svgIcon('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>', 18),
  restore: svgIcon('<path d="M9 14l-4-4 4-4"/><path d="M5 10h9a5 5 0 1 1 0 10h-3"/>', 18),
  flag: svgIcon('<path d="M5 4v17"/><path d="M5 5h12l-2.5 4L17 13H5"/>', 18),
  refresh: svgIcon('<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>', 18),
  globe: svgIcon('<circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>', 18),
  hand: svgIcon('<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11m0-5.5V4a1.5 1.5 0 0 1 3 0v7m0-5.5a1.5 1.5 0 0 1 3 0V12m0-4.5a1.5 1.5 0 0 1 3 0v6.5a6 6 0 0 1-6 6h-2a6 6 0 0 1-4.8-2.4l-2.7-3.6a1.6 1.6 0 0 1 2.4-2.1L8 14.5"/>', 20),
  eye: svgIcon('<path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/>', 18)
});
