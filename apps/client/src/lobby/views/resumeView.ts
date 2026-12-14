// 2026-12-12 (lag and reconnect batch 1): the screen a reloaded page shows while it logs back in by itself
// (storedLogin.ts): what the drop box says over a frozen world, with no world behind it.

import type { BoxState } from '../reconnect';
import { h } from './dom';
import type { View } from './dom';

export interface ResumeView extends View {
  show(state: BoxState): void;
}

export function resumeView({ onReconnect, onBack }: { onReconnect: () => void; onBack: () => void }): ResumeView {
  const text = h('p', { class: 'resume-text', role: 'status' });
  const reconnect = h('button', { type: 'button', class: 'btn primary' }, 'Reconnect');
  const back = h('button', { type: 'button', class: 'btn' }, 'Back to login');
  reconnect.addEventListener('click', onReconnect);
  back.addEventListener('click', onBack);
  const element = h(
    'section',
    { class: 'screen' },
    h('h2', { tabindex: '-1' }, 'Returning to the game'),
    text,
    h('div', { class: 'actions' }, reconnect, back),
  );
  return {
    element,
    show(state) {
      text.textContent = state.text;
      reconnect.hidden = !state.canReconnect;
      reconnect.disabled = state.busy;
    },
  };
}
