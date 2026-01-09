import type { QueryValue } from '../types'

export function normalizeQueryValue(value: unknown): QueryValue {
  if (value === undefined || value === null) {
    return null
  }

  if (Array.isArray(value)) {
    return (value.filter((item): item is string => typeof item === 'string'))
  }

  return typeof value === 'string' ? value : null
}

export function buildQueryString(query: Record<string, string | string[] | undefined>): string {
  const params = new URLSearchParams()

  for (const [key, value] of Object.entries(query)) {
    if (typeof value === 'string') {
      params.append(key, value)
      continue
    }

    if (Array.isArray(value)) {
      for (const entry of value) {
        if (typeof entry === 'string') {
          params.append(key, entry)
        }
      }
    }
  }

  return params.toString()
}

export function cloneValue<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.slice() as unknown as T
  }

  if (value instanceof Date) {
    return new Date(value) as unknown as T
  }

  if (value && typeof value === 'object') {
    return { ...(value as Record<string, unknown>) } as T
  }

  return value
}
