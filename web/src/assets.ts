/** The portable build embeds these images. Normal deployments cache them independently. */
const bundled: Record<string, string> = import.meta.env.UNBUILD_IMAGES ?? {};
export function asset(path: string) {
  return bundled[path] ?? './' + path;
}
