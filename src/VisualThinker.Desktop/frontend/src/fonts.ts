const FACES = [
  "400 14px Inter",
  "italic 400 14px Inter",
  "500 14px Inter",
  "700 14px Inter",
  "italic 700 14px Inter",
  "400 14px 'IBM Plex Sans Arabic'",
  "500 14px 'IBM Plex Sans Arabic'",
  "700 14px 'IBM Plex Sans Arabic'",
  "400 14px Caveat",
  "700 14px Caveat",
];

/** Resolves once every bundled face is loaded; text measurement depends on it. */
export async function fontsReady(): Promise<void> {
  await Promise.all(FACES.map((f) => document.fonts.load(f)));
}
