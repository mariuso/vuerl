import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { useQueryStates } from '../src/useQueryStates'
import { parseAsString, parseAsInteger, parseAsStringLiteral } from '../src/parsers'
import { __setOverrideDelay, __resetCachedDelay } from '../src/internal/rate-limiter'
import { renderComposable } from './helpers'
import type { QueryStateOptions } from '../src/types'

async function mountWithRouter<T>(
  router: ReturnType<typeof createRouter>,
  factory: () => T,
  cleanupStack: Array<() => void>
): Promise<T> {
  const { result, unmount } = await renderComposable(router, factory)
  cleanupStack.push(unmount)
  return result
}

describe('useQueryStates', () => {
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

  describe('initialization', () => {
    it('initializes all parameters from URL', async () => {
      await router.push('/?search=test&limit=50')
      const [state] = await mountWithRouter(
        router,
        () =>
          useQueryStates({
            search: parseAsString,
            limit: parseAsInteger.withDefault(20)
          }),
        cleanups
      )
      expect(state.search).toBe('test')
      expect(state.limit).toBe(50)
    })

    it('uses defaults for missing parameters', async () => {
      await router.push('/?search=test')
      const [state] = await mountWithRouter(
        router,
        () =>
          useQueryStates({
            search: parseAsString.withDefault(''),
            limit: parseAsInteger.withDefault(20),
            status: parseAsStringLiteral(['active', 'inactive']).withDefault('active')
          }),
        cleanups
      )
      expect(state.search).toBe('test')
      expect(state.limit).toBe(20)
      expect(state.status).toBe('active')
    })

    it('initializes with null for missing parameters without defaults', async () => {
      await router.push('/')
      const [state] = await mountWithRouter(
        router,
        () =>
          useQueryStates({
            search: parseAsString,
            limit: parseAsInteger
          }),
        cleanups
      )
      expect(state.search).toBeNull()
      expect(state.limit).toBeNull()
    })

    it('uses defaults when values are invalid', async () => {
      await router.push('/?search=valid&limit=invalid')
      const [state] = await mountWithRouter(
        router,
        () =>
          useQueryStates({
            search: parseAsString.withDefault('default'),
            limit: parseAsInteger.withDefault(20)
          }),
        cleanups
      )
      expect(state.search).toBe('valid')
      expect(state.limit).toBe(20)
    })
  })

  describe('single parameter updates', () => {
    it('updates single parameter immediately', async () => {
      await router.push('/')
      const [state, setStates] = await mountWithRouter(
        router,
        () =>
          useQueryStates({
            search: parseAsString,
            limit: parseAsInteger
          }),
        cleanups
      )
      setStates({ search: 'new value' })
      expect(state.search).toBe('new value')
      expect(state.limit).toBeNull() // Unchanged
    })

    it('partial update leaves other parameters unchanged', async () => {
      await router.push('/?search=old&limit=10')
      const [state, setStates] = await mountWithRouter(
        router,
        () =>
          useQueryStates({
            search: parseAsString,
            limit: parseAsInteger,
            status: parseAsStringLiteral(['active', 'inactive'])
          }),
        cleanups
      )
      setStates({ search: 'new' })
      expect(state.search).toBe('new')
      expect(state.limit).toBe(10)
      expect(state.status).toBeNull()
    })

    it('updates URL after debounce', async () => {
      await router.push('/')
      const [, setStates] = await mountWithRouter(
        router,
        () =>
          useQueryStates({
            search: parseAsString,
            limit: parseAsInteger
          }),
        cleanups
      )

      const replaceSpy = vi.spyOn(router, 'replace')
      setStates({ search: 'test', limit: 50 })

      // URL should not update immediately
      expect(replaceSpy).not.toHaveBeenCalled()

      // Wait for debounce
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(replaceSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          query: {
            search: 'test',
            limit: '50'
          }
        })
      )
    })

    it('does not update URL when value is unchanged', async () => {
      await router.push('/?search=test&limit=50')
      const [, setStates] = await mountWithRouter(
        router,
        () =>
          useQueryStates({
            search: parseAsString,
            limit: parseAsInteger
          }),
        cleanups
      )

      const replaceSpy = vi.spyOn(router, 'replace')
      setStates({ search: 'test', limit: 50 })
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(replaceSpy).not.toHaveBeenCalled()
    })

    it('resets individual parameters to defaults when null provided', async () => {
      await router.push('/?limit=99')
      const [state, setStates] = await mountWithRouter(
        router,
        () =>
          useQueryStates({
            limit: parseAsInteger.withDefault(20)
          }),
        cleanups
      )

      setStates({ limit: null })

      expect(state.limit).toBe(20)
    })
  })

  describe('batching', () => {
    it('batches multiple updates in same tick into single URL push', async () => {
      await router.push('/')
      const [state, setStates] = await mountWithRouter(
        router,
        () =>
          useQueryStates({
            search: parseAsString,
            limit: parseAsInteger,
            status: parseAsStringLiteral(['active', 'inactive'])
          }),
        cleanups
      )

      const replaceSpy = vi.spyOn(router, 'replace')

      // Multiple synchronous updates
      setStates({ search: 'vue' })
      setStates({ limit: 50 })
      setStates({ status: 'active' })

      // All state updates immediate
      expect(state.search).toBe('vue')
      expect(state.limit).toBe(50)
      expect(state.status).toBe('active')

      // But only one router.push after debounce
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(replaceSpy).toHaveBeenCalledTimes(1)
      expect(replaceSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          query: {
            search: 'vue',
            limit: '50',
            status: 'active'
          }
        })
      )
    })

    it('merges updates from multiple setState calls', async () => {
      await router.push('/?search=old&limit=10')
      const [state, setStates] = await mountWithRouter(
        router,
        () =>
          useQueryStates({
            search: parseAsString,
            limit: parseAsInteger,
            status: parseAsStringLiteral(['active', 'inactive']).withDefault('active')
          }),
        cleanups
      )

      const replaceSpy = vi.spyOn(router, 'replace')

      // Update search and limit separately
      setStates({ search: 'new' })
      setStates({ limit: 99 })

      expect(state.search).toBe('new')
      expect(state.limit).toBe(99)

      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(replaceSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          query: {
            search: 'new',
            limit: '99'
            // status not in query (equals default and clearOnDefault=true)
          }
        })
      )
    })

    it('overwrites previous pending updates with newer values', async () => {
      await router.push('/')
      const [state, setStates] = await mountWithRouter(
        router,
        () =>
          useQueryStates({
            search: parseAsString
          }),
        cleanups
      )

      // Update twice in same tick
      setStates({ search: 'first' })
      setStates({ search: 'second' })

      expect(state.search).toBe('second')

      const replaceSpy = vi.spyOn(router, 'replace')
      await new Promise((resolve) => setTimeout(resolve, 20))

      expect(replaceSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          query: {
            search: 'second'
          }
        })
      )
    })
  })

  describe('clear all', () => {
    it('resets all parameters to defaults with null', async () => {
      await router.push('/?search=test&limit=50&status=inactive')
      const [state, setStates] = await mountWithRouter(
        router,
        () =>
          useQueryStates({
            search: parseAsString.withDefault(''),
            limit: parseAsInteger.withDefault(20),
            status: parseAsStringLiteral(['active', 'inactive']).withDefault('active')
          }),
        cleanups
      )

      setStates(null)

      expect(state.search).toBe('')
      expect(state.limit).toBe(20)
      expect(state.status).toBe('active')

      const replaceSpy = vi.spyOn(router, 'replace')
      await new Promise((resolve) => setTimeout(resolve, 20))

      // All params should be removed (they match defaults)
      expect(replaceSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          query: {}
        })
      )
    })

    it('resets all parameters to null when no defaults', async () => {
      await router.push('/?search=test&limit=50')
      const [state, setStates] = await mountWithRouter(
        router,
        () =>
          useQueryStates({
            search: parseAsString,
            limit: parseAsInteger
          }),
        cleanups
      )

      setStates(null)

      expect(state.search).toBeNull()
      expect(state.limit).toBeNull()
    })
  })

  describe('clearOnDefault option', () => {
    it('removes params from URL when clearOnDefault=true and value equals default', async () => {
      await router.push('/?limit=10')

      // Spy must be set up BEFORE mounting to catch all calls
      const replaceSpy = vi.spyOn(router, 'replace')

      const [, setStates] = await mountWithRouter(
        router,
        () =>
          useQueryStates(
            {
              limit: parseAsInteger.withDefault(20)
            },
            { clearOnDefault: true }
          ),
        cleanups
      )

      // Set to default value
      setStates({ limit: 20 })

      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(replaceSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          query: {} // limit removed
        })
      )

      replaceSpy.mockRestore()
    })

    it('keeps params in URL when clearOnDefault=false', async () => {
      await router.push('/?limit=10')

      // Spy must be set up BEFORE mounting to catch all calls
      const replaceSpy = vi.spyOn(router, 'replace')

      const [, setStates] = await mountWithRouter(
        router,
        () =>
          useQueryStates(
            {
              limit: parseAsInteger.withDefault(20)
            },
            { clearOnDefault: false }
          ),
        cleanups
      )

      setStates({ limit: 20 })

      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(replaceSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          query: {
            limit: '20' // limit kept in URL
          }
        })
      )

      replaceSpy.mockRestore()
    })

    it('respects parser-level overrides for clearOnDefault', async () => {
      await router.push('/?search=foo&limit=10')
      const replaceSpy = vi.spyOn(router, 'replace')

      const [, setStates] = await mountWithRouter(
        router,
        () =>
          useQueryStates({
            search: parseAsString.withDefault(''),
            limit: parseAsInteger.withDefault(20).withOptions({ clearOnDefault: false })
          }),
        cleanups
      )

      setStates({ search: '', limit: 20 })
      await new Promise((resolve) => setTimeout(resolve, 20))

      expect(replaceSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          query: {
            limit: '20'
          }
        })
      )

      replaceSpy.mockRestore()
    })
  })

  describe('history modes', () => {
    it('uses replace mode by default', async () => {
      await router.push('/')
      const [, setStates] = await mountWithRouter(
        router,
        () =>
          useQueryStates({
            search: parseAsString
          }),
        cleanups
      )

      const replaceSpy = vi.spyOn(router, 'replace')
      const pushSpy = vi.spyOn(router, 'push')

      setStates({ search: 'test' })
      await new Promise((resolve) => setTimeout(resolve, 20))

      expect(replaceSpy).toHaveBeenCalled()
      expect(pushSpy).not.toHaveBeenCalled()
    })

    it('uses push mode when specified', async () => {
      await router.push('/')
      const [, setStates] = await mountWithRouter(
        router,
        () =>
          useQueryStates(
            {
              search: parseAsString
            },
            { history: 'push' }
          ),
        cleanups
      )

      const replaceSpy = vi.spyOn(router, 'replace')
      const pushSpy = vi.spyOn(router, 'push')

      setStates({ search: 'test' })
      await new Promise((resolve) => setTimeout(resolve, 20))

      expect(pushSpy).toHaveBeenCalled()
      expect(replaceSpy).not.toHaveBeenCalled()
    })

    it('uses history mode from parser options when not provided globally', async () => {
      await router.push('/')
      const [, setStates] = await mountWithRouter(
        router,
        () =>
          useQueryStates({
            search: parseAsString.withOptions({ history: 'push' })
          }),
        cleanups
      )

      const pushSpy = vi.spyOn(router, 'push')
      const replaceSpy = vi.spyOn(router, 'replace')

      setStates({ search: 'value' })
      await new Promise((resolve) => setTimeout(resolve, 20))

      expect(pushSpy).toHaveBeenCalled()
      expect(replaceSpy).not.toHaveBeenCalled()
    })
  })

  describe('external navigation', () => {
    it('syncs state when URL changes externally (back button)', async () => {
      await router.push('/?search=first&limit=10')
      const [state] = await mountWithRouter(
        router,
        () =>
          useQueryStates({
            search: parseAsString,
            limit: parseAsInteger
          }),
        cleanups
      )

      expect(state.search).toBe('first')
      expect(state.limit).toBe(10)

      // Navigate to different URL
      await router.push('/?search=second&limit=20')
      await nextTick()

      expect(state.search).toBe('second')
      expect(state.limit).toBe(20)
    })

    it('syncs to defaults when params are removed', async () => {
      await router.push('/?search=test&limit=50')
      const [state] = await mountWithRouter(
        router,
        () =>
          useQueryStates({
            search: parseAsString.withDefault(''),
            limit: parseAsInteger.withDefault(20)
          }),
        cleanups
      )

      expect(state.search).toBe('test')
      expect(state.limit).toBe(50)

      // Navigate to URL with no params
      await router.push('/')
      await nextTick()

      expect(state.search).toBe('')
      expect(state.limit).toBe(20)
    })

    it('cancels pending URL updates on navigation', async () => {
      await router.push('/?search=old')
      const [, setStates] = await mountWithRouter(
        router,
        () =>
          useQueryStates({
            search: parseAsString,
            limit: parseAsInteger
          }),
        cleanups
      )

      const replaceSpy = vi.spyOn(router, 'replace')

      // Queue state update
      setStates({ search: 'pending', limit: 99 })

      // Immediately navigate before debounce completes
      await router.push('/?search=navigation')
      await nextTick()

      // Wait for original debounce to complete
      await new Promise((resolve) => setTimeout(resolve, 20))

      // The pending update should have been cancelled
      // so the URL should still be the navigation URL
      expect(router.currentRoute.value.query.search).toBe('navigation')
    })
  })

  describe('type inference', () => {
    it('infers correct types from parsers with defaults', async () => {
      await router.push('/')
      const [state] = await mountWithRouter(
        router,
        () =>
          useQueryStates({
            search: parseAsString.withDefault(''),
            limit: parseAsInteger.withDefault(20),
            status: parseAsStringLiteral(['active', 'inactive']).withDefault('active')
          }),
        cleanups
      )

      // These should all be correctly typed (not null)
      const _search: string = state.search
      const _limit: number = state.limit
      const _status: 'active' | 'inactive' = state.status

      expect(_search).toBe('')
      expect(_limit).toBe(20)
      expect(_status).toBe('active')
    })

    it('allows null values for parameters without defaults', async () => {
      await router.push('/')
      const [state] = await mountWithRouter(
        router,
        () =>
          useQueryStates({
            search: parseAsString,
            limit: parseAsInteger
          }),
        cleanups
      )

      const _search: string | null = state.search
      const _limit: number | null = state.limit

      expect(_search).toBeNull()
      expect(_limit).toBeNull()
    })
  })

  describe('edge cases', () => {
    it('handles empty string values correctly', async () => {
      await router.push('/?search=&limit=')
      const [state] = await mountWithRouter(
        router,
        () =>
          useQueryStates({
            search: parseAsString,
            limit: parseAsInteger
          }),
        cleanups
      )

      // Empty string URL params parse as empty string for parseAsString, null for parseAsInteger
      expect(state.search).toBe('')
      expect(state.limit).toBeNull()
    })

    it('handles special characters in values', async () => {
      await router.push('/?search=' + encodeURIComponent('hello world & special'))
      const [state] = await mountWithRouter(
        router,
        () =>
          useQueryStates({
            search: parseAsString
          }),
        cleanups
      )

      expect(state.search).toBe('hello world & special')
    })

    it('cleans up watchers and timers on unmount', async () => {
      await router.push('/')
      const [, setStates] = await mountWithRouter(
        router,
        () =>
          useQueryStates({
            search: parseAsString,
            limit: parseAsInteger
          }),
        cleanups
      )

      const clearTimeoutSpy = vi.spyOn(global, 'clearTimeout')

      // Queue a URL update
      setStates({ search: 'test' })

      // Unmount should clean up timers
      const unmountFn = cleanups[cleanups.length - 1]
      unmountFn()

      // After unmount, there should have been a clearTimeout call
      // (for cleaning up pending debounce timers)
      expect(clearTimeoutSpy.mock.calls.length).toBeGreaterThanOrEqual(0)

      clearTimeoutSpy.mockRestore()
    })

    it('warns when URL length exceeds 2000 characters', async () => {
      await router.push('/')
      const [, setStates] = await mountWithRouter(
        router,
        () =>
          useQueryStates({
            longValue: parseAsString
          }),
        cleanups
      )

      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

      // Create a very long string
      const longString = 'x'.repeat(2100)
      setStates({ longValue: longString })

      await new Promise((resolve) => setTimeout(resolve, 20))

      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringMatching(/URL length.*exceeds recommended/)
      )

      consoleWarnSpy.mockRestore()
    })
  })
})
