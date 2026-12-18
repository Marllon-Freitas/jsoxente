# jsoxente

A JavaScript interpreter for the "Oxente" scripting language.

This project is a personal study of interpreter architecture. Its structure and implementation are based on the concepts presented in the first interpreter, `jlox`, from Robert Nystrom's book, "Crafting Interpreters".

## Project Status

✅ **Feature-complete with jlox** (chapters 4–13 of the book), plus a few extras from the chapter challenges: block comments, the ternary operator `?:`, `break`, string concatenation with any value, and a division-by-zero error.

The implementation includes:

* A **Scanner (Lexer)** that breaks the source code into a stream of tokens.
* A **Parser** that builds an **Abstract Syntax Tree (AST)**, correctly handling precedence and error recovery.
* An **Interpreter** that walks the AST to execute statements and evaluate expressions, managing state across nested scopes.
* **Functions** with closures, `return`, and a native `clock()`.
* **Logical operators** `and` / `or` with short-circuit evaluation.
* A **Resolver** pass (static scope resolution) that binds every local variable lexically and reports `var a = a;`, duplicate locals and top-level `return` as compile errors.
* **Classes** with fields, methods, bound `this` and `init` constructors.
* **Inheritance** (`class B < A`) with method lookup up the chain and statically bound `super.method()`.

Beyond jlox:

* **Lists**: literals `[1, "two", nil]`, indexing `list[0]` (also on strings), index assignment `list[0] = x`, bounds-checked.
* **Built-in functions**: `clock()`, `str(v)`, `num(s)`, `len(s | list)`, `input()`, `push(list, v)`, `pop(list)`.
* **REPL niceties**: the final `;` is optional and bare expressions print their value (`> 1 + 2` → `3`).

## A taste of Oxente

```
class Doughnut {
  init(flavor) { this.flavor = flavor; }
  cook() { print "Frying a " + this.flavor + " doughnut."; }
}

class Glazed < Doughnut {
  cook() {
    super.cook();
    print "Dipping it in glaze.";
  }
}

Glazed("chocolate").cook();
```

## Running

```bash
asdf install          # uses the Node version in .tool-versions
npm start             # REPL
node src/Oxente.js examples/fib_and_counter.oxe
npm test              # runs every tests/**/*.oxe
```

## Tests

Each `.oxe` file in `tests/` describes its own expected behaviour in comments:

```
print 1 + 2;   // expect: 3
print @;       // error: [line 2] Error: Unexpected character.
print -"a";    // runtime error: Operand must be a number.
```

`// expect:` lines are matched in order against stdout; `// error:` lines must appear in stderr (exit code 65); `// runtime error:` must appear in stderr with the line of the annotation (exit code 70). Run a subset with `node tests/run.js functions`.

## 📚 Primary Source

All concepts and the learning structure are based on the following work:

  * **Book:** *Crafting Interpreters*
  * **Author:** Robert Nystrom
  * **Official Website:** [craftinginterpreters.com](https://craftinginterpreters.com/)

The full text of the book is generously made available online by the author for free reading.
