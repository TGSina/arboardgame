// Platform and capability detection across Android Chrome AR, Meta Quest 3,
// passive VR Box stereo mode, Android non-Chrome, iOS Safari, and Desktop.
// See docs/PLATFORM_MATRIX.md for the full capability and test log.
export function detectQuestPlatform({
  userAgent = globalThis.navigator?.userAgent ?? '',
  search = globalThis.location?.search ?? ''
} = {}) {
  const questParam = new URLSearchParams(search).get('quest');
  if (questParam === '1') return true;
  if (questParam === '0') return false;
  return /OculusBrowser|Quest/i.test(userAgent);
}

export function detectPlatformProfile({
  userAgent = globalThis.navigator?.userAgent ?? '',
  search = globalThis.location?.search ?? ''
} = {}) {
  const query = new URLSearchParams(search);
  const isQuest = detectQuestPlatform({ userAgent, search });
  const isIOS = /iPad|iPhone|iPod/i.test(userAgent) && !isQuest;
  const isAndroid = /Android/i.test(userAgent) && !isQuest;
  const isFirefox = /Firefox|FxiOS/i.test(userAgent);
  const isChromeAndroid = isAndroid && /Chrome\/\d+/i.test(userAgent) && !isFirefox && !/EdgA|OPR|SamsungBrowser/i.test(userAgent);
  const isMobile = isAndroid || isIOS;
  const stereo = query.get('stereo') === '1';

  let id = 'desktop';
  if (isQuest) id = 'quest-browser';
  else if (isIOS) id = 'ios-safari';
  else if (isChromeAndroid) id = 'android-chrome-ar';
  else if (isAndroid) id = 'android-non-chrome';

  const capabilities = Object.freeze({
    webxrAR: isQuest || isChromeAndroid,
    nativeHandTracking: isQuest,
    cameraHandTracking: isChromeAndroid,
    gazeDwell: true,
    domOverlay: !isQuest,
    touch: isMobile,
    stereoAR: isMobile && stereo
  });

  return Object.freeze({
    id,
    isQuest,
    isAndroid,
    isIOS,
    isChromeAndroid,
    isMobile,
    stereo,
    capabilities
  });
}
