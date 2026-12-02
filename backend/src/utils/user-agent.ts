// [pattern, name]; the first match wins. Edge, Opera and Samsung Internet also
// say "Chrome", and Chrome also says "Safari", so they come first.
const BROWSERS: [RegExp, string][] = [
  [/\b(Edg|EdgA|EdgiOS|Edge)\//, 'Edge'],
  [/\b(OPR|OPiOS|OPT)\//, 'Opera'],
  [/\bSamsungBrowser\//, 'Samsung Internet'],
  [/\b(Firefox|FxiOS)\//, 'Firefox'],
  [/\b(Chrome|CriOS|Chromium)\//, 'Chrome'],
  [/\bVersion\/[\d.]+\b.*\bSafari\//, 'Safari'],
]

// An iPhone says "like Mac OS X" and Android says "Linux", so they come first.
// An iPad in desktop mode (Safari's default) says it's a Mac: it shows as macOS.
const SYSTEMS: [RegExp, string][] = [
  [/\b(iPhone|iPad|iPod)\b/, 'iOS'],
  [/\bAndroid\b/, 'Android'],
  [/\bCrOS\b/, 'ChromeOS'],
  [/\bWindows\b/, 'Windows'],
  [/\b(Macintosh|Mac OS X)\b/, 'macOS'],
  [/\bLinux\b/, 'Linux'],
]

const find = (rules: [RegExp, string][], userAgent: string) =>
  rules.find(([pattern]) => pattern.test(userAgent))?.[1]

// A User-Agent header as "Chrome on macOS", for the admin panel.
export function describeUserAgent(userAgent: string | null | undefined): string {
  const browser = find(BROWSERS, userAgent ?? '')
  const system = find(SYSTEMS, userAgent ?? '')
  if (browser && system) return `${browser} on ${system}`
  if (browser) return browser
  if (system) return `Unknown browser on ${system}`
  return 'Unknown device'
}
