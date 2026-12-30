// The installed Google Chrome as a test browser, kept from waking its updater.
//
// --disable-updater-scheduler: branded Chrome starts its updater (`GoogleUpdater --wake-all`) about
// 20 s after launch, and that process and the crash handlers it starts inherit Chrome's stdout/stderr.
// They can outlive Chrome by minutes, so Playwright never sees the browser's pipes close:
// browser.close() waits, the worker misses Playwright's 300 s exit deadline, is force-killed, and the
// run goes red with every test passed. The switch only stops the test browser from waking the
// updater; it does not change what is drawn. Playwright's bundled Chromium has no updater and
// ignores it.
//
//   config `use` / test.use():  installedChrome()        { channel, launchOptions: { args } }
//   chromium.launch():          installedChromeLaunch()  { channel, args }
// benchBrowserChannel() / benchBrowserLaunch() in ./prodEnv add the same switch.

export const QUIET_CHROME_ARGS: readonly string[] = ['--disable-updater-scheduler'];

export function installedChrome(): { channel: string; launchOptions: { args: string[] } } {
  return { channel: 'chrome', launchOptions: { args: [...QUIET_CHROME_ARGS] } };
}

export function installedChromeLaunch(): { channel: string; args: string[] } {
  return { channel: 'chrome', args: [...QUIET_CHROME_ARGS] };
}
