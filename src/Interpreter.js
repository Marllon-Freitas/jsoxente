const TokenType = require('./TokenType');
const RuntimeError = require('./RuntimeError');
const Stmt = require('./Stmt');
const Environment = require('./Environment');
const Callable = require('./Callable');
const Function = require('./Function');
const Return = require('./Return');
const OxenteClass = require('./Class');
const Instance = require('./Instance');

/**
 * Thrown by a `break` statement and caught by the nearest enclosing while loop.
 * The parser guarantees every `break` has such a loop in the same function.
 */
class BreakInterrupt extends Error {}

/**
 * The Interpreter walks the AST and evaluates expressions to produce a final value.
 */
class Interpreter {
  /**
   * @param {function(RuntimeError): void} runtimeErrorReporter
   */
  constructor(runtimeErrorReporter) {
    this.runtimeError = runtimeErrorReporter;
    this.globals = new Environment();
    this.environment = this.globals;
    /**
     * Resolution results: for each local Variable/Assign node, how many
     * environments up its binding lives. Keyed by the AST node object itself
     * (identity), so two `a` in different places never collide.
     * @type {Map<Expr, number>}
     */
    this.locals = new Map();

    // Define a native 'clock' function.
    this.globals.define("clock", new class extends Callable {
      arity() {
        return 0;
      }

      call(_interpreter, _args) {
        return Date.now() / 1000.0;
      }

      toString() {
        return "<native fn>";
      }
    }());
  }

  /**
   * The main entry point for interpretation. It executes a list of statements.
   * @param {Stmt[]} statements The list of statements to execute.
   */
  interpret(statements) {
    try {
      for (const statement of statements) {
        this.execute(statement);
      }
    } catch (error) {
      if (error instanceof RuntimeError) {
        this.runtimeError(error);
      } else {
        throw error;
      }
    }
  }

  // Statement execution methods:
  /**
   * Handles a function declaration statement.
   * @param {Stmt.Function} stmt The function statement node.
   */
  visitFunctionStmt(stmt) {
    const func = new Function(stmt, this.environment);
    this.environment.define(stmt.name.lexeme, func);
    
    return null;
  }

  visitClassStmt(stmt) {
    let superclass = null;
    if (stmt.superclass !== null) {
      superclass = this.evaluate(stmt.superclass);
      if (!(superclass instanceof OxenteClass)) {
        throw new RuntimeError(stmt.superclass.name, "Superclass must be a class.");
      }
    }

    // Two-step define/assign lets methods refer to the class by name.
    this.environment.define(stmt.name.lexeme, null);

    // With a superclass, wrap the methods' closure in an extra environment
    // holding `super`. It's bound once per class (not per instance), because
    // `super` depends on where the method is *written*, not on the object.
    if (superclass !== null) {
      this.environment = new Environment(this.environment);
      this.environment.define("super", superclass);
    }

    const methods = new Map();
    for (const method of stmt.methods) {
      const func = new Function(method, this.environment, method.name.lexeme === "init");
      methods.set(method.name.lexeme, func);
    }

    const klass = new OxenteClass(stmt.name.lexeme, superclass, methods);

    if (superclass !== null) {
      this.environment = this.environment.enclosing;
    }

    this.environment.assign(stmt.name, klass);
    return null;
  }

  visitVariableStmt(stmt) {
    let value = null;
    if (stmt.initializer !== null) {
      value = this.evaluate(stmt.initializer);
    }

    this.environment.define(stmt.name.lexeme, value);
    return null;
  }

  visitReturnStmt(stmt) {
    let value = null;
    if (stmt.value !== null) {
      value = this.evaluate(stmt.value);
    }
    throw new Return(value);
  }

  visitWhileStmt(stmt) {
    try {
      while (this.isTruthy(this.evaluate(stmt.condition))) {
        this.execute(stmt.body);
      }
    } catch (error) {
      if (!(error instanceof BreakInterrupt)) {
        throw error;
      }
    }
    return null;
  }

