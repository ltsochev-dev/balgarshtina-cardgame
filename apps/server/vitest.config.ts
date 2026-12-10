import { defineProject } from 'vitest/config';

export default defineProject({
  // Resolve workspace packages to their TS sources, so tests don't need a build.
  resolve: { conditions: ['source'] },
  test: { name: 'server' },
});
