// Pure WebXR AR availability check for the pre-AR landing and fallback screen.
import { L } from '../ui/i18n.js';

export async function checkARSupport({
  isSecureContext = globalThis.isSecureContext,
  xr = globalThis.navigator?.xr
} = {}) {
  if (isSecureContext === false) {
    return {
      supported: false,
      code: 'insecure-context',
      title: L('برای واقعیت افزوده اتصال امن HTTPS لازم است', 'HTTPS required for WebXR AR'),
      message: L(
        'دوربین و ردیابی سطح واقعیت افزوده به اتصال امن HTTPS (یا localhost) نیاز دارد. صفحه را با HTTPS باز کنید.',
        'WebXR camera and surface tracking require a secure HTTPS connection (or localhost). Reopen this page over HTTPS to play in AR.'
      )
    };
  }
  if (!xr || typeof xr.isSessionSupported !== 'function') {
    return {
      supported: false,
      code: 'no-webxr',
      title: L('واقعیت افزوده در دسترس نیست', 'WebXR AR is unavailable'),
      message: L(
        'این مرورگر یا دستگاه از WebXR پشتیبانی نمی‌کند. صفحه را در کروم روی گوشی اندرویدی سازگار با ARCore باز کنید.',
        'This browser or device does not support WebXR. Open this page in Chrome on an ARCore-compatible Android device.'
      )
    };
  }
  try {
    const supported = await xr.isSessionSupported('immersive-ar');
    if (supported) {
      return {
        supported: true,
        code: 'supported',
        title: L('آماده بازی در واقعیت افزوده', 'Ready for AR'),
        message: L(
          'دکمه شروع را بزنید، دوربین را روی یک میز یا سطح صاف بگیرید و وقتی شبکه پیدا شد برای گذاشتن صفحه ضربه بزنید.',
          'Tap START AR below, scan a flat table or floor, and tap when the grid appears to place the board.'
        )
      };
    }
    return {
      supported: false,
      code: 'unsupported',
      title: L('واقعیت افزوده پشتیبانی نمی‌شود', 'Immersive AR not supported'),
      message: L(
        'WebXR موجود است، اما این مرورگر یا دستگاه از حالت واقعیت افزوده فراگیر پشتیبانی نمی‌کند.',
        'WebXR is present, but immersive-ar sessions are not supported on this browser or device.'
      )
    };
  } catch (err) {
    return {
      supported: false,
      code: 'error',
      title: L('دسترسی واقعیت افزوده مسدود شد', 'AR access blocked'),
      message: err?.message
        ? L(`خطا در راه‌اندازی واقعیت افزوده: ${err.message}`, `Could not initialize WebXR AR: ${err.message}`)
        : L('بررسی مجوز یا پشتیبانی واقعیت افزوده ناموفق بود.', 'WebXR AR permission or availability check failed.')
    };
  }
}
