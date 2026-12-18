const Callable = require('./Callable');
const Instance = require('./Instance');

/**
 * Runtime representation of an Oxente class. A class is callable: calling it
 * creates an instance and runs `init` (if any) bound to that instance.
 * Named OxenteClass to avoid confusion with JS's own `class` keyword.
 */
class OxenteClass extends Callable {
  /**
   * @param {string} name
   * @param {Map<string, Function>} methods
   */
  constructor(name, methods) {
    super();
    this.name = name;
    this.methods = methods;
  }

  /**
   * @param {string} name
   * @returns {Function | null}
   */
  findMethod(name) {
    return this.methods.has(name) ? this.methods.get(name) : null;
  }

  arity() {
    // The class's arity is whatever its initializer takes.
    const initializer = this.findMethod("init");
    return initializer === null ? 0 : initializer.arity();
  }

  call(interpreter, args) {
    const instance = new Instance(this);
    const initializer = this.findMethod("init");
    if (initializer !== null) {
      initializer.bind(instance).call(interpreter, args);
    }
    return instance;
  }

  toString() {
    return this.name;
  }
}

module.exports = OxenteClass;
