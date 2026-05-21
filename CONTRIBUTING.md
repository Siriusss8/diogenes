# Contributing

Thanks for your interest in contributing to Diogenes!

## Getting Started

```bash
npm install
npm run dev
```

## Before Submitting a PR

1. Run the type checker: `npm run typecheck`
2. Run the tests: `npm test`
3. Make sure the build succeeds: `npm run build`

## Code Style

- TypeScript strict mode — no `any` unless absolutely necessary
- Web Components with Shadow DOM for UI
- No frameworks — vanilla TypeScript only
- Property-based tests (fast-check) for invariants, unit tests for behavior

## Reporting Issues

Open an issue with:
- What you expected to happen
- What actually happened
- Browser and version
- Steps to reproduce
