/**
 * Open the full-page dashboard in a new tab. `chrome.tabs.create` needs no extra
 * permission; we intentionally don't query existing tabs (that needs "tabs").
 */
export async function openDashboard(): Promise<void> {
  await chrome.tabs.create({ url: chrome.runtime.getURL('src/ui/dashboard/index.html') })
}
