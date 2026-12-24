// The shared rules, started and ready: `import { createSession } from './core.ts'`.
import { readFileSync } from 'node:fs';
import { initCore } from '../../crates/popout-wasm/core.ts';

await initCore(readFileSync(new URL('../../crates/popout-wasm/popout.wasm', import.meta.url)));

export * from '../../crates/popout-wasm/core.ts';
