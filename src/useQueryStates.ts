import { onBeforeUnmount, reactive, watch } from 'vue'
import type { UnwrapRef } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { Parser, QueryStateOptions, StateRecord, StateRecordUpdate } from './types'
import { getSafeBrowserDelay } from './internal/rate-limiter'
import { buildQueryString, cloneValue, normalizeQueryValue } from './internal/utils'

/**
 * Composable for syncing multiple related query parameters with component state
 * Provides automatic batching - multiple setState calls within the same event loop tick
 * result in a single router.push()
 *
 * @param parsers - Mapping of query parameter names to their parsers
 * @param options - Configuration options (applies to all parameters)
 * @returns Tuple of [state, setState] where state is a reactive object
 *
 * @example
 * ```typescript
 * const [filters, setFilters] = useQueryStates({
 *   search: parseAsString.withDefault(''),
 *   status: parseAsStringLiteral(['active', 'inactive']).withDefault('active'),
 *   limit: parseAsInteger.withDefault(20)
 * })
 *
 * // Single updates
 * setFilters({ search: 'vue' })
 *
 * // Batch updates (single URL push)
 * setFilters({
 *   search: 'vue',
 *   status: 'active',
 *   limit: 50
 * })
 *
 * // Clear all
 * setFilters(null)
 * ```
 */
const INJECTION_FAILURE_WARNING =
  '[vuerl] useRouter() or useRoute() returned undefined. This usually happens when vue-router ' +
  'is bundled separately from your app (e.g., Vite pre-bundling). To fix this, either:\n\n' +
  '  1. Add to your vite.config.ts:\n' +
  '     optimizeDeps: { exclude: ["vuerl"] }\n\n' +
  '  2. Or pass router/route directly:\n' +
  '     useQueryStates(parsers, { router, route })'

