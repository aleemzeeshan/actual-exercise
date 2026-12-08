import { describe, expect, it } from 'vitest';

import { parseLastSeen } from './parseLastSeen';

describe('parseLastSeen', () => {
  it('reads a plain YYYY-MM-DD value, as QA tooling may write it', () => {
    expect(parseLastSeen('2026-12-01')).toBe('2026-12-01');
  });

  it('reads a JSON-quoted value, as the app writes it', () => {
    expect(parseLastSeen('"2026-12-01"')).toBe('2026-12-01');
  });
});
