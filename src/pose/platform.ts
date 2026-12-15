/**
 * Platform probes for the pose feature (iOS Safari has a few hard requirements).
 */

export function isIOS(): boolean {
  if (typeof navigator === "undefined") {
    return false;
  }
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function isSecureCameraContext(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  // Capacitor serves the bundle from https://localhost; plain LAN http is not a secure context.
  return window.isSecureContext === true;
}

export function cameraUnavailableReason(isZh = true): string | null {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    if (!isSecureCameraContext()) {
      return isZh
        ? "当前页面不是安全上下文（https 或 App 内），浏览器会禁用摄像头。iPhone 请用 App 或 https 页面打开。"
        : "This page isn't a secure context (HTTPS or the app), so the browser has disabled the camera. On iPhone, use the app or an HTTPS page.";
    }
    return isZh
      ? "当前浏览器不支持摄像头采集（getUserMedia 不可用）。"
      : "This browser doesn't support camera capture (getUserMedia is unavailable).";
  }
  return null;
}
