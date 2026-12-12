/** Resolve the standard Relate browser distribution relative to the page, including on Pages subpaths. */
export async function loadRuntime(base: string) {
  const url = new URL('relate/relate.js', base).href;
  const relate: typeof import('@relate/relate-wasm') = await import(/* @vite-ignore */ url);
  await relate.default();
  return new relate.RelateDb();
}
