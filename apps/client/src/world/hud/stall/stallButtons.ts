// custom (owner 2026-12-19, stall-look: "use the actual used design for buttons"): the stall windows' buttons drawn as the
// game's own: a word on the Start button's picture (`wordButton`, as the jewel windows' Max) sized to the word, and Cancel
// with Neuz's own ButtCancel picture. `data-button` names them for the tests and the stall code, as `textButton` did.

import type { UiArt } from '../art';
import { pictureButton, wordButton } from '../button';

/** About Verdana bold 12 px's width a letter, and the picture's ends. */
const LETTER = 8;
const ENDS = 18;

/** A word on the Start button's picture, at least as wide as Neuz's 72 px OK, named `name`. */
export function stallButton(doc: Document, art: UiArt, word: string, press: () => void, name: string): HTMLButtonElement {
  const width = Math.max(72, word.length * LETTER + ENDS);
  const button = wordButton(doc, art, 'ButtStart.bmp', word, { left: 0, top: 0, width, height: 20 }, 64, press);
  button.dataset.button = name;
  button.classList.add('stall-button');
  return button;
}

/** Neuz's Cancel picture (ButtCancel.tga, 72 x 20 a state), named "cancel". */
export function stallCancel(doc: Document, art: UiArt, press: () => void): HTMLButtonElement {
  const button = pictureButton(doc, art, 'ButtCancel.tga', { left: 0, top: 0, width: 72, height: 20 }, 72, press);
  button.dataset.button = 'cancel';
  button.setAttribute('aria-label', 'Cancel');
  button.classList.add('stall-button');
  return button;
}
