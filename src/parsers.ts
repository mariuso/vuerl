import type { BuildableParser, Parser, QueryStateOptions, QueryValue } from './types'

function getSingleValue(value: QueryValue): string | null {
  if (value === null) {
    return null
  }
  if (Array.isArray(value)) {
    return value[0] ?? null
  }
  return value
}

function getArrayValues(value: QueryValue): string[] {
  if (value === null) {
    return []
  }
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === 'string')
  }
  return value.length === 0 ? [] : [value]
}

/**
 * Creates a parser from a base parser with optional default value and options
 */
function createBuildable<T>(base: Parser<T>): BuildableParser<T> {
  const buildable: BuildableParser<T> = {
    ...base,
    withDefault<D extends T>(defaultValue: D): BuildableParser<T> & { default: D } {
      return createBuildable({
        ...base,
        default: defaultValue
      }) as BuildableParser<T> & { default: D }
    },
    withOptions(options: Partial<QueryStateOptions>): BuildableParser<T> {
      return createBuildable({
        ...base,
        options: {
          ...(base.options ?? {}),
          ...options
        }
      })
    }
  }
  return buildable
}

/**
 * Parse raw string values
 * Returns null for null/undefined input
 *
 * @example
 * ```typescript
 * const [search] = useQueryState('q', parseAsString)
 * const [search] = useQueryState('q', parseAsString.withDefault(''))
 * ```
 */
export const parseAsString: BuildableParser<string> = createBuildable({
  parse: (value) => getSingleValue(value),
  serialize: (value) => (value ?? null)
})

/**
 * Parse integer values
 * Returns null for non-numeric input or NaN
 *
 * @example
 * ```typescript
 * const [count] = useQueryState('count', parseAsInteger)
 * const [count] = useQueryState('count', parseAsInteger.withDefault(0))
 * ```
 */
export const parseAsInteger: BuildableParser<number> = createBuildable({
  parse: (value) => {
    const rawValue = getSingleValue(value)
    if (!rawValue) return null
    const normalized = rawValue.trim()
    if (!/^-?\d+$/.test(normalized)) {
      return null
    }
    const num = parseInt(normalized, 10)
    return Number.isNaN(num) ? null : num
  },
  serialize: (value) => {
    if (value === null || value === undefined) return null
    return String(Math.floor(value))
  }
})

/**
 * Parse floating point values
 * Returns null for non-numeric input or NaN/Infinity
 *
 * @example
 * ```typescript
 * const [price] = useQueryState('price', parseAsFloat)
 * const [price] = useQueryState('price', parseAsFloat.withDefault(0.0))
 * ```
 */
export const parseAsFloat: BuildableParser<number> = createBuildable({
  parse: (value) => {
    const rawValue = getSingleValue(value)
    if (!rawValue) return null
    const normalized = rawValue.trim()
    if (!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) {
      return null
    }
    const num = parseFloat(normalized)
    return Number.isFinite(num) ? num : null
  },
  serialize: (value) => {
    if (value === null || value === undefined) return null
    return String(value)
  }
})

/**
 * Parse boolean values
 * Accepts 'true'/'false' strings (case-insensitive)
 * Returns null for invalid input
 *
 * @example
 * ```typescript
 * const [isActive] = useQueryState('active', parseAsBoolean)
 * const [isActive] = useQueryState('active', parseAsBoolean.withDefault(false))
 * ```
 */
export const parseAsBoolean: BuildableParser<boolean> = createBuildable({
  parse: (value) => {
    const rawValue = getSingleValue(value)
    if (!rawValue) return null
    const lower = rawValue.toLowerCase()
    if (lower === 'true') return true
    if (lower === 'false') return false
    return null
  },
  serialize: (value) => {
    if (value === null || value === undefined) return null
    return String(value)
  }
})

/**
 * Parse string literal (enum-like) values
 * Provides type-safe string enum handling with compile-time validation
 * Returns null for values not in the allowed set
 *
 * @example
 * ```typescript
 * const [sort] = useQueryState(
 *   'sort',
 *   parseAsStringLiteral(['asc', 'desc']).withDefault('asc')
 * )
 * // Type is now Ref<'asc' | 'desc'>, not string
 * ```
 */
export function parseAsStringLiteral<const T extends readonly string[]>(
  values: T
): BuildableParser<T[number]> {
  const valueSet = new Set(values)

  return createBuildable<T[number]>({
    parse: (value) => {
      const rawValue = getSingleValue(value)
      if (!rawValue) return null
      return valueSet.has(rawValue) ? (rawValue as T[number]) : null
    },
    serialize: (value) => {
      if (value === null || value === undefined) return null
      return String(value)
    }
  })
}

