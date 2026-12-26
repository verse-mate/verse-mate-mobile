const UNSEEN =
  'position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';

let region: HTMLElement | null = null;

/** A screen reader hears nothing from outside the dialog that is open */
const whereItIsHeard = () =>
  [...document.querySelectorAll('[aria-modal="true"]')].at(-1) ?? document.body;

function politeRegion(): HTMLElement {
  if (!region) {
    region = document.createElement('div');
    region.setAttribute('aria-live', 'polite');
    region.style.cssText = UNSEEN;
  }
  const place = whereItIsHeard();
  if (region.parentElement !== place) place.appendChild(region);
  return region;
}

/** Has the screen reader say something that changed without the focus moving */
export function announce(message: string): void {
  const target = politeRegion();
  target.textContent = '';
  setTimeout(() => {
    if (target.parentElement === whereItIsHeard()) target.textContent = message;
    else announce(message);
  }, 100);
}
