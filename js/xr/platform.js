// Platform detection for Meta Quest headsets (Quest Browser / OculusBrowser).
// Android phones return false so their existing WebXR/DOM-overlay workflow stays unchanged.
export function detectQuestPlatform({
  userAgent = globalThis.navigator?.userAgent ?? '',
  search = globalThis.location?.search ?? ''
} = {}) {
  const questParam = new URLSearchParams(search).get('quest');
  if (questParam === '1') return true;
  if (questParam === '0') return false;
  return /OculusBrowser|Quest/i.test(userAgent);
}