/**
 * Parse number literal (enum-like) values
 * Provides type-safe number enum handling with compile-time validation
 * Returns null for values not in the allowed set
 *
 * @example
 * ```typescript
 * const [limit] = useQueryState(
 *   'limit',
 *   parseAsNumberLiteral([10, 20, 50]).withDefault(20)
 * )
 * // Type is now Ref<10 | 20 | 50>, not number
 * ```
 */
export function parseAsNumberLiteral<const T extends readonly number[]>(
  values: T
): BuildableParser<T[number]> {
  const valueSet = new Set(values)

  return createBuildable<T[number]>({
    parse: (value) => {
      const rawValue = getSingleValue(value)
      if (!rawValue) return null
      const num = parseInt(rawValue, 10)
      return !isNaN(num) && valueSet.has(num) ? (num as T[number]) : null
    },
    serialize: (value) => {
      if (value === null || value === undefined) return null
      return String(Math.floor(value))
    }
  })
}

/**
 * Parse string enums into typed values
 */
export function parseAsStringEnum<TEnum extends Record<string, string | number>>(
  enumObject: TEnum
): BuildableParser<TEnum[keyof TEnum]> {
  const enumValues = new Set(
    Object.values(enumObject).filter((entry): entry is TEnum[keyof TEnum] => typeof entry === 'string')
  )

  return createBuildable<TEnum[keyof TEnum]>({
    parse: (value) => {
      const rawValue = getSingleValue(value)
      if (!rawValue) return null
      return enumValues.has(rawValue as TEnum[keyof TEnum]) ? (rawValue as TEnum[keyof TEnum]) : null
    },
    serialize: (value) => {
      if (value === null || value === undefined) return null
      return String(value)
    }
  })
}

/**
 * Parse comma-separated or custom-separated values into arrays
 * Each item is parsed using the provided itemParser
 * Returns null for null/undefined input
 *
 * @example
 * ```typescript
 * const [ids] = useQueryState('ids', parseAsArrayOf(parseAsInteger))
 * // ?ids=1,2,3 → [1, 2, 3]
 *
 * const [tags] = useQueryState('tags', parseAsArrayOf(parseAsString, '|'))
 * // ?tags=a|b|c → ['a', 'b', 'c']
 * ```
 */
export function parseAsArrayOf<T>(
  itemParser: Parser<T>,
  separator: string = ','
): BuildableParser<T[]> {
  return createBuildable<T[]>({
    parse: (value) => {
      const rawValue = getSingleValue(value)
      if (!rawValue) return []
      return rawValue
        .split(separator)
        .map((item) => itemParser.parse(item.trim()))
        .filter((item): item is T => item !== null)
    },
    serialize: (value) => {
      if (!value || value.length === 0) return null
      const serialized = value
        .map((item) => itemParser.serialize(item))
        .flatMap((result) => {
          if (result === null) {
            return []
          }
          return Array.isArray(result) ? result : [result]
        })
        .filter((s): s is string => typeof s === 'string')
      return serialized.length > 0 ? serialized.join(separator) : null
    },
    eq: (a, b) => {
      if (!a && !b) return true
      if (!a || !b) return false
      if (a.length !== b.length) return false
      return a.every((v, i) => {
        const itemEq = itemParser.eq
        return itemEq ? itemEq(v, b[i]) : v === b[i]
      })
    },
    default: [] as unknown as T[]
  })
}

/**
 * Parse repeated query parameters (native arrays) into typed arrays
 */
export function parseAsNativeArrayOf<T>(itemParser: Parser<T>): BuildableParser<T[]> {
  return createBuildable<T[]>({
    parse: (value) => {
      const inputs = getArrayValues(value)
      if (inputs.length === 0) return []
      return inputs
        .map((entry) => itemParser.parse(entry))
        .filter((item): item is T => item !== null)
    },
    serialize: (value) => {
      if (!value || value.length === 0) return null
      const serialized = value
        .map((item) => itemParser.serialize(item))
        .flatMap((result) => {
          if (result === null) {
            return []
          }
          return Array.isArray(result) ? result : [result]
        })
        .filter((entry): entry is string => typeof entry === 'string')
      return serialized.length > 0 ? serialized : null
    },
    eq: (a, b) => {
      if (!a && !b) return true
      if (!a || !b) return false
      if (a.length !== b.length) return false
      return a.every((v, i) => {
        const itemEq = itemParser.eq
        return itemEq ? itemEq(v, b[i]) : v === b[i]
      })
    },
    default: [] as unknown as T[]
  })
}

