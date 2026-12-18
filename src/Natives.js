const fs = require('fs');
const Callable = require('./Callable');

/**
 * Thrown by native functions to signal a user-facing error. Natives don't
 * know which token called them, so the Interpreter catches this at the call
 * site and rethrows it as a RuntimeError pointing at the call's `)`.
 */
class NativeError extends Error {}

/**
 * A function implemented in JavaScript and exposed to Oxente code.
 */
class NativeFunction extends Callable {
  /**
   * @param {string} name
   * @param {number} arity
   * @param {function(any[], Interpreter): any} fn
   */
  constructor(name, arity, fn) {
    super();
    this.name = name;
    this._arity = arity;
    this.fn = fn;
  }

  arity() {
    return this._arity;
  }

  call(interpreter, args) {
    return this.fn(args, interpreter);
  }

  toString() {
    return "<native fn>";
  }
}

/**
 * Reads one line from stdin *synchronously*, byte by byte, straight from file
 * descriptor 0. Node's usual APIs (readline, process.stdin) are asynchronous
 * and the interpreter is a synchronous tree-walk, so we bypass the event loop.
 * Returns null at end of input.
 */
function readLineSync() {
  const byte = Buffer.alloc(1);
  const bytes = [];
  for (;;) {
    let read;
    try {
      read = fs.readSync(0, byte, 0, 1, null);
    } catch (error) {
      // A TTY may be in non-blocking mode: no data *yet* is not end of input.
      if (error.code === 'EAGAIN') continue;
      if (error.code === 'EOF') break;
      throw error;
    }
    if (read === 0) break;            // EOF
    if (byte[0] === 0x0a) {           // '\n'
      return Buffer.from(bytes).toString('utf8').replace(/\r$/, '');
    }
    bytes.push(byte[0]);
  }
  return bytes.length > 0 ? Buffer.from(bytes).toString('utf8') : null;
}

/**
 * Defines all built-in functions in the given environment.
 * @param {Environment} globals
 * @param {Interpreter} interpreter Used for stringify().
 */
function defineNatives(globals, interpreter) {
  const natives = [
    new NativeFunction("clock", 0, () => Date.now() / 1000.0),

    // Converts any value to its printed form: str(12) + "!" → "12!"
    new NativeFunction("str", 1, ([value]) => interpreter.stringify(value)),

    // Parses a number; nil when the text isn't a number: num("4.5") → 4.5
    new NativeFunction("num", 1, ([value]) => {
      if (typeof value === 'number') return value;
      if (typeof value !== 'string') return null;
      const text = value.trim();
      // Same shape the scanner accepts, plus an optional leading minus.
      return /^-?\d+(\.\d+)?$/.test(text) ? parseFloat(text) : null;
    }),

    new NativeFunction("len", 1, ([value]) => {
      if (typeof value === 'string' || Array.isArray(value)) return value.length;
      throw new NativeError("len() expects a string or a list.");
    }),

    // Reads one line from stdin (without the newline), or nil at end of input.
    new NativeFunction("input", 0, () => readLineSync()),

    new NativeFunction("push", 2, ([list, value]) => {
      if (!Array.isArray(list)) throw new NativeError("push() expects a list.");
      list.push(value);
      return null;
    }),

    new NativeFunction("pop", 1, ([list]) => {
      if (!Array.isArray(list)) throw new NativeError("pop() expects a list.");
      if (list.length === 0) throw new NativeError("Can't pop from an empty list.");
      return list.pop();
    }),
  ];

  for (const native of natives) globals.define(native.name, native);
}

module.exports = { defineNatives, NativeError, NativeFunction };
