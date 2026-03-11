# CLAUDE.md

## Project Overview

- **Project name**: codegen
- **Type**: Monorepo (Turbo + Bun + TypeScript)
- **Core functionality**: Code generation project with multiple apps and packages
- **Node version**: >=18
- **Package manager**: Bun

## Commands

- `bun install` - Install dependencies
- `bun run build` - Build all packages
- `bun run dev` - Run dev servers
- `bun run lint` - Lint all packages
- `bun run format` - Format code with Prettier
- `bun run check-types` - Type check all packages

## Structure

- `apps/` - Application packages
- `packages/` - Shared packages
- `turbo.json` - Turbo configuration

## Guidelines

- Use Bun as the package manager (not npm/yarn/pnpm)
- Follow existing code style in the project
- Run type checks before committing
- Use TypeScript for all new code
- Always verify your work using your tools and mcps given to you
- Whiling testing frontend UI with Playwright: take screenshots of pages, save them to a `screenshots` folder, then delete the files after you verify your work. 
