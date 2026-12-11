// The Mermaid module for a page. Pure: one function of a string, returning text.
//
// The library's checked Mermaid build (assets/mermaid/mermaid.mjs) leaves ELK out and has its `startOnLoad` switched
// off, so it is import-inert. Mermaid 12.1.0's default configuration names `layout: 'elk'`, globally and under `state`,
// so a page written for the open web (it imports Mermaid, names no layout, relies on drawing on load) draws nothing
// with that file alone. A host that serves pages cures this with a small ES module placed in front of the build; the
// library owns that module's text, and the host names the build's specifier.
//
// Why the module is shaped as it is. Mermaid keeps two things apart: the options a page passes to `initialize` (the
// "user-defined" configuration, which a diagram type reads to learn whether the page named a layout) and the site
// configuration (`mermaidAPI.updateSiteConfig`, which sits under it). A mindmap uses its own cose-bilkent layout, and a
// swimlane-beta its own swimlane layout, unless the page named a layout, so the module must not put a layout into the
// page's options: it hands them to the build exactly as passed, and puts the default into the site configuration
// instead. `initialize` resets the site configuration to Mermaid's defaults, so the default is added again after every
// call that sets configuration. `mermaidAPI` is a frozen object, so a Proxy cannot answer for its properties; the
// module replaces it with a fresh frozen copy. `init` calls the build's `initialize` only when it is given a config,
// and the module then hands the build's `init` no config, so the configuration is set once. The build's `init` is
// async: a config its `initialize` refuses becomes a rejected promise, never a throw. So when the build's `initialize`
// throws, the module hands the page's arguments to the build's `init` unchanged, which logs its deprecation warning,
// meets the config again and rejects with its own error.

/** The longest specifier accepted, in characters. */
const MAX_SPECIFIER_LENGTH = 2048;

