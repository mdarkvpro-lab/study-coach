# ma-phone

Turns any way people write a Moroccan phone number into `+212` and 9 digits, or a clear error.

```ts
import { normalise } from "./src/index.ts";
normalise("Tél : 06 12 34 56 78"); // { ok: true, number: "+212612345678", kind: "mobile" }
normalise("+33 6 12 34 56 78");    // { ok: false, error: "NOT_MOROCCAN" }
```

`format()` writes the same number for display, `"international"` (default) or `"national"`; it returns the error `normalise` would give, and throws a `TypeError` for any other style.

```ts
import { format } from "./src/index.ts";
format("0612345678");             // { ok: true, text: "+212 6 12 34 56 78" }
format("0522123456", "national"); // { ok: true, text: "05 22 12 34 56" }
```

- Spec: [SPEC.md](SPEC.md)
- Tests: `npm test` (Node 24+, no dependencies)
- How it was built, tests first: [NOTES.md](NOTES.md)
