import { dirname, resolve } from 'node:path';

describe('CA-16 — exclusão de worktrees no preset Jest', () => {
  const presetPath = resolve(__dirname, '../../../jest.preset.js');
  const workspace = dirname(presetPath).replace(/\\/g, '/');
  const preset = require(presetPath);

  for (const key of ['testPathIgnorePatterns', 'modulePathIgnorePatterns'] as const) {
    it(`ancora ${key} no checkout que fornece o preset`, () => {
      const patterns: string[] = preset[key];
      const pattern = new RegExp(patterns[patterns.length - 1]);
      const nested = `${workspace}/.claude/worktrees/other/apps/web/src/example.spec.ts`;

      expect(pattern.test(nested)).toBe(true);
      expect(pattern.test(nested.replace(/\//g, '\\'))).toBe(true);
      expect(pattern.test(`${workspace}/apps/web/src/example.spec.ts`)).toBe(false);
      expect(pattern.test(`${workspace}/apps/web/.claude/worktrees/other/example.spec.ts`)).toBe(false);
      expect(pattern.test(`${workspace}-other/.claude/worktrees/other/example.spec.ts`)).toBe(false);
      expect(pattern.test(nested.replace(/^([a-z]):/i, (_, drive: string) =>
        `${drive === drive.toUpperCase() ? drive.toLowerCase() : drive.toUpperCase()}:`,
      ))).toBe(true);
    });
  }
});