/**
 * Parse ISO 8601 date strings (YYYY-MM-DD)
 * Returns null for invalid date strings
 *
 * @example
 * ```typescript
 * const [date] = useQueryState('date', parseAsIsoDate)
 * // ?date=2025-11-22 → Date(2025-11-22T00:00:00Z)
 * ```
 */
export const parseAsIsoDate: BuildableParser<Date> = createBuildable({
  parse: (value) => {
    const rawValue = getSingleValue(value)
    if (!rawValue) return null
    // Match ISO date format: YYYY-MM-DD
    const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.test(rawValue)
    if (!dateMatch) return null
    const date = new Date(rawValue + 'T00:00:00Z')
    return isNaN(date.getTime()) ? null : date
  },
  serialize: (value) => {
    if (!value) return null
    // Use toISOString but extract just the date part
    const iso = value.toISOString()
    return iso.split('T')[0]
  },
  eq: (a, b) => {
    if (!a && !b) return true
    if (!a || !b) return false
    return a.getTime() === b.getTime()
  }
})

/**
 * Parse ISO 8601 datetime strings with timezone
 * Supports formats: 2025-11-22T10:30:00Z and 2025-11-22T10:30:00+01:00
 * Returns null for invalid datetime strings
 *
 * @example
 * ```typescript
 * const [datetime] = useQueryState('created', parseAsIsoDateTime)
 * // ?created=2025-11-22T10:30:00Z → Date(2025-11-22T10:30:00Z)
 * ```
 */
export const parseAsIsoDateTime: BuildableParser<Date> = createBuildable({
  parse: (value) => {
    const rawValue = getSingleValue(value)
    if (!rawValue) return null
    // Match ISO datetime with optional milliseconds and timezone: YYYY-MM-DDTHH:MM:SS(.sss)?(Z or ±HH:MM)
    const dateTimeMatch =
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(rawValue)
    if (!dateTimeMatch) return null
    const date = new Date(rawValue)
    return isNaN(date.getTime()) ? null : date
  },
  serialize: (value) => {
    if (!value) return null
    return value.toISOString()
  },
  eq: (a, b) => {
    if (!a && !b) return true
    if (!a || !b) return false
    return a.getTime() === b.getTime()
  }
})

/**
 * Parse JSON values with optional Zod schema validation
 * Returns null for invalid JSON or validation failures
 *
 * @example
 * ```typescript
 * const [filters] = useQueryState('f', parseAsJson())
 * // ?f={"status":"active"} → {status: "active"}
 *
 * // With Zod validation:
 * const filterSchema = z.object({ status: z.enum(['active', 'inactive']) })
 * const [filters] = useQueryState('f', parseAsJson(filterSchema))
 * ```
 */
export function parseAsJson<T = unknown>(schema?: any): BuildableParser<T> {
  return createBuildable<T>({
    parse: (value) => {
      const rawValue = getSingleValue(value)
      if (!rawValue) return null
      try {
        const parsed = JSON.parse(rawValue)
        // If schema provided, validate it
        if (schema) {
          const result = schema.safeParse ? schema.safeParse(parsed) : schema.parse?.(parsed)
          if (result && !result.success) return null
          return result?.data ?? parsed
        }
        return parsed
      } catch {
        return null
      }
    },
    serialize: (value) => {
      if (value === null || value === undefined) return null
      try {
        return JSON.stringify(value)
      } catch {
        return null
      }
    }
  })
}

/**
 * Parse hex color values (6 digit hex codes)
 * Accepts both with and without # prefix
 * Returns null for invalid hex values
 *
 * @example
 * ```typescript
 * const [color] = useQueryState('color', parseAsHex)
 * // ?color=ff00ff → 'ff00ff'
 * // ?color=%23ff00ff → 'ff00ff' (URL encoded #)
 * ```
 */
export const parseAsHex: BuildableParser<string> = createBuildable({
  parse: (value) => {
    const rawValue = getSingleValue(value)
    if (!rawValue) return null
    // Remove # if present
    const hex = rawValue.startsWith('#') ? rawValue.slice(1) : rawValue
    // Validate hex format (6 characters)
    if (!/^[0-9a-fA-F]{6}$/.test(hex)) return null
    return hex.toLowerCase()
  },
  serialize: (value) => {
    if (!value) return null
    return value
  }
})

export function withDefault<T, D extends T>(parser: Parser<T>, defaultValue: D): BuildableParser<T> & { default: D } {
  return createBuildable({
    ...parser,
    default: defaultValue
  }) as BuildableParser<T> & { default: D }
}
