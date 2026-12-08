/**
 * Reads the stored `welcomeBack.lastSeen` value. The app writes it
 * JSON-quoted like every local pref (`"2026-12-01"`), but QA tooling may
 * write it plain (`2026-12-01`), so both are accepted. Anything else is
 * returned as is or dropped, and `shouldShowWelcomeBack` treats it as a
 * first open.
 */
export function parseLastSeen(raw: string): string | undefined {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'string' ? value : undefined;
  } catch {
    return raw;
  }
}
