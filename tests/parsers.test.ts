import { describe, it, expect } from 'vitest'
import type { Parser } from '../src/types'
import {
  parseAsString,
  parseAsInteger,
  parseAsFloat,
  parseAsBoolean,
  parseAsStringLiteral,
  parseAsNumberLiteral,
  parseAsStringEnum,
  parseAsArrayOf,
  parseAsNativeArrayOf,
  parseAsIsoDate,
  parseAsIsoDateTime,
  parseAsJson,
  parseAsHex,
  withDefault
} from '../src/parsers'

describe('parsers', () => {
  describe('parseAsString', () => {
    it('parses string values', () => {
      expect(parseAsString.parse('hello')).toBe('hello')
      expect(parseAsString.parse('world')).toBe('world')
    })

    it('preserves empty string', () => {
      expect(parseAsString.parse('')).toBe('')
    })

    it('returns null for null input', () => {
      expect(parseAsString.parse(null)).toBe(null)
    })

    it('serializes string values', () => {
      expect(parseAsString.serialize('hello')).toBe('hello')
      expect(parseAsString.serialize('world')).toBe('world')
    })

    it('returns null for null serialization', () => {
      expect(parseAsString.serialize(null)).toBe(null)
    })

    it('supports withDefault', () => {
      const parser = parseAsString.withDefault('default')
      expect(parser.default).toBe('default')
      expect(parser.parse('')).toBe('')
    })

    it('handles special characters', () => {
      expect(parseAsString.parse('hello world')).toBe('hello world')
      expect(parseAsString.parse('test@example.com')).toBe('test@example.com')
    })
  })

  describe('parseAsInteger', () => {
    it('parses integer strings', () => {
      expect(parseAsInteger.parse('42')).toBe(42)
      expect(parseAsInteger.parse('0')).toBe(0)
      expect(parseAsInteger.parse('-10')).toBe(-10)
    })

    it('returns null for non-numeric strings', () => {
      expect(parseAsInteger.parse('abc')).toBe(null)
      expect(parseAsInteger.parse('3.14')).toBe(null)
      expect(parseAsInteger.parse('12abc')).toBe(null)
    })

    it('returns null for NaN', () => {
      expect(parseAsInteger.parse('')).toBe(null)
      expect(parseAsInteger.parse(null)).toBe(null)
    })

    it('serializes numbers as strings', () => {
      expect(parseAsInteger.serialize(42)).toBe('42')
      expect(parseAsInteger.serialize(0)).toBe('0')
      expect(parseAsInteger.serialize(-10)).toBe('-10')
    })

    it('floors float values during serialization', () => {
      expect(parseAsInteger.serialize(3.7)).toBe('3')
      expect(parseAsInteger.serialize(3.2)).toBe('3')
    })

    it('returns null for null serialization', () => {
      expect(parseAsInteger.serialize(null)).toBe(null)
    })

    it('supports withDefault', () => {
      const parser = parseAsInteger.withDefault(10)
      expect(parser.default).toBe(10)
      expect(parser.parse('invalid')).toBe(null)
    })

    it('handles whitespace', () => {
      expect(parseAsInteger.parse('  42  ')).toBe(42)
    })
  })

  describe('parseAsFloat', () => {
    it('parses float strings', () => {
      expect(parseAsFloat.parse('3.14')).toBe(3.14)
      expect(parseAsFloat.parse('0.5')).toBe(0.5)
      expect(parseAsFloat.parse('-2.5')).toBe(-2.5)
    })

    it('parses integer strings as floats', () => {
      expect(parseAsFloat.parse('42')).toBe(42)
      expect(parseAsFloat.parse('0')).toBe(0)
    })

    it('returns null for non-numeric strings', () => {
      expect(parseAsFloat.parse('abc')).toBe(null)
      expect(parseAsFloat.parse('3.14.15')).toBe(null)
    })

    it('returns null for Infinity', () => {
      expect(parseAsFloat.parse('Infinity')).toBe(null)
      expect(parseAsFloat.parse('-Infinity')).toBe(null)
    })

    it('returns null for NaN', () => {
      expect(parseAsFloat.parse('NaN')).toBe(null)
      expect(parseAsFloat.parse('')).toBe(null)
    })

    it('serializes numbers as strings', () => {
      expect(parseAsFloat.serialize(3.14)).toBe('3.14')
      expect(parseAsFloat.serialize(42)).toBe('42')
      expect(parseAsFloat.serialize(0.5)).toBe('0.5')
    })

    it('returns null for null serialization', () => {
      expect(parseAsFloat.serialize(null)).toBe(null)
    })

    it('supports withDefault', () => {
      const parser = parseAsFloat.withDefault(0.0)
      expect(parser.default).toBe(0.0)
      expect(parser.parse('invalid')).toBe(null)
    })
  })

  describe('parseAsBoolean', () => {
    it('parses true strings', () => {
      expect(parseAsBoolean.parse('true')).toBe(true)
      expect(parseAsBoolean.parse('True')).toBe(true)
      expect(parseAsBoolean.parse('TRUE')).toBe(true)
    })

    it('parses false strings', () => {
      expect(parseAsBoolean.parse('false')).toBe(false)
      expect(parseAsBoolean.parse('False')).toBe(false)
      expect(parseAsBoolean.parse('FALSE')).toBe(false)
    })

    it('returns null for other values', () => {
      expect(parseAsBoolean.parse('yes')).toBe(null)
      expect(parseAsBoolean.parse('no')).toBe(null)
      expect(parseAsBoolean.parse('1')).toBe(null)
      expect(parseAsBoolean.parse('0')).toBe(null)
      expect(parseAsBoolean.parse('')).toBe(null)
    })

    it('returns null for null input', () => {
      expect(parseAsBoolean.parse(null)).toBe(null)
    })

    it('serializes booleans as strings', () => {
      expect(parseAsBoolean.serialize(true)).toBe('true')
      expect(parseAsBoolean.serialize(false)).toBe('false')
    })

    it('returns null for null serialization', () => {
      expect(parseAsBoolean.serialize(null)).toBe(null)
    })

    it('supports withDefault', () => {
      const parser = parseAsBoolean.withDefault(false)
      expect(parser.default).toBe(false)
      expect(parser.parse('invalid')).toBe(null)
    })
  })

  describe('parseAsStringLiteral', () => {
    it('parses valid string literals', () => {
      const parser = parseAsStringLiteral(['asc', 'desc'] as const)
      expect(parser.parse('asc')).toBe('asc')
      expect(parser.parse('desc')).toBe('desc')
    })

    it('returns null for invalid values', () => {
      const parser = parseAsStringLiteral(['asc', 'desc'] as const)
      expect(parser.parse('invalid')).toBe(null)
      expect(parser.parse('ascending')).toBe(null)
    })

    it('returns null for null input', () => {
      const parser = parseAsStringLiteral(['asc', 'desc'] as const)
      expect(parser.parse(null)).toBe(null)
    })

    it('serializes valid values', () => {
      const parser = parseAsStringLiteral(['asc', 'desc'] as const)
      expect(parser.serialize('asc')).toBe('asc')
      expect(parser.serialize('desc')).toBe('desc')
    })

    it('returns null for null serialization', () => {
      const parser = parseAsStringLiteral(['asc', 'desc'] as const)
      expect(parser.serialize(null)).toBe(null)
    })

    it('supports withDefault', () => {
      const parser = parseAsStringLiteral(['asc', 'desc'] as const).withDefault('asc')
      expect(parser.default).toBe('asc')
      expect(parser.parse('invalid')).toBe(null)
    })

    it('provides proper type inference for literals', () => {
      const parser = parseAsStringLiteral(['red', 'green', 'blue'] as const)
      const result = parser.parse('red')
      const _: 'red' | 'green' | 'blue' | null = result
      expect(_).toBe('red')
    })

    it('handles multiple values', () => {
      const parser = parseAsStringLiteral([
        'pending',
        'approved',
        'rejected'
      ] as const)
      expect(parser.parse('pending')).toBe('pending')
      expect(parser.parse('approved')).toBe('approved')
      expect(parser.parse('rejected')).toBe('rejected')
      expect(parser.parse('unknown')).toBe(null)
    })
  })

  describe('parseAsNumberLiteral', () => {
    it('parses valid number literals', () => {
      const parser = parseAsNumberLiteral([10, 20, 50] as const)
      expect(parser.parse('10')).toBe(10)
      expect(parser.parse('20')).toBe(20)
      expect(parser.parse('50')).toBe(50)
    })

    it('returns null for invalid numbers', () => {
      const parser = parseAsNumberLiteral([10, 20, 50] as const)
      expect(parser.parse('15')).toBe(null)
      expect(parser.parse('100')).toBe(null)
      expect(parser.parse('abc')).toBe(null)
    })

    it('returns null for null input', () => {
      const parser = parseAsNumberLiteral([10, 20, 50] as const)
      expect(parser.parse(null)).toBe(null)
    })

    it('serializes valid values', () => {
      const parser = parseAsNumberLiteral([10, 20, 50] as const)
      expect(parser.serialize(10)).toBe('10')
      expect(parser.serialize(20)).toBe('20')
      expect(parser.serialize(50)).toBe('50')
    })

    it('floors float values during serialization', () => {
      const parser = parseAsNumberLiteral([10, 20, 50] as const)
      expect(parser.serialize(10.7)).toBe('10')
      expect(parser.serialize(20.2)).toBe('20')
    })

    it('returns null for null serialization', () => {
      const parser = parseAsNumberLiteral([10, 20, 50] as const)
      expect(parser.serialize(null)).toBe(null)
    })

    it('supports withDefault', () => {
      const parser = parseAsNumberLiteral([10, 20, 50] as const).withDefault(20)
      expect(parser.default).toBe(20)
      expect(parser.parse('invalid')).toBe(null)
    })

    it('provides proper type inference for literals', () => {
      const parser = parseAsNumberLiteral([100, 200, 300] as const)
      const result = parser.parse('200')
      const _: 100 | 200 | 300 | null = result
      expect(_).toBe(200)
    })

    it('handles single value', () => {
      const parser = parseAsNumberLiteral([42] as const)
      expect(parser.parse('42')).toBe(42)
      expect(parser.parse('41')).toBe(null)
    })
  })

  describe('round-trip serialization', () => {
    it('string parser round-trip', () => {
      const value = 'hello world'
      const serialized = parseAsString.serialize(value)
      const parsed = parseAsString.parse(serialized)
      expect(parsed).toBe(value)
    })

    it('integer parser round-trip', () => {
      const value = 42
      const serialized = parseAsInteger.serialize(value)
      const parsed = parseAsInteger.parse(serialized)
      expect(parsed).toBe(value)
    })

    it('float parser round-trip', () => {
      const value = 3.14
      const serialized = parseAsFloat.serialize(value)
      const parsed = parseAsFloat.parse(serialized)
      expect(parsed).toBe(value)
    })

    it('boolean parser round-trip', () => {
      const trueValue = true
      const trueSerialized = parseAsBoolean.serialize(trueValue)
      const trueParsed = parseAsBoolean.parse(trueSerialized)
      expect(trueParsed).toBe(trueValue)

      const falseValue = false
      const falseSerialized = parseAsBoolean.serialize(falseValue)
      const falseParsed = parseAsBoolean.parse(falseSerialized)
      expect(falseParsed).toBe(falseValue)
    })

    it('string literal parser round-trip', () => {
      const parser = parseAsStringLiteral(['asc', 'desc'] as const)
      const value: 'asc' | 'desc' = 'asc'
      const serialized = parser.serialize(value)
      const parsed = parser.parse(serialized)
      expect(parsed).toBe(value)
    })

    it('number literal parser round-trip', () => {
      const parser = parseAsNumberLiteral([10, 20, 50] as const)
      const value: 10 | 20 | 50 = 20
      const serialized = parser.serialize(value)
      const parsed = parser.parse(serialized)
      expect(parsed).toBe(value)
    })
  })

  describe('builder pattern', () => {
    it('chains withDefault', () => {
      const parser = parseAsString.withDefault('hello')
      expect(parser.default).toBe('hello')
      expect(parser.parse(null)).toBe(null)
    })

    it('chains withOptions', () => {
      const parser = parseAsInteger.withOptions({ debounce: 100 }).withDefault(0)
      expect(parser.default).toBe(0)
      expect(parser.parse('42')).toBe(42)
    })

    it('multiple chaining', () => {
      const parser = parseAsStringLiteral(['a', 'b', 'c'] as const)
        .withDefault('a')
        .withOptions({ clearOnDefault: false })

      expect(parser.default).toBe('a')
      expect(parser.parse('b')).toBe('b')
    })
  })

  describe('parseAsStringEnum', () => {
    enum SortOrder {
      Asc = 'asc',
      Desc = 'desc'
    }

    it('parses valid enum values', () => {
      const parser = parseAsStringEnum(SortOrder)
      expect(parser.parse('asc')).toBe('asc')
      expect(parser.parse('desc')).toBe('desc')
    })

    it('returns null for invalid values', () => {
      const parser = parseAsStringEnum(SortOrder)
      expect(parser.parse('invalid')).toBeNull()
    })

    it('serializes values', () => {
      const parser = parseAsStringEnum(SortOrder)
      expect(parser.serialize('asc')).toBe('asc')
    })
  })

  describe('parseAsArrayOf', () => {
    it('parses comma-separated integers', () => {
      const parser = parseAsArrayOf(parseAsInteger)
      expect(parser.parse('1,2,3')).toEqual([1, 2, 3])
    })

    it('parses with custom separator', () => {
      const parser = parseAsArrayOf(parseAsString, '|')
      expect(parser.parse('a|b|c')).toEqual(['a', 'b', 'c'])
    })

    it('returns empty array for empty string', () => {
      const parser = parseAsArrayOf(parseAsInteger)
      expect(parser.parse('')).toEqual([])
    })

    it('returns empty array for null', () => {
      const parser = parseAsArrayOf(parseAsInteger)
      expect(parser.parse(null)).toEqual([])
    })

    it('filters out invalid items', () => {
      const parser = parseAsArrayOf(parseAsInteger)
      expect(parser.parse('1,abc,3')).toEqual([1, 3])
    })

    it('serializes back to string', () => {
      const parser = parseAsArrayOf(parseAsInteger)
      expect(parser.serialize([1, 2, 3])).toBe('1,2,3')
    })

    it('serializes with custom separator', () => {
      const parser = parseAsArrayOf(parseAsString, '|')
      expect(parser.serialize(['a', 'b', 'c'])).toBe('a|b|c')
    })

    it('returns null when serializing empty array', () => {
      const parser = parseAsArrayOf(parseAsInteger)
      expect(parser.serialize([])).toBe(null)
    })

    it('handles equality checking', () => {
      const parser = parseAsArrayOf(parseAsInteger)
      expect(parser.eq?.([1, 2], [1, 2])).toBe(true)
      expect(parser.eq?.([1, 2], [1, 3])).toBe(false)
      expect(parser.eq?.([1, 2], [1, 2, 3])).toBe(false)
    })

    it('handles equality with nulls', () => {
      const parser = parseAsArrayOf(parseAsInteger)
      expect(parser.eq?.(null, null)).toBe(true)
      expect(parser.eq?.([], null)).toBe(false)
    })

    it('round-trips correctly', () => {
      const parser = parseAsArrayOf(parseAsString)
      const original = ['a', 'b', 'c']
      const serialized = parser.serialize(original)
      const parsed = parser.parse(serialized!)
      expect(parsed).toEqual(original)
    })

    it('supports withDefault', () => {
      const parser = parseAsArrayOf(parseAsInteger).withDefault([10, 20])
      expect(parser.default).toEqual([10, 20])
      expect(parser.parse('1,2')).toEqual([1, 2])
    })

    it('trims whitespace around items', () => {
      const parser = parseAsArrayOf(parseAsString)
      expect(parser.parse('a , b , c')).toEqual(['a', 'b', 'c'])
    })
  })

  describe('parseAsNativeArrayOf', () => {
    it('parses repeated parameters into arrays', () => {
      const parser = parseAsNativeArrayOf(parseAsInteger)
      expect(parser.parse(['1', '2', '3'])).toEqual([1, 2, 3])
    })

    it('returns empty array when no values provided', () => {
      const parser = parseAsNativeArrayOf(parseAsString)
      expect(parser.parse(null)).toEqual([])
    })

    it('serializes arrays back to multiple values', () => {
      const parser = parseAsNativeArrayOf(parseAsInteger)
      expect(parser.serialize([1, 2])).toEqual(['1', '2'])
    })

    it('uses equality helper to compare arrays', () => {
      const parser = parseAsNativeArrayOf(parseAsString)
      expect(parser.eq?.(['a', 'b'], ['a', 'b'])).toBe(true)
      expect(parser.eq?.(['a'], ['b'])).toBe(false)
    })
  })

  describe('parseAsIsoDate', () => {
    it('parses valid ISO date strings', () => {
      const date = parseAsIsoDate.parse('2025-11-22')
      expect(date).toBeInstanceOf(Date)
      expect(date?.getUTCFullYear()).toBe(2025)
      expect(date?.getUTCMonth()).toBe(10) // 0-indexed
      expect(date?.getUTCDate()).toBe(22)
    })

    it('returns null for invalid date format', () => {
      expect(parseAsIsoDate.parse('11/22/2025')).toBe(null)
      expect(parseAsIsoDate.parse('2025-13-01')).toBe(null)
      expect(parseAsIsoDate.parse('2025-11')).toBe(null)
    })

    it('returns null for null input', () => {
      expect(parseAsIsoDate.parse(null)).toBe(null)
    })

    it('returns null for empty string', () => {
      expect(parseAsIsoDate.parse('')).toBe(null)
    })

    it('serializes dates correctly', () => {
      const date = new Date('2025-11-22T00:00:00Z')
      expect(parseAsIsoDate.serialize(date)).toBe('2025-11-22')
    })

    it('handles equality checking', () => {
      const date1 = new Date('2025-11-22T00:00:00Z')
      const date2 = new Date('2025-11-22T12:00:00Z')
      const date3 = new Date('2025-11-23T00:00:00Z')
      expect(parseAsIsoDate.eq?.(date1, date2)).toBe(false) // Different times
      expect(parseAsIsoDate.eq?.(date1, date3)).toBe(false)
    })

    it('round-trips correctly', () => {
      const date = new Date('2025-11-22T00:00:00Z')
      const serialized = parseAsIsoDate.serialize(date)
      const parsed = parseAsIsoDate.parse(serialized!)
      expect(parsed?.getUTCDate()).toBe(date.getUTCDate())
    })

    it('parses leap year dates', () => {
      const date = parseAsIsoDate.parse('2024-02-29')
      expect(date).toBeInstanceOf(Date)
      expect(date?.getUTCDate()).toBe(29)
    })
  })

  describe('parseAsIsoDateTime', () => {
    it('parses ISO datetime with Z timezone', () => {
      const date = parseAsIsoDateTime.parse('2025-11-22T10:30:00Z')
      expect(date).toBeInstanceOf(Date)
      expect(date?.getUTCHours()).toBe(10)
      expect(date?.getUTCMinutes()).toBe(30)
    })

    it('parses ISO datetime with timezone offset', () => {
      const date = parseAsIsoDateTime.parse('2025-11-22T10:30:00+01:00')
      expect(date).toBeInstanceOf(Date)
      expect(date).not.toBeNull()
    })

    it('parses ISO datetime with negative offset', () => {
      const date = parseAsIsoDateTime.parse('2025-11-22T10:30:00-05:00')
      expect(date).toBeInstanceOf(Date)
      expect(date).not.toBeNull()
    })

    it('returns null for invalid format', () => {
      expect(parseAsIsoDateTime.parse('2025-11-22')).toBe(null)
      expect(parseAsIsoDateTime.parse('2025-11-22T10:30:00')).toBe(null) // Missing timezone
      expect(parseAsIsoDateTime.parse('10:30:00Z')).toBe(null)
    })

    it('returns null for null input', () => {
      expect(parseAsIsoDateTime.parse(null)).toBe(null)
    })

    it('serializes to ISO string', () => {
      const date = new Date('2025-11-22T10:30:00Z')
      const serialized = parseAsIsoDateTime.serialize(date)
      expect(serialized).toContain('T')
      expect(serialized).toContain('Z')
    })

    it('round-trips correctly', () => {
      const original = '2025-11-22T10:30:00Z'
      const parsed = parseAsIsoDateTime.parse(original)
      const serialized = parseAsIsoDateTime.serialize(parsed!)
      const reParsed = parseAsIsoDateTime.parse(serialized!)
      expect(reParsed?.getTime()).toBe(parsed?.getTime())
    })
  })

  describe('parseAsJson', () => {
    it('parses valid JSON objects', () => {
      const result = parseAsJson().parse('{"name":"John","age":30}')
      expect(result).toEqual({ name: 'John', age: 30 })
    })

    it('parses JSON arrays', () => {
      const result = parseAsJson().parse('[1,2,3]')
      expect(result).toEqual([1, 2, 3])
    })

    it('parses JSON primitives', () => {
      expect(parseAsJson().parse('"hello"')).toBe('hello')
      expect(parseAsJson().parse('42')).toBe(42)
      expect(parseAsJson().parse('true')).toBe(true)
    })

    it('returns null for invalid JSON', () => {
      expect(parseAsJson().parse('{invalid}')).toBe(null)
      expect(parseAsJson().parse('{"unclosed":')).toBe(null)
    })

    it('returns null for null input', () => {
      expect(parseAsJson().parse(null)).toBe(null)
    })

    it('returns null for empty string', () => {
      expect(parseAsJson().parse('')).toBe(null)
    })

    it('serializes objects back to JSON', () => {
      const obj = { name: 'John', age: 30 }
      const serialized = parseAsJson().serialize(obj)
      expect(serialized).toContain('name')
      expect(serialized).toContain('John')
    })

    it('serializes arrays correctly', () => {
      const arr = [1, 2, 3]
      const serialized = parseAsJson().serialize(arr)
      expect(parseAsJson().parse(serialized!)).toEqual(arr)
    })

    it('returns null when serializing null', () => {
      expect(parseAsJson().serialize(null)).toBe(null)
    })

    it('round-trips complex objects', () => {
      const original = { user: { name: 'Jane', roles: ['admin', 'user'] }, active: true }
      const serialized = parseAsJson().serialize(original)
      const parsed = parseAsJson().parse(serialized!)
      expect(parsed).toEqual(original)
    })

    it('handles nested structures', () => {
      const json = '{"level1":{"level2":{"level3":"deep"}}}'
      const result = parseAsJson().parse(json)
      expect(result).toEqual({ level1: { level2: { level3: 'deep' } } })
    })

    it('supports optional schema validation', () => {
      // Mock schema object
      const mockSchema = {
        safeParse: (data: any) => ({
          success: data.name !== undefined,
          data: data
        })
      }
      const parser = parseAsJson(mockSchema)
      const validResult = parser.parse('{"name":"John"}')
      expect(validResult).toEqual({ name: 'John' })
    })
  })

  describe('parseAsHex', () => {
    it('parses hex color codes', () => {
      expect(parseAsHex.parse('ff0000')).toBe('ff0000')
      expect(parseAsHex.parse('00ff00')).toBe('00ff00')
      expect(parseAsHex.parse('0000ff')).toBe('0000ff')
    })

    it('handles uppercase hex', () => {
      expect(parseAsHex.parse('FF0000')).toBe('ff0000')
      expect(parseAsHex.parse('AbCdEf')).toBe('abcdef')
    })

    it('removes # prefix', () => {
      expect(parseAsHex.parse('#ff0000')).toBe('ff0000')
      expect(parseAsHex.parse('#FF0000')).toBe('ff0000')
    })

    it('returns null for invalid hex', () => {
      expect(parseAsHex.parse('gggggg')).toBe(null)
      expect(parseAsHex.parse('ff00')).toBe(null) // Too short
      expect(parseAsHex.parse('ff00ff00')).toBe(null) // Too long
      expect(parseAsHex.parse('red')).toBe(null)
    })

    it('returns null for null input', () => {
      expect(parseAsHex.parse(null)).toBe(null)
    })

    it('returns null for empty string', () => {
      expect(parseAsHex.parse('')).toBe(null)
    })

    it('serializes hex values', () => {
      expect(parseAsHex.serialize('ff0000')).toBe('ff0000')
      expect(parseAsHex.serialize('abcdef')).toBe('abcdef')
    })

    it('returns null when serializing null', () => {
      expect(parseAsHex.serialize(null)).toBe(null)
    })

    it('round-trips correctly', () => {
      const original = 'ff00ff'
      const serialized = parseAsHex.serialize(original)
      const parsed = parseAsHex.parse(serialized!)
      expect(parsed).toBe(original)
    })

    it('supports withDefault', () => {
      const parser = parseAsHex.withDefault('000000')
      expect(parser.default).toBe('000000')
      expect(parser.parse('ffffff')).toBe('ffffff')
    })

    it('supports color codes with #', () => {
      expect(parseAsHex.parse('#123456')).toBe('123456')
      expect(parseAsHex.parse('#ABCDEF')).toBe('abcdef')
    })
  })

  describe('advanced parsers round-trip', () => {
    it('array parser round-trip', () => {
      const parser = parseAsArrayOf(parseAsInteger)
      const original = [10, 20, 30]
      const serialized = parser.serialize(original)
      const parsed = parser.parse(serialized!)
      expect(parsed).toEqual(original)
    })

    it('date parser round-trip', () => {
      const date = new Date('2025-11-22T00:00:00Z')
      const serialized = parseAsIsoDate.serialize(date)
      const parsed = parseAsIsoDate.parse(serialized!)
      expect(parsed?.toUTCString()).toBe(date.toUTCString())
    })

    it('datetime parser round-trip', () => {
      const date = new Date('2025-11-22T10:30:00Z')
      const serialized = parseAsIsoDateTime.serialize(date)
      const parsed = parseAsIsoDateTime.parse(serialized!)
      expect(parsed?.getTime()).toBe(date.getTime())
    })

    it('json parser round-trip', () => {
      const original = { key: 'value', nested: { count: 42 } }
      const serialized = parseAsJson().serialize(original)
      const parsed = parseAsJson().parse(serialized!)
      expect(parsed).toEqual(original)
    })

    it('hex parser round-trip', () => {
      const original = 'abcdef'
      const serialized = parseAsHex.serialize(original)
      const parsed = parseAsHex.parse(serialized!)
      expect(parsed).toBe(original)
    })
  })

  describe('withDefault helper', () => {
    it('adds default values to custom parsers', () => {
      const customParser: Parser<number> = {
        parse: (value) => (value === 'one' ? 1 : null),
        serialize: (value) => (value === 1 ? 'one' : null)
      }

      const parser = withDefault(customParser, 1)
      expect(parser.default).toBe(1)
      expect(parser.parse('one')).toBe(1)
    })
  })
})
