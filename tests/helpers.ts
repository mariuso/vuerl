import { createApp, defineComponent } from 'vue'
import type { App } from 'vue'
import type { Router } from 'vue-router'

interface RenderResult<T> {
  result: T
  unmount: () => void
}

export async function renderComposable<T>(router: Router, factory: () => T): Promise<RenderResult<T>> {
  let composableResult!: T

  const TestComponent = defineComponent({
    setup() {
      composableResult = factory()
      return () => null
    }
  })

  const app: App = createApp(TestComponent)
  app.use(router)

  const container = document.createElement('div')
  document.body.appendChild(container)

  app.mount(container)
  await router.isReady()

  return {
    result: composableResult,
    unmount: () => {
      app.unmount()
      if (container.parentNode) {
        container.parentNode.removeChild(container)
      }
    }
  }
}
