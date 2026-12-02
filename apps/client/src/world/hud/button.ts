// A button drawn with a theme picture, as `CWndButton` draws one with a texture: `CTheme::RenderWndButton`
// (`_Interface/ITheme.cpp`) hands it to `RenderWndButton_4Texture` (:1336-1414), which cuts the picture in four side by
// side and draws one quarter at the button's top left at its own size: the first while the pointer is over the button
// (highlighted), the second at rest, the third pressed (or checked), the fourth disabled. The style sheet picks the
// quarter (`.hud-picture-button`, by `--hud-quarter`, the quarter's width).

import { themeKey, themeUrl } from './art';
import type { UiArt } from './art';

/** A control's rectangle in its window's client area, in CSS pixels (resdata.inc's, or the one the C++ creates it with). */
export interface ControlRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Places a control's element at `rect` in its window's client area. */
export function place(element: HTMLElement, rect: ControlRect): void {
  element.style.left = `${rect.left}px`;
  element.style.top = `${rect.top}px`;
  element.style.width = `${rect.width}px`;
  element.style.height = `${rect.height}px`;
}

/**
 * A button at `rect` drawn with the theme picture `picture`, whose quarters are `quarter` px wide. It takes no focus (a
 * press gives it none, and it is out of the tab order), so Space and Enter never press it again: Neuz's buttons are
 * pressed with the pointer only.
 */
export function pictureButton(
  doc: Document, art: UiArt, picture: string, rect: ControlRect, quarter: number, press: () => void,
): HTMLButtonElement {
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'hud-picture-button';
  button.tabIndex = -1;
  button.addEventListener('mousedown', (event) => event.preventDefault());
  place(button, rect);
  button.style.backgroundImage = themeUrl(art, picture);
  button.style.setProperty('--hud-quarter', `${quarter}px`);
  button.addEventListener('click', press);
  return button;
}

/**
 * custom (owner 2026-12-02, "make buttons look like the start button style"): a picture button with a word Neuz has no
 * picture for. `picture`'s four states (`quarter` px each: ButtStart.bmp's 64) with their word cut out, each state's ends
 * (`cap` px) kept and a plain column (`plain`) drawn across between them, `rect.width` px a state, made once on a canvas
 * when the picture has loaded (`blankPicture`); the word over it in the style sheet's white with its state's outline, as
 * the picture's own words are (`.hud-word-button`). Until then, and where nothing draws (the tests' jsdom), a plain silver.
 */
export function wordButton(
  doc: Document, art: UiArt, picture: string, word: string, rect: ControlRect, quarter: number, press: () => void, cap = 8, plain = 7,
): HTMLButtonElement {
  const button = pictureButton(doc, art, picture, rect, rect.width, press);
  button.style.backgroundImage = '';
  button.classList.add('hud-word-button');
  button.textContent = word;
  button.setAttribute('aria-label', word);
  void blankPicture(doc, art.url(themeKey(picture)), quarter, rect.width, cap, plain).then((url) => {
    if (url === null) return;
    button.style.backgroundImage = `url(${JSON.stringify(url)})`;
    button.dataset.drawn = '';
  });
  return button;
}

const blanks = new Map<string, Promise<string | null>>();

/** `wordButton`'s picture: a data URL of the four states `width` px each, null when the picture or the canvas fails. */
function blankPicture(doc: Document, src: string, quarter: number, width: number, cap: number, plain: number): Promise<string | null> {
  const key = [src, quarter, width, cap, plain].join('|');
  let made = blanks.get(key);
  if (made === undefined) {
    made = new Promise<string | null>((resolve) => {
      if (src === '') { resolve(null); return; }
      const image = doc.createElement('img');
      image.onerror = () => resolve(null);
      image.onload = () => {
        try {
          const height = image.naturalHeight;
          const canvas = doc.createElement('canvas');
          canvas.width = width * 4;
          canvas.height = height;
          const context = canvas.getContext('2d');
          if (context === null) { resolve(null); return; }
          context.imageSmoothingEnabled = false;
          for (let state = 0; state < 4; state++) {
            const from = state * quarter, to = state * width;
            context.drawImage(image, from, 0, cap, height, to, 0, cap, height);
            context.drawImage(image, from + plain, 0, 1, height, to + cap, 0, width - 2 * cap, height);
            context.drawImage(image, from + quarter - cap, 0, cap, height, to + width - cap, 0, cap, height);
          }
          resolve(canvas.toDataURL('image/png'));
        } catch {
          resolve(null); // a picture of another origin taints the canvas
        }
      };
      image.src = src;
    });
    blanks.set(key, made);
  }
  return made;
}
