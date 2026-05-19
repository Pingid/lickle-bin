# TODO

Open items remaining after the 0.2 hardening pass. Numbering is fresh; original review numbers in parens.

## Correctness / behaviour

1. **`tagged` uses `Object.fromEntries` for the variant index map** (was #10)
   `codec.ts:372` — `idxm` is a plain object; tag values like `__proto__`, `constructor`, `hasOwnProperty` would collide with prototype keys. Numeric string vs number distinctions also rely on JS coercion. Use a `Map`.

2. **`_lpBytes` decode returns a subarray view, `_sizedBytes` returns a slice copy** (was #9)
   `bin.ts` — inconsistent. The view path means decoded bytes alias the source buffer; mutating either mutates both. Documented in the README, but the implementations should still be aligned. Pick view-or-copy and stick with it.

3. **`varint` is 32-bit only** (was #6)
   The encoder now validates `[0, 2^32 − 1]` and the README says so, but a 64-bit variant would be useful for length fields on big payloads / IDs. Either rename (`uvarint32`?) and add a separate `uvarint64`, or extend.

## API design

4. **Two ways to express "fixed-size container"** (was #12)
   `array(item, N)` vs `list(item, { length: N })` / `bytes({ size })` / `utf8({ size })`. The mental model would simplify if there were one consistent shape. `array` only accepts `Sized` items, which is another exception.

5. **`partial` naming collides conceptually with `optional`** (was #16)
   Users may expect `partial` to make keys absent without a per-field prefix. Currently it wraps every field in `optional`. Consider `partial(struct, keys?)` for selective wrapping, and rename if the semantic is "every field optional with presence prefix."

6. **`intersect` only takes two structs** (was #17)
   Real-world struct composition often merges 3+. Either variadic (`intersect(a, b, c, …)`) or a `merge`/`extend` API.

7. **Refresh `tagged` API surface** (was #18)
   `b.tagged('type', [b.struct({ type: b.literal('text'), … }), …])` repeats the literal at every variant. An object-map form like `b.tagged({ text: b.struct({ … }) }, { tag: 'type' })` would read better; the tradeoff is dropping the "tag is a regular struct field" mental model.

8. **`decode` returns `[value, end]`; no built-in "consumed the whole buffer" assertion** (was #19)
   Consider an object return (`{ value, end }`) or a separate `decodeAll(c, buf)` that throws on trailing bytes.

9. **No variadic `write` to mirror `read(r, ...codes)`** (was #20)
   The dual would be `b.write(w, [c1, v1], [c2, v2])` or similar. Minor ergonomic gap.

10. **`reader(buf, optsOrOffset)` number shorthand is inconsistent** (was #21)
    `reader(buf, 5)` works as a shorthand for `{ offset: 5 }`, but `encodeInto` and others don't accept the same shorthand. Either prune it or apply consistently.

11. ~~**`encodeInto` lacks a clear "not enough room" guard** (was #22)~~ — done. `encodeInto` (and the new `writer(buf)` overload) now throw `RangeError('writer: out of space …')` from `grow()`. Bare scalar writes still bypass `grow` for perf, so direct overflow there surfaces as a `DataView` error; composite encoders pre-grow and get the clear message.

12. **`bind()` snapshots length and dataStart, but staleness is undocumented** (was #24)
    `lens.ts` — if the user mutates the buffer's length prefix after binding, the handle quietly returns stale results. Document explicitly, or invalidate.

13. **`BoundSet` has no `at`/`set`, but wire order is preserved** (was #25)
    Either expose indexed access (sets are insertion-ordered on the wire) or document the intentional omission.

14. **`optional` encoding overhead is 1 byte per field** (was #15, future)
    `partial(struct({ a, b, c, d, e, f, g, h }))` pays 8 prefix bytes even when everything is present. A bitmap-prefix mode for struct/partial would amortise.

15. **No "size for value V" half-codec** (was #26, future)
    `measure(codec, value)` does a full encode pass for unsized codecs. A `sizeOf` half-codec API would let composites short-circuit.

## Documentation

16. **`tagged` doc could note the 256-variant limit** (was part of #32)
    Default tag is `uint8`. Mention this; mention that `{ tag: uint16() }` lifts the cap.

## Style / elegance

17. **`bin.ts` scalar definitions are repetitive** (was #33)
    All `_uXXLe`/`_uXXBe` are structurally identical. Could be generated from a single factory. Worth benchmarking to confirm no perf regression before consolidating.

18. **`_u8c`/`_i8c` comma-operator trick is harder to read than the two-line version** (was #34)
    `r.dv.getUint8((r.pos += 1) - 1)` vs the obvious form. Measure whether the cuteness pays for itself.

19. **`optional` and `nullable` have duplicated branching logic** (was #35)
    `codec.ts` — only the predicate and missing-value differ. Factor into a shared `_presence(predicate, missingValue)` helper.

20. **`struct` and `tuple` are nearly identical** (was #36)
    Same sized/dynamic pattern, same trace dispatch, same `_grow`/`expected` shape. Extract a `_seqEncode(codecs, sizes, allSized, key)` helper.

21. **`_lpBytes` / `_lpUtf8` / `_sizedBytes` / `_sizedUtf8` could be one bytes-codec family** (was #37)
    The shapes are very close. Same goes for `list`/`set` (both `SeqShape`).

22. **`DecodeError._fmt` is a "private-by-comment" method** (was #39)
    `rw.ts` — move the formatting into the constructor and drop the method.

23. **Many `as any` casts in `codec.ts`** (was #40)
    Some are unavoidable because the runtime is more permissive than the types. Several could be tightened with generic helpers.

24. **Three names for closely related struct codec types** (was #41)
    `StructShape` / `StructCodec` / `StructSizedCodec` — could collapse via a generic `*Codec<S, Sized=false>`. Same for tuple/list/set.

25. **Lens cache invalidation is buffer-wide** (was #42)
    `lens.ts` — any sized write clears the entire per-buffer cache (now `Map<codec, Map<start, …>>`). For 1KB buffers with frequent writes, the cache constantly thrashes. An interval tree of dirtied ranges would be tighter but is probably overkill.

26. **`noop` is exported from `bin.ts`** (was #43)
    Fine, but `noop` is generic enough that it belongs in a `utils.ts`. Minor.

27. **`lens.ts` `describeCodec` only prints `${kind} codec`** (smaller observation)
    Field path would be more useful in the error message — but plumbing the path through the lens build is non-trivial.

## Packaging / housekeeping

28. **README bundle-size badge is stale after the rewrite**
    Re-publish to bundlephobia, or remove the badge.
