import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { useQueryState } from '../src/useQueryState'
import { parseAsString, parseAsInteger, parseAsBoolean, parseAsArrayOf } from '../src/parsers'
import { __setOverrideDelay, __resetCachedDelay } from '../src/internal/rate-limiter'
import { renderComposable } from './helpers'
import type { QueryStateOptions, Parser } from '../src/types'

async function mountWithRouter<T>(
  router: ReturnType<typeof createRouter>,
  factory: () => T,
  cleanupStack: Array<() => void>
): Promise<T> {
  const { result, unmount } = await renderComposable(router, factory)
  cleanupStack.push(unmount)
  return result
}

describe('useQueryState', () => {
  let router: ReturnType<typeof createRouter>
  let cleanups: Array<() => void>

  beforeEach(() => {
    cleanups = []
    __setOverrideDelay(5)

    router = createRouter({
      history: createMemoryHistory(),
      routes: [
        {
          path: '/',
          component: { template: '<div></div>' }
        }
      ]
    })
  })

  afterEach(() => {
    cleanups.forEach((fn) => fn())
    vi.clearAllMocks()
    __resetCachedDelay()
  })

  async function mountSingle<T>(
    url: string,
    key: string,
    parser: Parser<T>,
    options?: QueryStateOptions
  ): Promise<ReturnType<typeof useQueryState<T>>> {
    await router.push(url)
    return mountWithRouter(router, () => useQueryState(key, parser, options), cleanups)
  }

  describe('initialization', () => {
    it('initializes with null when URL param is missing', async () => {
      const [state] = await mountSingle('/', 'search', parseAsString)
      expect(state.value).toBe(null)
    })

    it('initializes with parsed URL param value', async () => {
      const [state] = await mountSingle('/?search=hello', 'search', parseAsString)
      expect(state.value).toBe('hello')
    })

    it('initializes with default when param missing', async () => {
      const [state] = await mountSingle('/', 'count', parseAsInteger.withDefault(10))
      expect(state.value).toBe(10)
    })

    it('falls back to default when value invalid', async () => {
      const [state] = await mountSingle('/?count=invalid', 'count', parseAsInteger.withDefault(10))
      expect(state.value).toBe(10)
    })

    it('handles duplicated parameters (takes first value)', async () => {
      const [state] = await mountSingle('/?search=first&search=second', 'search', parseAsString)
      expect(state.value).toBe('first')
    })
  })

  describe('state updates', () => {
    it('updates state immediately on setState', async () => {
      const [state, setState] = await mountSingle('/', 'count', parseAsInteger)
      setState(42)
      expect(state.value).toBe(42)
    })

    it('supports setter functions', async () => {
      const [state, setState] = await mountSingle('/?count=5', 'count', parseAsInteger)
      setState((prev) => (prev ?? 0) + 1)
      expect(state.value).toBe(6)
    })

    it('does not trigger URL update when value unchanged', async () => {
      const [, setState] = await mountSingle('/?count=5', 'count', parseAsInteger)
      const routerReplaceSpy = vi.spyOn(router, 'replace')
      setState(5)
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(routerReplaceSpy).not.toHaveBeenCalled()
    })

    it('retains default value locally when cleared', async () => {
      const parser = parseAsInteger.withDefault(10)
      const [state, setState] = await mountSingle('/?count=20', 'count', parser, { debounce: 10 })
      setState(null)
      expect(state.value).toBe(10)
    })
  })

  describe('URL updates', () => {
    it('updates URL after debounce delay', async () => {
      const [, setState] = await mountSingle('/', 'search', parseAsString, { debounce: 10 })
      const routerReplaceSpy = vi.spyOn(router, 'replace')
      setState('hello')
      expect(routerReplaceSpy).not.toHaveBeenCalled()
      await new Promise((resolve) => setTimeout(resolve, 30))
      expect(routerReplaceSpy).toHaveBeenCalledWith(expect.objectContaining({ query: { search: 'hello' } }))
    })

    it('removes param when set to null', async () => {
      const [, setState] = await mountSingle('/?search=hello', 'search', parseAsString, { debounce: 10 })
      const routerReplaceSpy = vi.spyOn(router, 'replace')
      setState(null)
      await new Promise((resolve) => setTimeout(resolve, 30))
      expect(routerReplaceSpy).toHaveBeenCalledWith(expect.objectContaining({ query: {} }))
    })

    it('clears param when equal to default and clearOnDefault true', async () => {
      const [, setState] = await mountSingle('/?count=5', 'count', parseAsInteger.withDefault(10), {
        debounce: 10,
        clearOnDefault: true
      })
      setState(15)
      await new Promise((resolve) => setTimeout(resolve, 30))
      setState(10)
      await new Promise((resolve) => setTimeout(resolve, 30))
      expect(router.currentRoute.value.query.count).toBeUndefined()
    })

    it('keeps param when clearOnDefault disabled', async () => {
      const [, setState] = await mountSingle('/?count=5', 'count', parseAsInteger.withDefault(5), {
        debounce: 10,
        clearOnDefault: false
      })
      setState(5)
      await new Promise((resolve) => setTimeout(resolve, 30))
      expect(router.currentRoute.value.query.count).toBe('5')
    })

    it('uses push history mode when requested', async () => {
      const [, setState] = await mountSingle('/', 'search', parseAsString, { history: 'push', debounce: 10 })
      const pushSpy = vi.spyOn(router, 'push')
      setState('value')
      await new Promise((resolve) => setTimeout(resolve, 30))
      expect(pushSpy).toHaveBeenCalled()
    })

    it('respects parser-level options configured via withOptions', async () => {
      const parser = parseAsString.withOptions({ history: 'push', clearOnDefault: false })
      const [, setState] = await mountSingle('/', 'search', parser.withDefault('default'), { debounce: 10 })
      const pushSpy = vi.spyOn(router, 'push')
      setState('custom')
      await new Promise((resolve) => setTimeout(resolve, 30))
      expect(pushSpy).toHaveBeenCalled()
    })

    it('scrolls to top when scroll option enabled', async () => {
      const scrollSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
      const [, setState] = await mountSingle('/', 'search', parseAsString, { debounce: 10, scroll: true })
      setState('value')
      await new Promise((resolve) => setTimeout(resolve, 30))
      expect(scrollSpy).toHaveBeenCalledWith(expect.objectContaining({ top: 0, left: 0 }))
      scrollSpy.mockRestore()
    })

    it('cancels pending updates when route changes externally', async () => {
      const [state, setState] = await mountSingle('/?search=initial', 'search', parseAsString, { debounce: 50 })
      const replaceSpy = vi.spyOn(router, 'replace')
      setState('pending')
      await router.push('/?search=external')
      expect(state.value).toBe('external')
      await new Promise((resolve) => setTimeout(resolve, 80))
      const pendingCalls = replaceSpy.mock.calls.filter((call) => call[0].query.search === 'pending')
      expect(pendingCalls.length).toBe(0)
    })
  })

  describe('external URL synchronization', () => {
    it('syncs state when URL changes via router push', async () => {
      const [state] = await mountSingle('/?count=5', 'count', parseAsInteger)
      expect(state.value).toBe(5)
      await router.push('/?count=10')
      await nextTick()
      expect(state.value).toBe(10)
    })

    it('falls back to default when parameter removed', async () => {
      const [state] = await mountSingle('/?count=5', 'count', parseAsInteger.withDefault(0))
      await router.push('/')
      await nextTick()
      expect(state.value).toBe(0)
    })

    it('ignores invalid external values', async () => {
      const [state] = await mountSingle('/?count=5', 'count', parseAsInteger.withDefault(0))
      await router.push('/?count=invalid')
      await nextTick()
      expect(state.value).toBe(0)
    })
  })

  describe('debounce and throttle behavior', () => {
    it('debounces multiple quick updates into single URL change', async () => {
      const [, setState] = await mountSingle('/', 'count', parseAsInteger, { debounce: 20 })
      const replaceSpy = vi.spyOn(router, 'replace')
      setState(1)
      setState(2)
      setState(3)
      await new Promise((resolve) => setTimeout(resolve, 60))
      expect(replaceSpy).toHaveBeenCalledTimes(1)
      expect(router.currentRoute.value.query.count).toBe('3')
    })

    it('throttles updates when throttle option provided', async () => {
      const [, setState] = await mountSingle('/', 'count', parseAsInteger, { throttle: 30 })
      const replaceSpy = vi.spyOn(router, 'replace')
      setState(1)
      await new Promise((resolve) => setTimeout(resolve, 5))
      setState(2)
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(replaceSpy.mock.calls.length).toBeLessThanOrEqual(2)
      expect(router.currentRoute.value.query.count).toBe('2')
    })
  })

  describe('parser integration', () => {
    it('serializes boolean values using parser', async () => {
      const [, setState] = await mountSingle('/', 'active', parseAsBoolean, { debounce: 10 })
      setState(true)
      await new Promise((resolve) => setTimeout(resolve, 30))
      expect(router.currentRoute.value.query.active).toBe('true')
    })

    it('deserializes values from URL', async () => {
      const [state] = await mountSingle('/?active=false', 'active', parseAsBoolean)
      expect(state.value).toBe(false)
    })

    it('preserves intentional empty strings', async () => {
      const [state] = await mountSingle('/?search=', 'search', parseAsString)
      expect(state.value).toBe('')
    })

    it('handles special characters correctly', async () => {
      const [state] = await mountSingle('/?search=hello%20world', 'search', parseAsString)
      expect(state.value).toBe('hello world')
    })

    it('warns when URL exceeds 2000 characters', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const [, setState] = await mountSingle('/', 'data', parseAsString, { debounce: 10 })
      setState('x'.repeat(2100))
      await new Promise((resolve) => setTimeout(resolve, 30))
      expect(warnSpy).toHaveBeenCalled()
      warnSpy.mockRestore()
    })

    it('initializes array parsers with empty array by default', async () => {
      const [state] = await mountSingle('/', 'ids', parseAsArrayOf(parseAsInteger))
      expect(state.value).toEqual([])
    })
  })

  describe('cleanup', () => {
    it('clears pending timers on unmount', async () => {
      vi.useFakeTimers()
      const [, setState] = await mountSingle('/', 'count', parseAsInteger, { debounce: 100 })
      setState(1)
      const cleanup = cleanups.pop()
      cleanup?.()
      expect(() => vi.runAllTimers()).not.toThrow()
      vi.useRealTimers()
    })
  })

  describe('type inference (compile-time)', () => {
    it('infers string type from parseAsString', async () => {
      const [state] = await mountSingle('/?search=hello', 'search', parseAsString)
      const _: string | null = state.value
      expect(_).toBe('hello')
    })

    it('infers number type from parseAsInteger', async () => {
      const [state] = await mountSingle('/?count=42', 'count', parseAsInteger)
      const _: number | null = state.value
      expect(_).toBe(42)
    })

    it('infers boolean type from parseAsBoolean', async () => {
      const [state] = await mountSingle('/?active=true', 'active', parseAsBoolean)
      const _: boolean | null = state.value
      expect(_).toBe(true)
    })

    it('omits null from type when parser has default', async () => {
      const [state, setState] = await mountSingle('/?count=5', 'count', parseAsInteger.withDefault(0))
      const _: number = state.value
      expect(_).toBe(5)
      // Ensure setter accepts null while keeping type safety on state
      setState(null)
      expect(state.value).toBe(0)
    })

    it('infers array types without manual defaults', async () => {
      const [state] = await mountSingle('/?ids=1,2', 'ids', parseAsArrayOf(parseAsInteger))
      const _: number[] = state.value
      expect(_).toEqual([1, 2])
    })
  })
})
