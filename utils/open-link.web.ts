/** Opens a page in a new tab, and an email or a call from the page itself, without an empty tab */
export async function openLink(url: string): Promise<boolean> {
  if (url.startsWith('http')) window.open(url, '_blank', 'noopener');
  else window.location.href = url;
  return true;
}
