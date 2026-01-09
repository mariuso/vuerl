/**
 * Browser-aware rate limiting for URL updates
 *
 * Different browsers have different performance characteristics:
 * - Safari: Limited to ~120ms between updates without crashes
 * - Chrome/Firefox/Edge: Can handle ~50ms between updates
 *
 * This detection happens once at module load and is cached
 */

let cachedDelay: number | null = null

/**
 * Detects the current browser and returns the safe minimum delay
 * for URL updates to prevent browser crashes
 */
function detectBrowserDelay(): number {
  if (typeof window === 'undefined') {
    // SSR environment
    return 50
  }

  const userAgent = navigator.userAgent.toLowerCase()
  const isSafari =
    /safari/i.test(userAgent) &&
    !/chrome/i.test(userAgent) &&
    !/chromium/i.test(userAgent) &&
    !/firefox/i.test(userAgent)

  return isSafari ? 120 : 50
}

/**
 * Get the safe browser delay, cached after first call
 * @returns Minimum delay in milliseconds
 */
export function getSafeBrowserDelay(): number {
  if (cachedDelay === null) {
    cachedDelay = detectBrowserDelay()
  }
  return cachedDelay
}

/**
 * For testing: reset the cached delay so detection runs again
 * @internal
 */
export function __resetCachedDelay(): void {
  cachedDelay = null
}

/**
 * For testing: override the detected delay
 * @internal
 */
export function __setOverrideDelay(delay: number | null): void {
  cachedDelay = delay
}