  visitBreakStmt() {
    throw new BreakInterrupt();
  }

  visitIfStmt(stmt) {
    if (this.isTruthy(this.evaluate(stmt.condition))) {
      this.execute(stmt.thenBranch);
    } else if (stmt.elseBranch !== null) {
      this.execute(stmt.elseBranch);
    }
    return null;
  }

  visitBlockStmt(stmt) {
    this.executeBlock(stmt.statements, new Environment(this.environment));
    return null;
  }
  
  visitExpressionStmt(stmt) {
    this.evaluate(stmt.expression);
    return null;
  }
  
  visitPrintStmt(stmt) {
    const value = this.evaluate(stmt.expression);
    console.log(this.stringify(value));
    return null;
  }

  visitCallExpr(expr) {
    const callee = this.evaluate(expr.callee);
    const args = [];
    for (const argument of expr.arguments) {
      args.push(this.evaluate(argument));
    }

    if (!(callee instanceof Callable)) {
      throw new RuntimeError(expr.paren, "Can only call functions and classes.");
    }

    if (args.length !== callee.arity()) {
      throw new RuntimeError(expr.paren, `Expected ${callee.arity()} arguments but got ${args.length}.`);
    }

    // Oxente calls are JS calls (tree-walking), so deep Oxente recursion
    // exhausts V8's native stack and throws a RangeError. We translate it
    // into a normal Oxente runtime error pointing at the call site.
    try {
      return callee.call(this, args);
    } catch (error) {
      if (error instanceof RangeError) {
        throw new RuntimeError(expr.paren, "Stack overflow.");
      }
      throw error;
    }
  }
  
  // Expression evaluation methods:
  visitAssignExpr(expr) {
    const value = this.evaluate(expr.value);
    const distance = this.locals.get(expr);
    if (distance !== undefined) {
      this.environment.assignAt(distance, expr.name, value);
    } else {
      this.globals.assign(expr.name, value);
    }
    return value;
  }

  visitVariableExpr(expr) {
    return this.lookUpVariable(expr.name, expr);
  }

  /**
   * Called by the Resolver for every local variable reference.
   * @param {Expr} expr
   * @param {number} depth
   */
  resolve(expr, depth) {
    this.locals.set(expr, depth);
  }

  lookUpVariable(name, expr) {
    const distance = this.locals.get(expr);
    if (distance !== undefined) {
      return this.environment.getAt(distance, name.lexeme);
    }
    return this.globals.get(name);
  }

  visitLiteralExpr(expr) {
    return expr.value;
  }

  visitGroupingExpr(expr) {
    return this.evaluate(expr.expression);
  }

  visitUnaryExpr(expr) {
    const right = this.evaluate(expr.right);

    switch (expr.operator.type) {
      case TokenType.MINUS:
        this.checkNumberOperand(expr.operator, right);
        return -Number(right);
      case TokenType.BANG:
        return !this.isTruthy(right);
    }
    return null;
  }

  visitBinaryExpr(expr) {
    const left = this.evaluate(expr.left);
    const right = this.evaluate(expr.right);

    switch (expr.operator.type) {
      case TokenType.MINUS:
        this.checkNumberOperands(expr.operator, left, right);
        return Number(left) - Number(right);
      case TokenType.SLASH:
        this.checkNumberOperands(expr.operator, left, right);
        if (Number(right) === 0) {
          throw new RuntimeError(expr.operator, "Division by zero.");
        }
        return Number(left) / Number(right);
      case TokenType.STAR:
        this.checkNumberOperands(expr.operator, left, right);
        return Number(left) * Number(right);
      case TokenType.PLUS:
        if (typeof left === 'number' && typeof right === 'number') {
          return left + right;
        }
        if (typeof left === 'string' || typeof right === 'string') {
          return this.stringify(left) + this.stringify(right);
        }
        throw new RuntimeError(expr.operator, "Operands must be two numbers or two strings.");
      
      case TokenType.GREATER:
        this.checkNumberOperands(expr.operator, left, right);
        return Number(left) > Number(right);
      case TokenType.GREATER_EQUAL:
        this.checkNumberOperands(expr.operator, left, right);
        return Number(left) >= Number(right);
      case TokenType.LESS:
        this.checkNumberOperands(expr.operator, left, right);
        return Number(left) < Number(right);
      case TokenType.LESS_EQUAL:
        this.checkNumberOperands(expr.operator, left, right);
        return Number(left) <= Number(right);

      case TokenType.BANG_EQUAL: return !this.isEqual(left, right);
      case TokenType.EQUAL_EQUAL: return this.isEqual(left, right);
    }
    return null;
  }

