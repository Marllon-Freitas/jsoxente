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
   * @param {OxenteClass | null} superclass
   * @param {Map<string, Function>} methods
   */
  constructor(name, superclass, methods) {
    super();
    this.name = name;
    this.superclass = superclass;
    this.methods = methods;
  }

  /**
   * Looks up a method on this class, then walks up the superclass chain.
   * Subclass methods are found first, which is what makes overriding work.
   * @param {string} name
   * @returns {Function | null}
   */
  findMethod(name) {
    if (this.methods.has(name)) return this.methods.get(name);
    if (this.superclass !== null) return this.superclass.findMethod(name);
    return null;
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
