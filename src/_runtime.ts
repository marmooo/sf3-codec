// Shared by encoder.ts and decoder.ts.
//
// Two other signals were tried and both turned out to be fakeable:
//
//   - `Deno.execPath` existing: dnt's built npm/Node output (shims: {
//     deno: true }) polyfills a `Deno` global via @deno/shim-deno so
//     Deno-authored code (e.g. cli.ts's Deno.readFileSync) still works
//     under Node - including a stub `Deno.execPath()`. That made plain
//     Node look like Deno.
//   - `process.versions.node` existing: real Deno also provides a
//     `process` global (for npm-compat) with `process.versions.node` set,
//     for the opposite reason - so plenty of npm packages that feature-
//     detect Node this way keep working under Deno. That made real Deno
//     look like Node.
//
// `navigator.userAgent` is reliable: Deno's docs guarantee it always
// starts with "Deno/" (https://docs.deno.com/runtime/reference/web_platform_apis/),
// and it isn't part of the `Deno` namespace @deno/shim-deno polyfills, so
// it has no reason to be faked under Node either.
type RuntimeGlobal = {
  navigator?: { userAgent?: string };
};

export function isDenoRuntime(): boolean {
  const ua = (globalThis as RuntimeGlobal).navigator?.userAgent;
  return typeof ua === "string" && ua.startsWith("Deno/");
}
