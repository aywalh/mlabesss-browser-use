// Once a day: is there a newer release? Nothing about the user is sent.
const LATEST = 'https://api.github.com/repos/aywalh/mlabesss-browser-use/releases/latest';
const DAY = 24 * 60 * 60 * 1000;

export function newer(a, b) {
  const [x, y] = [a, b].map(v => String(v).replace(/^v/, '').split('.').map(Number));
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

export async function checkUpdate() {
  const { update_check: last } = await chrome.storage.local.get('update_check');
  let latest = last?.latest;
  if (!last || Date.now() - last.at > DAY) {
    const res = await fetch(LATEST, { signal: AbortSignal.timeout(10000) }).catch(() => null);
    if (res?.ok) latest = (await res.json()).tag_name;
    await chrome.storage.local.set({ update_check: { at: Date.now(), latest } });
  }
  const found = /^v?\d+\.\d+\.\d+$/.test(latest ?? '') && newer(latest, chrome.runtime.getManifest().version) ? latest.replace(/^v/, '') : null;
  if (found && !await chrome.action.getBadgeText({})) {
    chrome.action.setBadgeText({ text: '↑' });
    chrome.action.setBadgeBackgroundColor({ color: '#0e8a5f' });
  }
  return found;
}
