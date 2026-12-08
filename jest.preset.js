const path = require('node:path');
const nxPreset = require('@nx/jest/preset').default;

const separatorPattern = String.raw`[\\/]`;
// Resolve from this preset so a checkout inside a worktree ignores only its own nested worktrees.
const worktreesDirectory = path.resolve(__dirname, '.claude', 'worktrees');
const worktreesPathPattern = worktreesDirectory
  .split(/[\\/]/)
  .map((segment, index) => {
    if (index === 0 && /^[a-z]:$/i.test(segment)) {
      const letter = segment[0];
      return `[${letter.toLowerCase()}${letter.toUpperCase()}]:`;
    }
    return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  })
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
