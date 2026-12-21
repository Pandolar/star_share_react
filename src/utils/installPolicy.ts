// Window width is a layout preference, not a device signal: a narrow Windows
// window must never opt into the mobile standalone manifest.
export const mobileInstall = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
