// Only Android opts into the installation manifest, regardless of viewport size.
export const mobileInstall = /Android/i.test(navigator.userAgent);
