import { relative, resolve, sep } from 'node:path';
import type { Config } from 'jest';
import { getJestProjectsAsync } from '@nx/jest';

export default async (): Promise<Config> => ({
  projects: (await getJestProjectsAsync()).filter((project) => {
    const projectPath = project.replace(/^<rootDir>[\\/]/, '').replace(/[\\/]/g, sep);
    const workspacePath = relative(__dirname, resolve(__dirname, projectPath));
    return !/^\.claude[\\/]worktrees([\\/]|$)/.test(workspacePath);
  }),
});
