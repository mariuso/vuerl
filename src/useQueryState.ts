import { onBeforeUnmount, ref, watch } from 'vue'
import type { Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { Parser, QueryStateOptions, StateSetter, StateValue } from './types'
import { getSafeBrowserDelay } from './internal/rate-limiter'
import { buildQueryString, cloneValue, normalizeQueryValue } from './internal/utils'

/**
 * Composable for syncing a single query parameter with component state
 * Provides bidirectional synchronization between URL and component state
 *
 * @param key - Query parameter name
 * @param parser - Parser for type conversion
 * @param options - Configuration options
 * @returns Tuple of [state, setState]
 *
 * @example
 * ```typescript
 * const [search] = useQueryState('q', parseAsString)
 * const [count] = useQueryState('count', parseAsInteger.withDefault(0))
 *
 * // State updates immediately
 * count.value = 42
 *
 * // URL updates after debounce (browser-safe)
 * // ?count=42
 * ```
 */
const INJECTION_FAILURE_WARNING =
  '[vuerl] useRouter() or useRoute() returned undefined. This usually happens when vue-router ' +
  'is bundled separately from your app (e.g., Vite pre-bundling). To fix this, either:\n\n' +
  '  1. Add to your vite.config.ts:\n' +
  '     optimizeDeps: { exclude: ["vuerl"] }\n\n' +
  '  2. Or pass router/route directly:\n' +
  '     useQueryState("key", parser, { router, route })'

export function useQueryState<P extends Parser<any>>(
  key: string,
  parser: P,
  options: QueryStateOptions = {}
): [state: Ref<StateValue<P>>, setState: (value: StateSetter<P>) => void] {
  const injectedRoute = useRoute()
  const injectedRouter = useRouter()

  const route = options.route ?? injectedRoute
  const router = options.router ?? injectedRouter

  if (!route || !router) {
    console.warn(INJECTION_FAILURE_WARNING)
  }

  const parserOptions = parser.options ?? {}

  // Configuration
  const historyMode = options.history ?? parserOptions.history ?? 'replace'
  const clearOnDefault = options.clearOnDefault ?? parserOptions.clearOnDefault ?? true
  const shallowRouting = options.shallow ?? parserOptions.shallow ?? true
  const shouldScroll = options.scroll ?? parserOptions.scroll ?? false

  const browserSafeDelay = getSafeBrowserDelay()
  const customDebounce = options.debounce ?? parserOptions.debounce ?? null
  const customThrottle = options.throttle ?? parserOptions.throttle ?? null
  const resolvedDebounce = customDebounce !== null
    ? Math.max(customDebounce, browserSafeDelay)
    : null
  const resolvedThrottle = resolvedDebounce === null && customThrottle !== null
    ? Math.max(customThrottle, browserSafeDelay)
    : null
  const fallbackDebounce = resolvedDebounce ?? browserSafeDelay

  // State
  type State = StateValue<P>

  const state = ref<State>(getStateFromQueryValue(route.query[key])) as Ref<State>
  let updateTimeout: ReturnType<typeof setTimeout> | null = null
  let isNavigating = false
  let lastThrottleTimestamp = 0

  function resolveDefaultValue(): State {
    if (parser.default !== undefined) {
      return cloneValue(parser.default) as State
    }
    return null as State
  }

  function normalizeValue(value: State | ReturnType<P['parse']> | null | undefined): State {
    if (value === undefined || value === null) {
      return resolveDefaultValue()
    }
    return value as State
  }

  function getStateFromQueryValue(rawValue: unknown): State {
    const normalized = normalizeQueryValue(rawValue)
    const parsed = parser.parse(normalized)
    return normalizeValue(parsed ?? null)
  }

  /**
   * Check if value equals default (for clearing)
   */
  function equalsDefault(value: State): boolean {
    if (parser.default === undefined) {
      return value === null
    }
    if (parser.eq) {
      return parser.eq(value as any, parser.default)
    }
    return value === parser.default
  }

  /**
   * Update URL with current state value
   * Called after debounce delay
   */
  async function updateUrl(): Promise<void> {
    updateTimeout = null

    // Don't update if we're in an external navigation
    if (isNavigating) {
      return
    }

    const serialized = parser.serialize(state.value === null ? null : (state.value as any))
    const newQuery: Record<string, string | string[] | undefined> = {}

    for (const [queryKey, queryValue] of Object.entries(route.query)) {
      if (queryValue === null) {
        continue
      }
      newQuery[queryKey] = queryValue as string | string[]
    }

    // Determine if we should remove the parameter
    if (serialized === null || (clearOnDefault && equalsDefault(state.value))) {
      delete newQuery[key]
    } else {
      newQuery[key] = serialized
    }

    // Check URL length
    const urlString = buildQueryString(newQuery)

    if (urlString.length > 2000) {
      console.warn(
        `URL length (${urlString.length}) exceeds recommended 2000 characters. ` +
          `Consider simplifying or moving state to session storage.`
      )
    }

    // Update router
    const navigationTarget = shallowRouting
      ? { query: newQuery }
      : { path: route.path, hash: route.hash, query: newQuery }

    await router[historyMode](navigationTarget)

    if (shouldScroll && typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
    }
  }

  /**
   * Queue a URL update with debounce
   */
  function queueUrlUpdate(): void {
    if (resolvedThrottle !== null) {
      const now = Date.now()
      const remaining = resolvedThrottle - (now - lastThrottleTimestamp)

      if (remaining <= 0) {
        if (updateTimeout) {
          clearTimeout(updateTimeout)
          updateTimeout = null
        }
        lastThrottleTimestamp = now
        void updateUrl()
        return
      }

      if (updateTimeout) {
        clearTimeout(updateTimeout)
      }
      updateTimeout = setTimeout(() => {
        lastThrottleTimestamp = Date.now()
        updateTimeout = null
        void updateUrl()
      }, remaining)
      return
    }

    const delay = resolvedDebounce ?? fallbackDebounce
    if (updateTimeout) {
      clearTimeout(updateTimeout)
    }
    updateTimeout = setTimeout(() => {
      updateTimeout = null
      void updateUrl()
    }, delay)
  }

  /**
   * Set state and queue URL update
   */
  function setState(value: StateSetter<P>): void {
    const computedValue = typeof value === 'function'
      ? (value as (prev: State) => State)(state.value)
      : value
    const newValue = normalizeValue(computedValue as State | null | undefined)

    // Use custom equality if provided, otherwise use reference equality
    const hasChanged = parser.eq ? !parser.eq(newValue as any, state.value as any) : newValue !== state.value

    if (hasChanged) {
      state.value = newValue
      queueUrlUpdate()
    }
  }

  /**
   * Watch for external URL changes (back button, direct navigation)
   */
  const urlWatcher = watch(
    () => route.query[key],
    (newValue) => {
      // Mark that we're navigating to prevent URL update race condition
      isNavigating = true

      // Cancel any pending URL update
      if (updateTimeout) {
        clearTimeout(updateTimeout)
        updateTimeout = null
      }

      // Parse and update state from new URL
      state.value = getStateFromQueryValue(newValue)

      // Re-enable URL updates after next tick
      setTimeout(() => {
        isNavigating = false
      }, 0)
    }
  )

  // Cleanup on unmount
  onBeforeUnmount(() => {
    urlWatcher()
    if (updateTimeout) {
      clearTimeout(updateTimeout)
    }
  })

  return [state, setState]
}
