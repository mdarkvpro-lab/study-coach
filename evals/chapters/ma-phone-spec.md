# ma-phone: specification

## Purpose
`normalise(input)` turns the ways people write a Moroccan phone number into one standard form:
`+212` followed by exactly 9 digits, no spaces (E.164), e.g. `+212612345678`.

## API
```ts
normalise(input: string): Result
type Result =
  | { ok: true;  number: string; kind: "mobile" | "landline" }
  | { ok: false; error: ErrorCode }
type ErrorCode = "EMPTY" | "INVALID_CHARACTERS" | "TOO_SHORT" | "TOO_LONG"
               | "NOT_MOROCCAN" | "UNKNOWN_PREFIX"
```
It never throws for a string input. Non-string input (`null`, `undefined`, a number) returns `EMPTY`.

## Accepted ways of writing a number
1. National: `0` + 9 digits: `0612345678`
2. International with plus: `+212` + 9 digits: `+212612345678`
3. International with 00: `00212` + 9 digits: `00212612345678`
4. Country code without plus: `212` + 9 digits: `212612345678`
5. The common mistake of keeping the 0 after the country code: `+212 0612345678`, `002120612345678`
6. Separators anywhere between digits: spaces, dots, dashes, slashes, parentheses:
   `06 12 34 56 78`, `06.12.34.56.78`, `06-12-34-56-78`, `(+212) 6 12 34 56 78`
7. Leading and trailing whitespace, including non-breaking spaces and tabs
8. A label before the number is removed: `tel:`, `Tel`, `Tél`, `Téléphone`, `Phone`, `GSM`, `Mobile`,
   `Portable`, `هاتف`, `الهاتف` (any letter case, accents optional), followed by optional spaces, `:` or `.`
   Examples: `Tél : 06 12 34 56 78`, `tel:+212612345678`, `GSM. 0612345678`, `هاتف: 0612345678`.
   Letters anywhere else are an error.
9. Arabic-Indic digits `٠١٢٣٤٥٦٧٨٩` and Eastern Arabic-Indic digits `۰۱۲۳۴۵۶۷۸۹` count as digits

## Kinds (first of the 9 national digits)
| First digit | Kind | Example |
|---|---|---|
| 6, 7 | mobile | `0612345678`, `0712345678` |
| 5 | landline | `0522123456` (Casablanca) |
| 0–4, 8, 9 | rejected: `UNKNOWN_PREFIX` (8 = VoIP and free-phone numbers, not wanted on a booking form) | `0312345678`, `0801234567` |

## Errors
| Case | Error |
|---|---|
| Empty, only spaces, or not a string | `EMPTY` |
| Letters (other than a label at the start) or symbols other than the separators above and one leading `+` | `INVALID_CHARACTERS` |
| A `+` anywhere except the very start | `INVALID_CHARACTERS` |
| Fewer digits than a complete number | `TOO_SHORT` |
| More digits than a complete number | `TOO_LONG` |
| Starts with another country code (`+33…`, `0033…`, `+1…`) | `NOT_MOROCCAN` |
| 9 national digits, but the first one is not 5, 6 or 7 | `UNKNOWN_PREFIX` |

## Properties
- Normalising a normalised number returns the same number (idempotent).
- The output always matches `^\+212[5-7]\d{8}$`.

## format() — display form
```ts
format(input: string, style?: "international" | "national"): Formatted
type Formatted = { ok: true; text: string } | { ok: false; error: ErrorCode }
```
`format` normalises first, so it accepts exactly what `normalise` accepts and returns the same error otherwise.
The 9 national digits are written as the first digit, then four pairs:
- `"international"` (default): `+212 6 12 34 56 78`, landline `+212 5 22 12 34 56`
- `"national"`: `06 12 34 56 78`, landline `05 22 12 34 56`
Any other `style` (wrong case such as `"National"`, `null`, a typo) throws a `TypeError`, whatever the input; it is checked before the number. Leaving `style` out (or passing `undefined`) means `"international"`.

When `format(x).ok` is true:
- formatting the output again with the same style gives the same text: `format(format(x, s).text, s).text === format(x, s).text`;
- `normalise(format(x, s).text)` equals `normalise(x)`.

## Out of scope
- Checking that a number really exists or which operator it belongs to.
- Extensions (`poste 12`), several numbers in one string.
- Short codes (`15`, `19`, `177`).

## Decisions (reviewed 2026-11-28)
1. 08 numbers are rejected: a booking form wants a number a person answers.
2. `212612345678` (no plus, no 00) is accepted: it is how WhatsApp links write numbers.
3. Labels like `Tél :` or `tel:` at the start are stripped, not an error.
