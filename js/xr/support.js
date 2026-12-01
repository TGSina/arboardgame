// Pure WebXR AR availability check for the pre-AR landing and fallback screen.
export async function checkARSupport({
  isSecureContext = globalThis.isSecureContext,
  xr = globalThis.navigator?.xr
} = {}) {
  if (isSecureContext === false) {
    return {
      supported: false,
      code: 'insecure-context',
      title: 'HTTPS required for WebXR AR',
      message: 'WebXR camera and surface tracking require a secure HTTPS connection (or localhost). Reopen this page over HTTPS to play in AR.'
    };
  }
  if (!xr || typeof xr.isSessionSupported !== 'function') {
    return {
      supported: false,
      code: 'no-webxr',
      title: 'WebXR AR is unavailable',
      message: 'This browser or device does not support WebXR. Open this page in Chrome on an ARCore-compatible Android device.'
    };
  }
  try {
    const supported = await xr.isSessionSupported('immersive-ar');
    if (supported) {
      return {
        supported: true,
        code: 'supported',
        title: 'Ready for AR',
        message: 'Tap START AR below, scan a flat table or floor, and tap when the cyan grid appears to place the board.'
      };
    }
    return {
      supported: false,
      code: 'unsupported',
      title: 'Immersive AR not supported',
      message: 'WebXR is present, but immersive-ar sessions are not supported on this browser or device.'
    };
  } catch (err) {
    return {
      supported: false,
      code: 'error',
      title: 'AR access blocked',
      message: err?.message ? `Could not initialize WebXR AR: ${err.message}` : 'WebXR AR permission or availability check failed.'
    };
  }
}
