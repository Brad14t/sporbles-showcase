// Showcase only: the private design export (docs/design: HTML/PNG frames, tokens, icons) is not published here.
// Tests that compare the code with those frames run only where the export exists; everywhere else they are skipped.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'vitest';

export const HAS_DESIGN = existsSync(join(__dirname, '..', '..', 'docs', 'design'));
export const itDesign = it.skipIf(!HAS_DESIGN);
