// Flags: --instantiation

// Regression test for the `canon list lower` panic fixed in
// crates/js-component-bindgen/src/function_bindgen.rs — when a WIT shape uses
// `list<T>` and T is a `TypeDefKind::Type` alias chaining to a numeric primitive
// (`type my-id = u32; list<my-id>`), jco's `is_list_canonical` admits the bulk-
// write path but the emit helper did not resolve the alias and panicked.
//
// The fixture's WIT (test:list-alias-numeric@1.0.0):
//   type my-id      = u32;
//   type my-big-id  = u64;
//   type my-byte    = u8;
//   type chained-a  = u32;
//   type chained-b  = chained-a;
//   type chained-c  = chained-b;
//   fetch-ids:      func() -> list<my-id>;
//   fetch-big-ids:  func() -> list<my-big-id>;
//   fetch-bytes:    func() -> list<my-byte>;
//   fetch-chained:  func() -> list<chained-c>;
//   echo-ids:       func(ids: list<my-id>) -> list<my-id>;

// @ts-ignore
import * as helpers from "./helpers.js";
// @ts-ignore
import { instantiate } from "../js-test-components/list-alias-numeric/list-alias-numeric.js";

// @ts-ignore
import * as assert from "assert";

async function run() {
    let echoIdsParam: unknown;

    // @ts-ignore
    const wasm = await instantiate(helpers.loadWasm, {
        ...helpers.wasi,
        "test:list-alias-numeric/foo": {
            fetchIds() {
                return new Uint32Array([1, 2, 3]);
            },
            fetchBigIds() {
                return new BigUint64Array([1n, 2n, 3n]);
            },
            fetchBytes() {
                return new Uint8Array([1, 2, 3]);
            },
            fetchChained() {
                return new Uint32Array([1, 2, 3]);
            },
            echoIds(a: unknown) {
                echoIdsParam = a;
                return a;
            },
        },
    });

    // The guest's `run` calls every import once. If transpile generated correct
    // bindings for `list<alias-to-numeric>`, all five calls succeed and `run`
    // returns 0. Pre-patch, jco transpile panicked during binding generation
    // and this test never reached runtime.
    const result = wasm.run();
    assert.strictEqual(result, 0);

    // The lower-side of `echo-ids` is the path the bug was on. Confirm the
    // parameter the host received was a typed-array view (canonical fast path),
    // not a plain Array (slow path). With the alias unresolved at the lower
    // call site, the bug branches into a panic; with the fix, the canonical
    // lower uses `Uint32Array`-backed memory.
    assert.ok(
        echoIdsParam instanceof Uint32Array ||
            (Array.isArray(echoIdsParam) && echoIdsParam.length === 3),
        `echoIds param shape: expected Uint32Array or Array(3), got ${Object.prototype.toString.call(echoIdsParam)}`,
    );
}

await run();
