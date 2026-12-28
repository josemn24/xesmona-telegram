// Vitest gives the arithmetic check of ADR 0022 the engines' source as text.
interface ImportMeta {
  glob(
    pattern: string,
    options: { query: '?raw'; import: 'default'; eager: true },
  ): Record<string, string>;
}
