// Vitest loads the source as text for the ADR 0022 arithmetic check.
declare module '*.ts?raw' {
  const source: string;
  export default source;
}
