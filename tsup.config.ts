import { defineConfig } from 'tsup'

export default defineConfig({
  entry: {
    index: 'src/index.ts'
  },
  format: ['esm', 'cjs'],
  dts: false,
  shims: true,
  sourcemap: true,
  clean: true,
  tsconfig: './tsconfig.json',
  external: ['vue', 'vue-router']
})