/** URL characters, minus the quote: letters, digits and `- . _ ~ : / ? # [ ] @ ! $ & ( ) * + , ; = %`. */
const ALLOWED = /^[A-Za-z0-9\-._~:/?#[\]@!$&()*+,;=%]*$/;

/**
 * The text of an ES module that puts a page written for the open web in front of the library's checked Mermaid build.
 * `specifier` is the module specifier the host names for that build: a URL path, a relative path, or an import map name
 * such as `#lib/mermaid-build` (a host whose import map has opaque addresses cannot use a relative import, which is why
 * the host names it). The host serves the returned text at a path or import map name of its own, and the page imports
 * Mermaid from that. The package does not ship the text as a file, because a file could not carry the host's specifier.
 *
 * What a page gets: the module's default export is Mermaid's API with two defaults restored. Drawing on load, as
 * Mermaid documents it: the window's load event draws every `.mermaid` element while the configuration's
 * `startOnLoad` is true, its default; a module imported after the load event has fired draws nothing by itself, as
 * with Mermaid. And layout `dagre` in the site configuration, wherever the page named no global layout, for every
 * diagram type that takes the global layout (flowcharts, state diagrams and the others whose own default is the
 * left-out `elk`). A mindmap keeps its own cose-bilkent layout and a swimlane-beta its own swimlane layout, as on the
 * open web: the module puts no layout into the page's options, and adds `swimlane: { layout: 'swimlane' }` to the site
 * configuration so that its global dagre does not take the swimlane's own away. The defaults are added on every door
 * that sets configuration: `initialize`, the deprecated `init` (when given a config) and `mermaidAPI.initialize`, and
 * once at import.
 *
 * The page always wins. Its options reach the build exactly as passed, the same object (an array or a string
 * too), so every key it passes is kept. A global layout it names is kept, and nothing is added: naming `elk` gets the
 * build's own error, word for word, for a flowchart as for a state diagram. Any value counts as a name but `undefined`
 * and `null`, because Mermaid's configuration merge drops a `null` and keeps the empty string: `layout: null` names
 * nothing, and gets the defaults, while `layout: ''` is kept. A `swimlane.layout` it names (any value but `undefined`
 * and `null`) is kept, and the swimlane default is not added. A `swimlane` that is `null`, an array, an object with no
 * layout or with `layout: null` gets the swimlane default. `startOnLoad: false` draws nothing until the page calls
 * `run`. The module adds no theme and no security level and rewords no error. Beyond the page's own call it makes one:
 * `mermaidAPI.updateSiteConfig` with the defaults, after each configuring call that names no global layout, and once
 * at import (no `initialize` at import). `init()` without a config initialises nothing, and the build's `init`
 * receives the falsy value as passed. A config the build's `initialize` refuses (it throws) makes `init` return the
 * build's own `init` of the page's arguments: the build logs its deprecation warning and rejects with its own error,
 * word for word, and nothing is thrown synchronously, as without the module. Every other property of the export is
 * the build's own: reads and writes go through to the build's object, so `mermaid.parseError = fn` and
 * `mermaid.startOnLoad = false` act on the build. The three the module wraps are the exception: a page that assigns
 * `initialize`, `init` or `mermaidAPI` reads back its own value and that value wins (the module's wrapper is then out
 * of the way for that name, and so is its default).
 *
 * Two exceptions to "the page's layout is kept", both because of how Mermaid merges configuration. A configuration
 * that is an array reaches the build as passed, but the module reads no layout from an array's elements, so a layout
 * named inside an array config is overridden by the dagre default (a string or any other non-object is likewise read
 * as naming nothing). And a page that gives `swimlane` as a string gets dagre for a swimlane-beta: the module sends the
 * swimlane default, but Mermaid's merge skips an object laid onto a string, so it cannot be cured from outside.
 *
 * What stays outside the defaults. A page's own `mermaidAPI.updateSiteConfig` call is the page's, with one exception
 * the module causes: after a page's own `mermaidAPI.updateSiteConfig({ layout: X })` a swimlane-beta keeps the
 * module's swimlane default (its own `swimlane` layout), not X, unless the page also names `swimlane.layout`, because
 * Mermaid reads a diagram's own section before the global layout. A layout named through `initialize`, `init` (given a
 * config) or `mermaidAPI.initialize` behaves as the build's. A diagram's own `%%{init}%%` directive or front matter
 * that names a layout is the page's choice and wins.
 * `mermaidAPI.globalReset()` changes what `getConfig()` reads back (the build's own `elk`) until the next drawing,
 * which reads the site configuration again and is still laid out with `dagre`.
 *
 * Two things to know. The module sets the build object's own `startOnLoad` to true (that is how Mermaid's load
 * listener is told), so it is for a page: a page that runs the library's reader (`enhance` with `mermaid.load`) must not
 * import it alongside the same build instance. And the wrapper is a Proxy that traps only `get` and `set`:
 * `Object.getOwnPropertyDescriptor(mermaid, 'initialize')` gives the build's own function, `delete mermaid.init`
 * leaves the wrapper answering, and it then throws because the build's own `init` is gone, and
 * `Object.freeze(mermaid)` makes later reads of the three wrapped names throw.
 *
 * The text is plain ASCII, holds no `<` and ends every line with `\n`. A specifier that is not a string is a
 * `TypeError`; one that is empty, over 2048 characters or holds a character outside the URL characters (the quote, the
 * backslash, the double quote, the backtick, `<`, `>`, a space, a control character, a line terminator and every
 * non-ASCII character are refused) is a `RangeError`, so it can neither end the string literal it is spliced into nor a
 * script element that holds the module.
 */
export function mermaidPageModule(specifier: string): string {
  if (typeof specifier !== 'string') throw new TypeError('mermaidPageModule: the specifier must be a string');
  if (specifier.length === 0) throw new RangeError('mermaidPageModule: the specifier must not be empty');
  if (specifier.length > MAX_SPECIFIER_LENGTH) {
    throw new RangeError(`mermaidPageModule: the specifier must be at most ${String(MAX_SPECIFIER_LENGTH)} characters`);
  }
  if (!ALLOWED.test(specifier)) {
    throw new RangeError('mermaidPageModule: the specifier holds a character outside the allowed URL characters (letters, digits and - . _ ~ : / ? # [ ] @ ! $ & ( ) * + , ; = %)');
  }
  return [
    `import m from '${specifier}';`,
    "const site = (o) => { if (o?.layout != null) return; const d = { layout: 'dagre' }; if (o?.swimlane?.layout == null) d.swimlane = { layout: 'swimlane' }; m.mermaidAPI.updateSiteConfig(d); };",
    'site();',
    'm.startOnLoad = true;',
    'const api = Object.freeze({ ...m.mermaidAPI, initialize: (o) => { m.mermaidAPI.initialize(o); site(o); } });',
    'const own = { initialize: (o) => { m.initialize(o); site(o); }, init: (o, ...r) => { if (o) { try { m.initialize(o); } catch { return m.init(o, ...r); } site(o); } return m.init(o ? undefined : o, ...r); }, mermaidAPI: api };',
    'export default new Proxy(m, { get: (t, k) => (Object.hasOwn(own, k) ? own[k] : Reflect.get(t, k)), set: (t, k, v) => (Object.hasOwn(own, k) ? ((own[k] = v), true) : Reflect.set(t, k, v)) });',
    '',
  ].join('\n');
}
