import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { useQueryState } from '../../src/useQueryState'
import {
  parseAsString,
  parseAsInteger,
  parseAsBoolean,
  parseAsStringLiteral
} from '../../src/parsers'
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

describe('integration: router synchronization', () => {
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

  describe('multiple query parameters', () => {
    it('reads multiple independent parameters', async () => {
      const result = await mountState('/?search=hello&count=5', () => ({
        search: useQueryState('search', parseAsString),
        count: useQueryState('count', parseAsInteger)
      }))

      const [searchState] = result.search
      const [countState] = result.count

      expect(searchState.value).toBe('hello')
      expect(countState.value).toBe(5)
    })

    it('updates parameters independently without clobbering others', async () => {
      const result = await mountState('/?search=hello&count=5', () => ({
        search: useQueryState('search', parseAsString, { debounce: 10 }),
        count: useQueryState('count', parseAsInteger, { debounce: 10 })
      }))

      const [, setSearch] = result.search
      const [, setCount] = result.count

      setSearch('world')
      await new Promise((resolve) => setTimeout(resolve, 30))
      expect(router.currentRoute.value.query.search).toBe('world')
      expect(router.currentRoute.value.query.count).toBe('5')

      setCount(10)
      await new Promise((resolve) => setTimeout(resolve, 30))
      expect(router.currentRoute.value.query.count).toBe('10')
    })

    it('supports combined filter scenarios', async () => {
      const result = await mountState('/?q=test&status=active&limit=20', () => ({
        search: useQueryState('q', parseAsString),
        status: useQueryState(
          'status',
          parseAsStringLiteral(['active', 'inactive'] as const)
        ),
        limit: useQueryState('limit', parseAsInteger)
      }))

      expect(result.search[0].value).toBe('test')
      expect(result.status[0].value).toBe('active')
      expect(result.limit[0].value).toBe(20)
    })
  })

  describe('shareable URLs and bookmarks', () => {
    it('updates router query for shareable URLs', async () => {
      const result = await mountState('/', () => ({
        search: useQueryState('q', parseAsString, { debounce: 10 }),
        count: useQueryState('count', parseAsInteger, { debounce: 10 })
      }))

      result.search[1]('demo')
      result.count[1](25)
      await new Promise((resolve) => setTimeout(resolve, 40))

      expect(router.currentRoute.value.query.q).toBe('demo')
      expect(router.currentRoute.value.query.count).toBe('25')
    })

    it('restores complete state from bookmarked URL', async () => {
      const result = await mountState('/?q=bookmarked&active=true&limit=50', () => ({
        search: useQueryState('q', parseAsString),
        active: useQueryState('active', parseAsBoolean),
        limit: useQueryState('limit', parseAsInteger)
      }))

      expect(result.search[0].value).toBe('bookmarked')
      expect(result.active[0].value).toBe(true)
      expect(result.limit[0].value).toBe(50)
    })

    it('applies defaults for missing bookmark parameters', async () => {
      const result = await mountState('/?q=bookmark', () => ({
        search: useQueryState('q', parseAsString),
        active: useQueryState('active', parseAsBoolean.withDefault(false)),
        limit: useQueryState('limit', parseAsInteger.withDefault(10))
      }))

      expect(result.search[0].value).toBe('bookmark')
      expect(result.active[0].value).toBe(false)
      expect(result.limit[0].value).toBe(10)
    })
  })

  describe('navigation synchronization', () => {
    it('applies defaults when navigating away and back', async () => {
      const [state] = await mountState('/?count=5', () =>
        useQueryState('count', parseAsInteger.withDefault(0))
      )

      expect(state.value).toBe(5)
      await router.push('/')
      expect(state.value).toBe(0)
      await router.push('/?count=10')
      expect(state.value).toBe(10)
    })

    it('handles external navigation during pending update', async () => {
      const [state, setState] = await mountState('/?count=1', () =>
        useQueryState('count', parseAsInteger, { debounce: 30 })
      )

      setState(2)
      await router.push('/?count=10')
      expect(state.value).toBe(10)
      await new Promise((resolve) => setTimeout(resolve, 60))
      expect(router.currentRoute.value.query.count).toBe('10')
    })

    it('handles rapid state changes without desync', async () => {
      const [state, setState] = await mountState('/', () =>
        useQueryState('count', parseAsInteger, { debounce: 10 })
      )

      for (let i = 0; i < 5; i += 1) {
        setState(i)
      }

      expect(state.value).toBe(4)
      await new Promise((resolve) => setTimeout(resolve, 40))
      expect(router.currentRoute.value.query.count).toBe('4')
    })
  })

  describe('validation and recovery', () => {
    it('validates literal parameters and recovers from invalid states', async () => {
      const result = await mountState('/?status=invalid', () => ({
        status: useQueryState(
          'status',
          parseAsStringLiteral(['active', 'inactive'] as const).withDefault('active'),
          { debounce: 10 }
        ),
        count: useQueryState('count', parseAsInteger.withDefault(0), { debounce: 10 })
      }))

      expect(result.status[0].value).toBe('active')
      await router.push('/?status=inactive')
      expect(result.status[0].value).toBe('inactive')

      result.count[1](42)
      await new Promise((resolve) => setTimeout(resolve, 40))
      expect(router.currentRoute.value.query.count).toBe('42')
    })
  })
})
