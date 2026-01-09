import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { useQueryState } from '../../src/useQueryState'
import { parseAsString, parseAsInteger, parseAsBoolean, parseAsFloat } from '../../src/parsers'
import { renderComposable } from '../helpers'
import { __setOverrideDelay, __resetCachedDelay } from '../../src/internal/rate-limiter'

async function mountWithRouter<T>(
  router: ReturnType<typeof createRouter>,
  factory: () => T,
  cleanupStack: Array<() => void>
) {
  const { result, unmount } = await renderComposable(router, factory)
  cleanupStack.push(unmount)
  return result
}

describe('integration: edge cases', () => {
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

  async function mountState<T>(url: string, factory: () => T) {
    await router.push(url)
    return mountWithRouter(router, factory, cleanups)
  }

  describe('empty and null values', () => {
    it('treats empty string as explicit value', async () => {
      const [state] = await mountState('/?search=', () => useQueryState('search', parseAsString))
      expect(state.value).toBe('')
    })

    it('allows clearing parameter via null', async () => {
      const [, setState] = await mountState('/?search=hello', () =>
        useQueryState('search', parseAsString, { debounce: 10 })
      )

      setState(null)
      await new Promise((resolve) => setTimeout(resolve, 40))
      expect(router.currentRoute.value.query.search).toBeUndefined()
    })
  })

  describe('special characters and encoding', () => {
    it('handles URL encoded values', async () => {
      const [state] = await mountState('/?search=hello%20world', () =>
        useQueryState('search', parseAsString)
      )
      expect(state.value).toBe('hello world')
    })

    it('preserves unicode characters', async () => {
      const [state] = await mountState('/?search=%E2%9C%A8', () =>
        useQueryState('search', parseAsString)
      )
      expect(state.value).toBe('\u2728')
    })
  })

  describe('large values and warnings', () => {
    it('allows very long strings but warns when exceeding limit', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const [, setState] = await mountState('/', () =>
        useQueryState('data', parseAsString, { debounce: 10 })
      )

      setState('x'.repeat(2100))
      await new Promise((resolve) => setTimeout(resolve, 40))
      expect(warnSpy).toHaveBeenCalled()
      warnSpy.mockRestore()
    })
  })

  describe('numeric boundaries', () => {
    it('serializes extreme integers', async () => {
      const [, setState] = await mountState('/', () =>
        useQueryState('num', parseAsInteger, { debounce: 10 })
      )

      setState(Number.MAX_SAFE_INTEGER)
      await new Promise((resolve) => setTimeout(resolve, 40))
      expect(router.currentRoute.value.query.num).toBe(String(Number.MAX_SAFE_INTEGER))
    })

    it('handles floating point precision', async () => {
      const [, setState] = await mountState('/', () =>
        useQueryState('price', parseAsFloat, { debounce: 10 })
      )

      setState(0.00001)
      await new Promise((resolve) => setTimeout(resolve, 40))
      expect(Number(router.currentRoute.value.query.price)).toBeCloseTo(0.00001)
    })
  })

  describe('arrays and defaults', () => {
    it('handles multiple values by picking first instance', async () => {
      const [state] = await mountState('/?id=first&id=second', () =>
        useQueryState('id', parseAsString)
      )
      expect(state.value).toBe('first')
    })

    it('removes default values from URL when configured', async () => {
      const [, setState] = await mountState('/?limit=25', () =>
        useQueryState('limit', parseAsInteger.withDefault(20), { debounce: 10 })
      )

      setState(20)
      await new Promise((resolve) => setTimeout(resolve, 40))
      expect(router.currentRoute.value.query.limit).toBeUndefined()
    })
  })

  describe('state synchronization timing', () => {
    it('keeps state consistent through sequential updates', async () => {
      const result = await mountState('/?a=1&b=2', () => ({
        a: useQueryState('a', parseAsInteger, { debounce: 10 }),
        b: useQueryState('b', parseAsInteger, { debounce: 10 })
      }))

      result.a[1](10)
      result.b[1](20)
      await new Promise((resolve) => setTimeout(resolve, 40))

      expect(router.currentRoute.value.query.a).toBe('10')
      expect(router.currentRoute.value.query.b).toBe('20')
    })

    it('handles navigation during pending updates', async () => {
      const [state, setState] = await mountState('/?num=1', () =>
        useQueryState('num', parseAsInteger, { debounce: 50 })
      )

      setState(2)
      await new Promise((resolve) => setTimeout(resolve, 10))
      await router.push('/?num=10')
      expect(state.value).toBe(10)
      await new Promise((resolve) => setTimeout(resolve, 80))
      expect(router.currentRoute.value.query.num).toBe('10')
    })
  })
})
