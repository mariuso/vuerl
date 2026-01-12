import type { Ref } from 'vue'
import type { RouteLocationNormalizedLoaded, Router } from 'vue-router'

export type QueryValue = string | string[] | null
export type SerializedQueryValue = string | string[] | null

/**
 * A parser that converts between URL string values and typed values
 */
export interface Parser<T> {
  /**
   * Parse a URL query string value to a typed value
   * Returns null for invalid input (never throws)
   */
  parse(value: QueryValue): T | null

  /**
   * Serialize a typed value back to a URL query string
   * Returns null to remove the parameter from URL
   */
  serialize(value: T | null): SerializedQueryValue

  /**
   * Default value when URL parameter is missing or invalid
   */
  default?: T

  /**
   * Custom equality check for types that use reference equality
   * Prevents infinite update loops for arrays/objects
   */
  eq?(a: T | null, b: T | null): boolean

  /**
   * Optional parser-level options that act as defaults
   */
  options?: Partial<QueryStateOptions>
}

/**
 * Options for useQueryState behavior
 */
export interface QueryStateOptions {
  /**
   * Browser history mode: 'push' adds new entry, 'replace' overwrites current
   * @default 'replace'
   */
  history?: 'push' | 'replace'

  /**
   * Milliseconds to debounce URL updates from state changes
   * If undefined, auto-detects based on browser (Safari: 120ms, others: 50ms)
   * @default auto
   */
  debounce?: number

  /**
   * Milliseconds to throttle URL updates from state changes
   * Only used if debounce is not set
   * @default auto
   */
  throttle?: number

  /**
   * Remove parameter from URL when value equals default
   * @default true
   */
  clearOnDefault?: boolean

  /**
   * SPA mode (true) vs SSR mode (false)
   * In SPA mode, doesn't scroll on navigation
   * @default true
   */
  shallow?: boolean

  /**
   * Whether to scroll to top when URL changes
   * @default false
   */
  scroll?: boolean

  /**
   * Provide a custom router instance instead of using useRouter() injection
   * Useful when injection fails due to bundler issues (e.g., Vite pre-bundling)
   */
  router?: Router

  /**
   * Provide a custom route instance instead of using useRoute() injection
   * Useful when injection fails due to bundler issues (e.g., Vite pre-bundling)
   */
  route?: RouteLocationNormalizedLoaded
}

export type ParserWithDefault<T> = Parser<T> & { default: T }

type InferParserValue<P> = P extends Parser<infer T> ? T : never

export type StateValue<P extends Parser<any>> = P extends ParserWithDefault<infer T>
  ? T
  : InferParserValue<P> | null

export type StateSetter<P extends Parser<any>> = P extends ParserWithDefault<infer T>
  ? T | null | ((prev: T) => T | null)
  : InferParserValue<P> | null | ((prev: InferParserValue<P> | null) => InferParserValue<P> | null)

export type StateRecord<TParsers extends Record<string, Parser<any>>> = {
  [K in keyof TParsers]: StateValue<TParsers[K]>
}

export type StateRecordUpdate<TParsers extends Record<string, Parser<any>>> = Partial<{
  [K in keyof TParsers]: TParsers[K] extends ParserWithDefault<infer T>
    ? T | null
    : InferParserValue<TParsers[K]> | null
}>

/**
 * Stateful hook for syncing a single query parameter with component state
 * Returns a tuple of [state, setState] like React's useState
 *
 * @example
 * ```typescript
 * const [search] = useQueryState('q', parseAsString)
 * const [count] = useQueryState('count', parseAsInteger.withDefault(0))
 * ```
 */
export type UseQueryState = <P extends Parser<any>>(
  key: string,
  parser: P,
  options?: QueryStateOptions
) => [state: Ref<StateValue<P>>, setState: (value: StateSetter<P>) => void]

/**
 * Stateful hook for syncing multiple related query parameters with component state
 * Automatically batches multiple setState calls within the same event loop tick
 * into a single router.push() call
 *
 * Returns a tuple of [state, setState] where state is a reactive object
 *
 * @example
 * ```typescript
 * const [filters, setFilters] = useQueryStates({
 *   search: parseAsString.withDefault(''),
 *   status: parseAsStringLiteral(['active', 'inactive']).withDefault('active')
 * })
 *
 * // Single update
 * setFilters({ search: 'vue' })
 *
 * // Batch updates (single URL push)
 * setFilters({ search: 'vue', status: 'inactive' })
 *
 * // Clear all to defaults
 * setFilters(null)
 * ```
 */
export type UseQueryStates = <TParsers extends Record<string, Parser<any>>>(
  parsers: TParsers,
  options?: QueryStateOptions
) => [state: StateRecord<TParsers>, setState: (values: StateRecordUpdate<TParsers> | null) => void]

/**
 * Extended parser with chainable builder methods
 */
export interface BuildableParser<T> extends Parser<T> {
  /**
   * Set a default value for this parser
   * Also affects TypeScript inference - returns T instead of T | null
   */
  withDefault<D extends T>(defaultValue: D): BuildableParser<T> & { default: D }

  /**
   * Set options for this parser
   */
  withOptions(options: Partial<QueryStateOptions>): BuildableParser<T>
}
