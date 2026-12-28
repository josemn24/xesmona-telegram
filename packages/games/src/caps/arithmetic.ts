// The arithmetic rule of ADR 0022, for tests: the simulation may only use operations that every
// JavaScript engine rounds the same way. It follows the imports, so code moved out of `physics.ts`
// is still checked.
const EXACT = ['sqrt', 'abs', 'min', 'max', 'floor', 'round'];

/** Source text by path, as `./physics.ts`. */
export type Sources = Readonly<Record<string, string>>;

/** `./a/b.ts` importing `../c` gives `./c.ts`; it may be a folder's `index.ts`. */
function resolve(from: string, specifier: string, sources: Sources) {
  const parts = from.split('/').slice(0, -1);
  for (const part of specifier.split('/')) {
    if (part === '.') continue;
    if (part === '..' && parts.length > 0 && !['.', '..'].includes(parts.at(-1)!)) parts.pop();
    else if (part === '..' && parts.at(-1) === '.') parts[parts.length - 1] = '..';
    else parts.push(part);
  }
  const path = parts.join('/');
  return [`${path}.ts`, `${path}/index.ts`].find((file) => sources[file] !== undefined);
}

/** What breaks the rule in `entry` and in every file it runs, as `file: problem`. */
export function inexactArithmetic(entry: string, sources: Sources) {
  const problems: string[] = [];
  const files = [entry];
  // The list grows while it is read.
  for (const file of files) {
    const source = sources[file];
    if (source === undefined) throw new Error(`No source for ${file}`);
    const code = source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    if (code.includes('**')) problems.push(`${file}: **`);
    // `Math` on its own could hide a call: `const { sin } = Math`.
    for (const [text, method] of code.matchAll(/\bMath\b(?:\.(\w+))?/g))
      if (!method || !EXACT.includes(method)) problems.push(`${file}: ${text}`);
    // Types run nothing.
    for (const [, specifier] of code.matchAll(
      /^\s*(?:import|export)\s+(?!type\b)(?:[\w*\s{},]*?\bfrom\s*)?['"]([^'"]+)['"]/gm,
    )) {
      const next = specifier!.startsWith('.') ? resolve(file, specifier!, sources) : undefined;
      if (!next) problems.push(`${file}: imports ${specifier}`);
      else if (!files.includes(next)) files.push(next);
    }
  }
  return { files, problems };
}
