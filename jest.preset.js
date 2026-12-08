const path = require('node:path');
const nxPreset = require('@nx/jest/preset').default;

const separatorPattern = String.raw`[\\/]`;
const worktreesDirectory = path.join(__dirname, '.claude', 'worktrees');
const worktreesPathPattern = worktreesDirectory
  .split(/[\\/]/)
  .map((segment) => segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join(separatorPattern);
const worktreesPattern = '^' + worktreesPathPattern + separatorPattern;

module.exports = {
  ...nxPreset,
  testPathIgnorePatterns: [
    ...(nxPreset.testPathIgnorePatterns ?? []),
    worktreesPattern,
  ],
  modulePathIgnorePatterns: [
    ...(nxPreset.modulePathIgnorePatterns ?? []),
    worktreesPattern,
  ],
};
