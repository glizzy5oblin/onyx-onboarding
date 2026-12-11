# Finding the needle: grep and regular expressions

`grep` reads text line by line and prints the lines that match a pattern. For an agent working in a codebase it hasn't memorized, grep is how it finds the 3 relevant lines among 30,000.

## The flags that matter

| Flag | Effect |
|---|---|
| `-r` | Recursive: search every file under a folder |
| `-n` | Show line numbers |
| `-i` | Ignore letter case |
| `-c` | Count matching lines instead of printing them |
| `-v` | Invert: show lines that **don't** match |
| `-l` | List only the names of files that match |
| `-w` | Whole words only (so `cat` doesn't match `concatenate`) |
| `-A 3` / `-B 3` / `-C 3` | Show 3 lines after / before / around each match |
| `-E` | Extended regular expressions (for `\|`, `+`, `?`, groups) |

Modern tooling often uses **ripgrep** (`rg`) instead: much faster, recursive by default, and it skips files ignored by `.gitignore` (like `node_modules` or `target/`). Same idea, less noise.

## Regular expressions: patterns for text shapes

A regular expression is not a search string; it describes a whole class of strings.

| Pattern | Matches |
|---|---|
| `.` | Any single character |
| `\d` / `\w` / `\s` | A digit / a word character / whitespace (in `rg` and most languages) |
| `*` / `+` / `?` | 0 or more / 1 or more / 0 or 1 of the previous thing |
| `{2,4}` | Between 2 and 4 of the previous thing |
| `[abc]` / `[^abc]` | Any of a, b, c / anything except them |
| `^` / `$` | Start / end of the line |
| `( … )` | A group |
| `a\|b` | a or b |

Examples:

- `^ERROR` — lines that **start** with ERROR.
- `^(ERROR|WARN)` — lines starting with ERROR or WARN (needs `grep -E`).
- `box_?12` — `box12` or `box_12`.
- `[0-9]{3}-[0-9]{4}` — a shape like `555-0123`.

> **Careful with secrets.** Searching is also how you find things that shouldn't be in a repository. `grep -rn "API_TOKEN" .` before pushing is a good habit.

## Practice lab

**Turn every task green to unlock the next lesson.**

{{lab:grep}}
