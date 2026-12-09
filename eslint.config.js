// ESLint flat config, `npm run lint`: every file of the app's own code — src/, the config files
// and scripts/ beside it. hub/ has its own ESLint (run by its npm test); android/, ios/, public/
// and dist/ are generated or built. Vite's react-ts template rules, plus two type-aware promise
// rules (an unhandled rejection is fatal at startup); async onClick handlers allowed
// (attributes: false).
import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { byHelperRules } from './hub/eslint.config.js'

// The network and storage only through the hub's helpers, @i360/net and @i360/storage: the lists and the
// rules are the hub config's (hub/eslint.config.js; the rule: ARCHITECTURE.md §5).
const BY_HELPER = byHelperRules({ net: 'fetchJson / fetchWithTimeout from @i360/net (timeouts, retries)', store: '@i360/storage (createStore)' })

export default tseslint.config(
  { ignores: ['dist', 'hub', 'android', 'ios', 'public', 'node_modules'] },
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: { project: './tsconfig.app.json', tsconfigRootDir: import.meta.dirname },
    },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      // The plugin's full recommended set: the two classic hooks rules plus the React Compiler's
      // rules (no state set inside effects, no components created while rendering…). We don't run
      // the compiler; the rules keep the code in the shape React recommends (ARCHITECTURE.md §5).
      ...reactHooks.configs['recommended-latest'].rules,
      // The two providers also export their hooks; fast refresh falls back to
      // a full reload for those two files only, which is acceptable.
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true, allowExportNames: ['useAppState', 'useDataCache', 'useFavourites'] }],
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: { attributes: false } }],
      // One icon file: components take icons from src/lib/icons.ts, which maps the meanings
      // decided in hub/src/icons.js.
      'no-restricted-imports': ['error', { paths: [{ name: 'lucide-react', message: 'Take icons from @/lib/icons (meanings: hub/src/icons.js).' }] }],
    },
  },
  { files: ['src/lib/icons.ts', 'src/lib/iconsLoader.ts'], rules: { 'no-restricted-imports': 'off' } },
  // The network and storage only through the hub's helpers (above). The tests stand in for them, so they may.
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/**/*.test.{ts,tsx}'],
    rules: BY_HELPER,
  },
  // The configs read by Vite and Capacitor, type-checked by tsconfig.node.json: the same promise rules.
  {
    files: ['vite.config.ts', 'capacitor.config.ts'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      globals: globals.node,
      parserOptions: { project: './tsconfig.node.json', tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
    },
  },
  // Tailwind's config: in no tsconfig, so without the type-aware rules.
  {
    files: ['tailwind.config.ts'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: { globals: globals.node },
  },
  // Plain ES modules run by Node: the other configs and scripts/.
  {
    files: ['*.js', 'scripts/**/*.js'],
    extends: [js.configs.recommended],
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: globals.node },
  },
)
