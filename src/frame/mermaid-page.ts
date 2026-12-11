// The Mermaid module for a page. Pure: one function of a string, returning text.
//
// The library's checked Mermaid build (assets/mermaid/mermaid.mjs) leaves ELK out and has its `startOnLoad` switched
// off, so it is import-inert. Mermaid 12.1.0's default configuration names `layout: 'elk'`, globally and under `state`,
// so a page written for the open web (it imports Mermaid, names no layout, relies on drawing on load) draws nothing
// with that file alone. A host that serves pages cures this with a small ES module placed in front of the build; the
// library owns that module's text, and the host names the build's specifier.
//
// Why the module is shaped as it is. Every `initialize` resets Mermaid's site configuration to its defaults plus the
// options given, so the layout default must be re-applied on every call that sets configuration. `mermaidAPI` is a
// frozen object, so a Proxy cannot answer for its properties; the module replaces it with a fresh frozen copy. `init`
// calls the internal initialize only when it is given a config.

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
 * with Mermaid. And layout `dagre`, globally and for state diagrams, wherever the page named none: the default holds
 * on every door that sets configuration, `initialize`, the deprecated `init` (when given a config) and
 * `mermaidAPI.initialize`. A layout the page names globally reaches state diagrams too, as in Mermaid (a state
 * layout of its own wins over it), so naming `elk` gets the build's error for a state diagram as for a flowchart. A
 * `state` the page gives that is not an object is kept as given.
 *
 * The page always wins. A layout it names is kept (naming `elk` gets the build's own error, word for word);
 * `startOnLoad: false` draws nothing until the page calls `run`; every key the page passes is kept. The module adds no
 * theme and no security level, rewords no error and makes no call the page did not make, beyond the one `initialize`
 * at import that sets the two layout defaults. Every other property of the export is the build's own: reads and writes
 * go through to the build's object, so `mermaid.parseError = fn` and `mermaid.startOnLoad = false` act on the build.
 * The three the module wraps are the exception: a page that assigns `initialize`, `init` or `mermaidAPI` reads back its
 * own value and that value wins, so the page may replace them (the module's wrapper is then out of the way for that
 * name, and so is its layout default).
 *
 * Two things to know. The module sets the build object's own `startOnLoad` to true (that is how Mermaid's load
 * listener is told), so it is for a page: a page that runs the library's reader (`enhance` with `mermaid.load`) must not
 * import it alongside the same build instance. And what stays outside the defaults: `mermaidAPI.globalReset()` returns
 * the current configuration to the build's defaults (ELK) until the next initialize, and a diagram's own `%%{init}%%`
 * directive or front matter that names a layout is the page's choice and wins.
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
    "const fill = (o) => { const c = o ?? {}; const s = c.state; return { ...c, layout: c.layout ?? 'dagre', state: s === undefined || s === null || typeof s === 'object' ? { ...s, layout: s?.layout ?? c.layout ?? 'dagre' } : s }; };",
    'm.initialize(fill({}));',
    'm.startOnLoad = true;',
    'const api = Object.freeze({ ...m.mermaidAPI, initialize: (o) => m.mermaidAPI.initialize(fill(o)) });',
    'const own = { initialize: (o) => m.initialize(fill(o)), init: (o, ...r) => m.init(o ? fill(o) : o, ...r), mermaidAPI: api };',
    'export default new Proxy(m, { get: (t, k) => (Object.hasOwn(own, k) ? own[k] : Reflect.get(t, k)), set: (t, k, v) => (Object.hasOwn(own, k) ? ((own[k] = v), true) : Reflect.set(t, k, v)) });',
    '',
  ].join('\n');
}
