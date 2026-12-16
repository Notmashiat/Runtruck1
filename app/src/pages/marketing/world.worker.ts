// The world's layout (miniature.ts: buildWorld), worked out on a thread of its own from the moment the page
// opens: nothing of it is the page's to wait for while the opening's logo draws itself. Sent back whole, once.
import { buildWorld } from './miniature';

const scope = self as unknown as { postMessage(m: unknown): void };
scope.postMessage(buildWorld());
