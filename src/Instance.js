const RuntimeError = require('./RuntimeError');

/**
 * Runtime representation of an object created from an Oxente class.
 * Fields live on the instance; methods live on the class and are looked up
 * there (and bound to this instance) when a field with that name is absent.
 */
class Instance {
  /** @param {OxenteClass} klass */
  constructor(klass) {
    this.klass = klass;
    /** @type {Map<string, any>} */
    this.fields = new Map();
  }

  /** @param {Token} name */
  get(name) {
    // Fields shadow methods.
    if (this.fields.has(name.lexeme)) {
      return this.fields.get(name.lexeme);
    }

    const method = this.klass.findMethod(name.lexeme);
    // Binding creates a new function whose closure has `this` = this instance,
    // so `var m = obj.method; m();` still knows its object.
    if (method !== null) return method.bind(this);

    throw new RuntimeError(name, `Undefined property '${name.lexeme}'.`);
  }

  /**
   * Fields are created on first assignment: Oxente objects are open, like JS.
   * @param {Token} name
   * @param {any} value
   */
  set(name, value) {
    this.fields.set(name.lexeme, value);
  }

  toString() {
    return `${this.klass.name} instance`;
  }
}

module.exports = Instance;
