import fsd from '@feature-sliced/steiger-plugin';
import { defineConfig } from 'steiger';

export default defineConfig([
  ...fsd.configs.recommended,
  {
    // A slice used in one place is still its own concern here; the layering rules stay on.
    rules: { 'fsd/insignificant-slice': 'off' },
  },
]);
