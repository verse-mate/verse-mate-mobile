const UNSEEN =
  'position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';

let region: HTMLElement | null = null;

function politeRegion(): HTMLElement {
  if (region?.isConnected) return region;
  region = document.createElement('div');
  region.setAttribute('aria-live', 'polite');
  region.style.cssText = UNSEEN;
  document.body.appendChild(region);
  return region;
}

/** Has the screen reader say something that changed without the focus moving */
export function announce(message: string): void {
  const target = politeRegion();
  target.textContent = '';
  setTimeout(() => {
    target.textContent = message;
  }, 100);
}
