1. The README is significantly out of sync with the code — this is the biggest publish-blocker

Right now README.md documents an API that no longer exists. A new user copy-pasting examples will hit ~every snippet failing.

- Scalar names: README uses b.uint32, b.int8, b.float32, b.bigUint64, etc.; code exports u32, i8, f32, u64, i64. Every code block needs rewriting.
- b.bytes() is gone (README:54-56). The replacement is b.typed(Uint8Array) + b.framed(...). That migration isn't described anywhere.
- b.tagged('type', […]) is gone (README:84). It's been folded into b.union('type', […]). The whole "Tagged unions" section is wrong.
- b.imap is gone (README:119-128) — and so is the imap strips composite shape metadata paragraph that follows; there is no transformation primitive at all now.
- b.json<T>() is gone (README:125).
- b.encodeInto(...) is gone (README:39, 209). It's collapsed into b.encode(c, v, buf, offset?). The README references it twice.
- b.union(literal, literal, ...) variadic form (README:58, 61) doesn't exist — the variadic form was replaced by keyed and tagged forms.
- Wire format table is wrong for map/set (README:239, 243). Both are now greedy (unbounded: true, decode until r.end) — no varint length prefix. The set row also still says
  "insertion order for set"; that's fine, but the length prefix claim is wrong.
- Wire format table includes tagged(t, variants) row (README:242) but the constructor is now union. Same for bytes() (rows 235-236).

This is also where the "Length-prefix overflow" example fails — it uses b.list(b.uint8(), { length: b.uint8() }).

The simplest fix is a from-scratch rewrite anchored against src/codecs/index.ts. Worth running grep -nE
"(uint|int8|int16|int32|float|bigUint|bigInt|imap|json|encodeInto|bytes\(|tagged\()" README.md as a sanity check after.

2. b.bytes() deserves a comeback (or a clear alias)

Going from b.bytes() to b.framed(b.typed(Uint8Array)) is a real DX regression for the most common case (a varint-length-prefixed byte string). The current path forces two
unrelated concepts on the user: typed-array-as-greedy + framing. A lot of consumers will reach for bytes by name first.

Two cheap options:

- Resurrect b.bytes(opts?) as a thin alias (framed(typed(Uint8Array)) by default; sized(typed(Uint8Array), N) with { size }; padded(...) with { size, pad: true }).
  Effectively a one-line factory.
- Or document the pattern very prominently in the README and add b.bytes to keywords in package.json — but the import-friction argument still applies.

I'd lean toward bringing bytes() back. It's a primitive everyone in the binary-format world expects.

3. union keyed form has a silent footgun

\_keyed (src/codecs/union.ts:71-82) picks the first key whose value is !== undefined. If the caller passes { a: 1, b: 'x' }, a silently wins. There's no validation that
exactly one key is set. The thrown error only fires when zero keys are set.

For an API that explicitly bills itself as a discriminated union, that's surprising. Either:

- Throw if more than one key is present (undefined excepted), or
- Document the "first key wins" semantics next to the codec.

4. decode ergonomics — tuple return is awkward most of the time

decode(codec, buf) → [value, end] (rw.ts:58). The common case is const [user] = b.decode(...) and the end is dropped. The end only matters for stream-like consumption,
which is rare.

Worth considering one of:

- Change decode to return just value, and add decodeFrom(c, r) (or expose r.pos after) for cursor-style use.
- Return { value, end } so consumers can pick.
- Add decodeAll(c, buf) that throws on trailing bytes (already on your TODO #8 — this is the most impactful of the three).

This is also the only place I'd reconsider the [v, n] tuple-shape pattern more broadly — read(r, c1, c2) returning a tuple is correct because it is a sequence. decode
returning a 2-tuple where the second slot is metadata is a different pattern.

5. union(...) vs union.fixed(...) — the mixing of overload + property is awkward

src/codecs/union.ts:17-43 defines union as a callable with .fixed attached at runtime. It works, but the type definition is correspondingly large and uses as any to glue
them together.

An alternative is two separate exports: union(...) and unionFixed(...). The cost is the loss of union.fixed namespacing; the gain is simpler types, no as any, and the user
discovers both via autocomplete on union and unionFixed independently.

If you want to keep the namespace pattern, consider not re-using union itself — e.g. union.dynamic + union.fixed, with union exported as a namespace.

6. The "unframed" mental model is load-bearing but under-explained

The Wire-format/Bounded/Unframed distinction is the most important thing a user needs to understand to compose correctly, and it's the least explained part of the README.
Codecs that decode "all remaining bytes" (rawUtf8, typed, set, map, cstr) must be wrapped in sized / padded / framed to be embedded in a struct/tuple/array.

The Bounded type spits out an error string at compile time, which is a nice touch — but the README never explains why a struct rejects them.

A short section near the top — "Bounded vs greedy codecs" with one example showing the failure and the framed(...) fix — would prevent a lot of confusion.

- [x] 7. intersect should be variadic (TODO #6)

Worth bumping in priority. Three-way merges are the most common case (e.g. base + audit + payload). Variadic costs nothing and the type machinery is the same fold.

- [x] 8. partial semantics name

partial(struct) wraps every field in optional, paying a 1-byte prefix per field. Two issues:

- The name suggests "make some fields optional" (TypeScript's Partial<T> precedent).
- For wire-efficiency, you nearly always want to be selective: partial(struct, ['a', 'b']).

The TODO already notes this (#5). I'd land that — partial(s, keys?) with selective wrap is much more useful, and the existing test (test/codecs.test.ts:303) wouldn't break.

9. Lens $match API is slightly off

union.$match(cb) returns { $read: (buf, base?) => void } (lens.ts:202-209, 222-234). The chained .{$read} is unusual and not really doing anything — the cb has already been
provided. Users will write L.payload.$match({ a: v => ..., b: v => ... }).$read(buf).

Cleaner: L.payload.$match(buf, { a: v => ..., b: v => ... }) (or accept a base second-arg too).

For the bound side, bound.payload.$match({ ... }) already runs the visit and returns void, which is fine.

10. BoundList/BoundSet at(i) discrepancy

Set wire-order is preserved, but BoundSet exposes no at(i) (TODO #13). Either expose it (it's just read(item, buf, offsets[i])) and document that ordering is positional, or
document the omission. Currently it's surprising.

Same file (lens.ts:472-491): the discrepancy between BoundList (has at/set) and BoundSet (no at/set, plus already no bind.set) is not flagged anywhere.

11. Lens cache invalidation thrash (TODO #25)

For write-heavy lens use, cache.get(buf)?.clear() on every sized write is harsh. A coarser-but-cheaper improvement: invalidate only the per-codec map at offsets that
contain the write position. Even tracking (start, end) per cached entry would let you skip 90% of clears.

12. lazy memoizes inner forever

lazy() (wrap.ts:186) memoizes inner on first access with no way to reset. For a long-lived process this is fine, but if you ever want to support codecs that depend on
runtime state, this becomes a footgun. Worth a docs note: "lazy is single-resolution; do not rely on fn being re-evaluated."

13. Scalar factories that return singletons — drop the ()?

Every scalar factory returns the same object (b.u8() === b.u8()). The () exists purely for generic refinement. There are a few options worth weighing:

- Keep current (b.u8()). Refinement works (b.u8<0 | 1>()), but every codec construction allocates a function call.
- Export the singleton directly (b.u8). Smaller surface, no refinement.
- Export both: const (b.u8) and factory for refinement (b.u8Of<T>() or b.refined.u8<T>()).

The current shape is fine, but the function-call indirection is slightly visible in the bench output. Worth a measurement before/after to see if it's worth keeping.

14. as any density in src/codecs/scalar.ts

Every export ends in as any. The type signatures are doing real work (refined overloads), but the implementations are 1-line passthroughs to internal scalars. The casts are
unavoidable given the current public-vs-internal type split, but a generic helper:

const refinable = <C>(c: C): MakeScalar<...> => (() => c) as any

…would pull the cast out of 12 places into 1. Same applies to \_u8c → u8 and friends.

15. Lazy<D, E> type export is duplicative with lazy.Codec

wrap.ts:183 exports a top-level Lazy type, and wrap.ts:179 exports lazy.Codec doing nearly the same. The test (types.test.ts:116) uses b.Lazy<Tree, Tree>. Pick one —
probably keep b.Lazy because self-recursive codecs need an explicit annotation and Lazy<T> reads better than lazy.Codec<...>.

16. b.codec namespace as both type and value-ish thing

types.ts:1 declares namespace codec { ... } and exports it. Consumers see b.codec.Type<T>, b.codec.Decoded<T>, etc. The namespace is purely types, but the name codec
overlaps with how the README and examples use the noun "codec" for a value. Consider renaming the namespace to Codec (TS convention for type-only namespaces) — that
visually signals "type-only" and frees codec for variable names in user code.

Counterargument: it's a breaking change to public types. If you'd rather not break, leave it but document the type-only nature in the namespace doc comment.

17. lazy.Codec's Omit<C, 'label' | 'shape'> is odd

wrap.ts:179 defines lazy.Codec<C> = Shape<C> & Omit<C, 'label' | 'shape'>. The Omit is there because Shape<C> provides its own label: 'lazy' and shape: {inner: C}.
Functionally correct, but a reader has to puzzle it out. A one-line comment explaining why would help.

18. fallback preserves shape but the README implied otherwise

Old README text about imap "strips composite shape metadata" is gone in spirit but the implementation of fallback (wrap.ts:211) actually preserves label/shape — it's
{...inner, d: newD}. So a lens can still drill through a fallback(struct(...)). Worth surfacing that in the rewritten README.

19. writer flush semantics differ silently

Three flush implementations:

- \_flushSlice (default writer()) → buf.slice(0, pos) — a copy.
- \_flushSub (writer(size) or writer(buf)) → buf.subarray(0, pos) — a view.
- \_flushOwn (internal, used by encode auto-allocation) → returns the whole buf.

The view-vs-copy difference is invisible until a user mutates the underlying buffer and sees aliasing (or, worse, no aliasing) they didn't expect. Document it. It's a
reasonable design (default writer must copy because grow may produce a too-big buffer; sized form can hand back a view), but a sentence in the writer() doc would save
people.

20. cstr is a leaf with no real "fixed slot" pairing example

cstr() is unframed (consumes to end) and strips trailing NULs. The doc on string.ts:14-15 says "pair with sized/padded for C-style fixed slots." The README doesn't show
this — and it's the only sane use of cstr. Wire docs should mention b.sized(b.cstr(), N) explicitly.

21. Several smaller things

- b.encode signature has 4 overloads (rw.ts:26-31). The into: io.Writer overload is rarely needed externally — it's mostly for internal composition. Consider hiding it or
  documenting "advanced".
- reader(buf, opts | number) accepts a number shorthand for { offset }; nothing else does (TODO #10). Prune it for consistency.
- decode(c, buf, opts | number) has the same shorthand inconsistency.
- b.writer(buf, { trust: true }) is documented; b.writer(size, { trust: true }) is not but would also make sense. Either support it or be explicit that size form is always
  strict.
- noop is exported from lib/codec.ts but isn't part of the public surface (index.ts doesn't re-export it). Either expose intentionally or hide.
- tsconfig.cjs.json / tsconfig.esm.json aren't checked here, but if they don't noEmit, the prepublishOnly is doing work.

---

Suggested prioritisation for the 0.3 publish

Must-fix before publish

- README rewrite (item 1)
- union keyed silent first-key-wins (item 3)
- BoundSet at() decision (item 10)

High-impact, low cost

- Bring b.bytes() back (item 2)
- decodeAll(c, buf) (item 4 part)
- Variadic intersect (item 7)
- Selective partial (item 8)
- Document writer-flush copy-vs-view (item 19)

Worth doing but not blockers

- Lens $match direct call (item 9)
- Reduce as any in scalars (item 14)
- Prune number-shorthand inconsistency in reader/decode (item 21)
- Codec (capitalised) namespace rename (item 16, if you're OK with one breaking-types change)

⏺ Want me to dig deeper into any of these — e.g. draft the README rewrite, prototype the bytes() resurrection, or sketch the union keyed-form validation?
