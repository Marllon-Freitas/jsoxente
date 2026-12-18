const Environment = require('./Environment');
const Callable = require('./Callable');
const Return = require('./Return');
// Note: don't require('./Interpreter') here. Interpreter already requires
// this file, and the cycle would hand us a half-initialized module object.

/**
 * The runtime representation of a user-defined function.
 */
class Function extends Callable {
  /**
   * @param {Stmt.Function} declaration The syntax tree node for the function declaration.
   * @param {Environment} closure The environment where the function was declared.
   * @param {boolean} isInitializer True for a class's `init` method.
   */
  constructor(declaration, closure, isInitializer = false) {
    super();
    this.declaration = declaration;
    this.closure = closure;
    this.isInitializer = isInitializer;
  }

  /**
   * Returns a copy of this method whose closure has one extra environment
   * between it and the original closure, holding `this` = instance.
   * That is exactly where the Resolver expects `this` to be: one scope
   * outside the method body.
   * @param {Instance} instance
   * @returns {Function}
   */
  bind(instance) {
    const environment = new Environment(this.closure);
    environment.define("this", instance);
    return new Function(this.declaration, environment, this.isInitializer);
  }

  arity() {
    return this.declaration.params.length;
  }

  /**
   * Executes the function.
   * @param {Interpreter} interpreter The interpreter instance.
   * @param {any[]} args The list of evaluated argument values.
   */
  call(interpreter, args) {
    const environment = new Environment(this.closure); 
    
    for (let i = 0; i < this.declaration.params.length; i++) {
      const paramName = this.declaration.params[i].lexeme;
      const argumentValue = args[i];
      environment.define(paramName, argumentValue);
    }

    try {
      interpreter.executeBlock(this.declaration.body, environment);
    } catch (returnValue) {
      if (returnValue instanceof Return) {
        // A bare `return;` inside init still yields the instance.
        if (this.isInitializer) return this.closure.getAt(0, "this");
        return returnValue.value;
      }
      throw returnValue;
    }

    // init() always returns `this`, even when called again directly.
    if (this.isInitializer) return this.closure.getAt(0, "this");
    return null;
  }

  toString() {
    return `<fn ${this.declaration.name.lexeme}>`;
  }
}

module.exports = Function;