export function useQueryStates<TParsers extends Record<string, Parser<any>>>(
  parsers: TParsers,
  options: QueryStateOptions = {}
): [state: UnwrapRef<StateRecord<TParsers>>, setState: (values: StateRecordUpdate<TParsers> | null) => void] {
  const injectedRoute = useRoute()
  const injectedRouter = useRouter()

  const route = options.route ?? injectedRoute
  const router = options.router ?? injectedRouter

  if (!route || !router) {
    console.warn(INJECTION_FAILURE_WARNING)
  }

  const keys = Object.keys(parsers) as Array<keyof TParsers>

  function findParserOption<K extends keyof QueryStateOptions>(option: K): QueryStateOptions[K] | undefined {
    for (const key of keys) {
      const parserOption = parsers[key].options?.[option]
      if (parserOption !== undefined) {
        return parserOption
      }
    }
    return undefined
  }

  // Configuration
  const historyMode = options.history ?? findParserOption('history') ?? 'replace'
  const shallowRouting = options.shallow ?? findParserOption('shallow') ?? true
  const shouldScroll = options.scroll ?? findParserOption('scroll') ?? false
  const globalClearOnDefault = options.clearOnDefault ?? true

  const browserSafeDelay = getSafeBrowserDelay()
  const parserDebounce = findParserOption('debounce')
  const parserThrottle = findParserOption('throttle')
  const customDebounce = options.debounce ?? (parserDebounce ?? null)
  const customThrottle = options.throttle ?? (parserThrottle ?? null)
  const resolvedDebounce = customDebounce !== null
    ? Math.max(customDebounce, browserSafeDelay)
    : null
  const resolvedThrottle = resolvedDebounce === null && customThrottle !== null
    ? Math.max(customThrottle, browserSafeDelay)
    : null
  const fallbackDebounce = resolvedDebounce ?? browserSafeDelay

  // State - initialize all fields
  const state = reactive<Record<string, any>>({}) as StateRecord<TParsers>

  for (const key of keys) {
    state[key] = getStateFromQueryValue(key, route.query[key as string])
  }

  // Batching state
  let updateTimeout: ReturnType<typeof setTimeout> | null = null
  let batchMicrotaskId: ReturnType<typeof queueMicrotask> | null = null
  let isNavigating = false
  let lastThrottleTimestamp = 0

  function shouldClearKey(key: keyof TParsers): boolean {
    const parserOption = parsers[key].options?.clearOnDefault
    return parserOption ?? globalClearOnDefault
  }

  function resolveDefaultValue(key: keyof TParsers): any {
    const parser = parsers[key]
    if (parser.default !== undefined) {
      return cloneValue(parser.default)
    }
    return null
  }

  function normalizeValue(key: keyof TParsers, value: any): any {
    if (value === undefined || value === null) {
      return resolveDefaultValue(key)
    }
    return value
  }

  function getStateFromQueryValue(key: keyof TParsers, rawValue: unknown): any {
    const normalized = normalizeQueryValue(rawValue)
    const parser = parsers[key]
    const parsed = parser.parse(normalized)
    return normalizeValue(key, parsed ?? null)
  }

  /**
   * Check if value equals its parser's default
   */
  function equalsDefault(key: keyof TParsers, value: any): boolean {
    const parser = parsers[key]
    if (parser.default === undefined) {
      return value === null
    }
    if (parser.eq) {
      return parser.eq(value, parser.default)
    }
    return value === parser.default
  }

  /**
   * Update URL with current state
   * Called after debounce/throttle delay
   */
  async function updateUrl(): Promise<void> {
    updateTimeout = null

    // Don't update if we're in an external navigation
    if (isNavigating) {
      return
    }

    const newQuery: Record<string, string | string[] | undefined> = {}

    for (const [queryKey, queryValue] of Object.entries(route.query)) {
      if (queryValue === null) {
        continue
      }
      newQuery[queryKey] = queryValue as string | string[]
    }

    // Process each key
    for (const key of keys) {
      const parser = parsers[key]
      const serialized = parser.serialize(state[key] === null ? null : state[key])

      // Determine if we should remove the parameter
      if (serialized === null || (shouldClearKey(key) && equalsDefault(key, state[key]))) {
        delete newQuery[key as string]
      } else {
        newQuery[key as string] = serialized
      }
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
   * Queue URL update batching for the same event loop tick
   */
  function queueBatchUrlUpdate(): void {
    // If already queued, don't queue again
    if (batchMicrotaskId !== null) {
      return
    }

    // Queue a microtask to batch URL updates
    batchMicrotaskId = queueMicrotask(() => {
      batchMicrotaskId = null
      queueUrlUpdate()
    })
  }

  /**
   * Set state for one or more parameters
   * Updates state immediately, batches URL updates
   */
  function setState(values: StateRecordUpdate<TParsers> | null): void {
    let hasChanges = false

    if (values === null) {
      // Clear all to defaults
      for (const key of keys) {
        const parser = parsers[key]
        const newValue = resolveDefaultValue(key)
        const hasChanged = parser.eq ? !parser.eq(newValue, state[key]) : newValue !== state[key]

        if (hasChanged) {
          state[key] = newValue
          hasChanges = true
        }
      }
    } else {
      // Update each provided key
      for (const key of Object.keys(values) as Array<keyof TParsers>) {
        const providedValue = values[key]
        if (providedValue === undefined) {
          continue
        }

        const parser = parsers[key]
        const newValue = normalizeValue(key, providedValue)
        const hasChanged = parser.eq ? !parser.eq(newValue, state[key]) : newValue !== state[key]

        if (hasChanged) {
          state[key] = newValue
          hasChanges = true
        }
      }
    }

    // Batch URL updates
    if (hasChanges) {
      queueBatchUrlUpdate()
    }
  }

  /**
   * Watch for external URL changes (back button, direct navigation)
   */
  const watchers = keys.map((key) => {
    return watch(
      () => route.query[key as string],
      (newValue) => {
        // Mark that we're navigating to prevent URL update race condition
        isNavigating = true

        // Cancel any pending URL update
        if (updateTimeout) {
          clearTimeout(updateTimeout)
          updateTimeout = null
        }

        // Parse and update state from new URL
        state[key] = getStateFromQueryValue(key, newValue)

        // Re-enable URL updates after next tick
        setTimeout(() => {
          isNavigating = false
        }, 0)
      }
    )
  })

  // Cleanup on unmount
  onBeforeUnmount(() => {
    watchers.forEach((unwatch) => unwatch())
    if (updateTimeout) {
      clearTimeout(updateTimeout)
    }
  })

  return [state as UnwrapRef<StateRecord<TParsers>>, setState]
}