  visitGetExpr(expr) {
    const object = this.evaluate(expr.object);
    if (object instanceof Instance) {
      return object.get(expr.name);
    }
    throw new RuntimeError(expr.name, "Only instances have properties.");
  }

  visitSetExpr(expr) {
    // Order matters and is observable: object first, then value.
    const object = this.evaluate(expr.object);
    if (!(object instanceof Instance)) {
      throw new RuntimeError(expr.name, "Only instances have fields.");
    }
    const value = this.evaluate(expr.value);
    object.set(expr.name, value);
    return value;
  }

  visitThisExpr(expr) {
    // `this` is resolved exactly like a variable named "this".
    return this.lookUpVariable(expr.keyword, expr);
  }

  visitSuperExpr(expr) {
    // Environments around a method body of a subclass, inside out:
    //   body → { this } (from bind) → { super } (from visitClassStmt) → ...
    // The Resolver gave us the distance to `super`; `this` is one hop closer.
    const distance = this.locals.get(expr);
    const superclass = this.environment.getAt(distance, "super");
    const object = this.environment.getAt(distance - 1, "this");

    const method = superclass.findMethod(expr.method.lexeme);
    if (method === null) {
      throw new RuntimeError(expr.method, `Undefined property '${expr.method.lexeme}'.`);
    }
    // Start the lookup at the superclass, but keep `this` as the real object.
    return method.bind(object);
  }

  visitLogicalExpr(expr) {
    const left = this.evaluate(expr.left);

    // Short-circuit: return the left operand itself (not a boolean) when it
    // already decides the result, and never evaluate the right side.
    if (expr.operator.type === TokenType.OR) {
      if (this.isTruthy(left)) return left;
    } else {
      if (!this.isTruthy(left)) return left;
    }

    return this.evaluate(expr.right);
  }

  visitTernaryExpr(expr) {
    const condition = this.evaluate(expr.condition);
    if (this.isTruthy(condition)) {
      return this.evaluate(expr.thenBranch);
    } else {
      return this.evaluate(expr.elseBranch);
    }
  }

  execute(stmt) {
    stmt.accept(this);
  }

  evaluate(expr) {
    return expr.accept(this);
  }

  executeBlock(statements, environment) {
    const previous = this.environment;
    try {
      this.environment = environment;
      for (const statement of statements) {
        this.execute(statement);
      }
    } finally {
      this.environment = previous;
    }
  }

  checkNumberOperand(operator, operand) {
    if (typeof operand === 'number') return;
    throw new RuntimeError(operator, "Operand must be a number.");
  }

  checkNumberOperands(operator, left, right) {
    if (typeof left === 'number' && typeof right === 'number') return;
    throw new RuntimeError(operator, "Operands must be numbers.");
  }

  isTruthy(object) {
    if (object === null) return false;
    if (typeof object === 'boolean') return object;
    return true;
  }

  isEqual(a, b) {
    if (a === null && b === null) return true;
    if (a === null) return false;
    return a === b;
  }
  
  stringify(object) {
    if (object === null) return "nil";
    if (typeof object === 'number') {
      // String(2.0) is already "2" in JS (unlike Java's Double), but
      // String(-0) is "0", so -0 needs special handling to match jlox.
      if (Object.is(object, -0)) return "-0";
      return String(object);
    }
    return String(object);
  }
}

module.exports = Interpreter;