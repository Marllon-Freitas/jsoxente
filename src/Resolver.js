/**
 * The Resolver is a static pass that runs after parsing and before
 * interpreting. It walks the whole AST once (both branches of every `if`,
 * every loop body exactly once, every function body even if never called)
 * and, for each use of a local variable, records how many scopes away its
 * declaration is. The Interpreter then jumps straight to that environment
 * instead of searching the chain at runtime.
 *
 * Why it matters: without it, a closure looks names up *dynamically*, so a
 * later declaration in the same block can change what an earlier closure
 * sees. Resolving once, by the source structure, makes binding truly lexical.
 *
 * It also reports errors that only need the source text:
 *  - reading a local variable inside its own initializer (`var a = a;`)
 *  - declaring the same name twice in one local scope
 *  - `return` outside of a function
 *
 * Global variables are not tracked: anything not found in a local scope is
 * assumed global and left for the Interpreter to look up dynamically.
 */

const FunctionType = Object.freeze({
  NONE: 'NONE',
  FUNCTION: 'FUNCTION',
  METHOD: 'METHOD',
  INITIALIZER: 'INITIALIZER',
});

const ClassType = Object.freeze({
  NONE: 'NONE',
  CLASS: 'CLASS',
  SUBCLASS: 'SUBCLASS',
});

class Resolver {
  /**
   * @param {Interpreter} interpreter Receives the resolution results.
   * @param {function(Token, string): void} errorReporter
   */
  constructor(interpreter, errorReporter) {
    this.interpreter = interpreter;
    this.errorReporter = errorReporter;
    /**
     * Stack of local scopes, innermost last. Each maps a name to whether its
     * initializer has finished resolving: false = declared, true = defined.
     * @type {Map<string, boolean>[]}
     */
    this.scopes = [];
    this.currentFunction = FunctionType.NONE;
    this.currentClass = ClassType.NONE;
  }

  /** @param {Stmt[] | Stmt | Expr} target */
  resolve(target) {
    if (Array.isArray(target)) {
      for (const stmt of target) this.resolve(stmt);
    } else if (target !== null) {
      target.accept(this);
    }
  }

  // Statements

  visitBlockStmt(stmt) {
    this.beginScope();
    this.resolve(stmt.statements);
    this.endScope();
  }

  visitVariableStmt(stmt) {
    // Split into declare/define so the initializer sees the name as
    // "declared but not ready": that's how `var a = a;` gets caught.
    this.declare(stmt.name);
    if (stmt.initializer !== null) this.resolve(stmt.initializer);
    this.define(stmt.name);
  }

  visitFunctionStmt(stmt) {
    // Define the name before resolving the body so the function can
    // refer to itself recursively.
    this.declare(stmt.name);
    this.define(stmt.name);
    this.resolveFunction(stmt, FunctionType.FUNCTION);
  }

  visitClassStmt(stmt) {
    const enclosingClass = this.currentClass;
    this.currentClass = ClassType.CLASS;

    this.declare(stmt.name);
    this.define(stmt.name);

    if (stmt.superclass !== null) {
      if (stmt.name.lexeme === stmt.superclass.name.lexeme) {
        this.errorReporter(stmt.superclass.name, "A class can't inherit from itself.");
      }
      this.currentClass = ClassType.SUBCLASS;
      // The superclass name is an ordinary variable reference.
      this.resolve(stmt.superclass);

      // Mirrors the `super` Environment the Interpreter creates.
      this.beginScope();
      this.scopes[this.scopes.length - 1].set("super", true);
    }

    // An implicit scope holding `this`, wrapping every method. At runtime
    // Function.bind creates the matching Environment.
    this.beginScope();
    this.scopes[this.scopes.length - 1].set("this", true);

    for (const method of stmt.methods) {
      const type = method.name.lexeme === "init"
        ? FunctionType.INITIALIZER
        : FunctionType.METHOD;
      this.resolveFunction(method, type);
    }

    this.endScope();
    if (stmt.superclass !== null) this.endScope();
    this.currentClass = enclosingClass;
  }

  visitExpressionStmt(stmt) {
    this.resolve(stmt.expression);
  }

  visitIfStmt(stmt) {
    this.resolve(stmt.condition);
    this.resolve(stmt.thenBranch);
    this.resolve(stmt.elseBranch);
  }

  visitPrintStmt(stmt) {
    this.resolve(stmt.expression);
  }

  visitReturnStmt(stmt) {
    if (this.currentFunction === FunctionType.NONE) {
      this.errorReporter(stmt.keyword, "Can't return from top-level code.");
    }
    if (stmt.value !== null) {
      // A bare `return;` is fine in init (it returns `this`); a value is not.
      if (this.currentFunction === FunctionType.INITIALIZER) {
        this.errorReporter(stmt.keyword, "Can't return a value from an initializer.");
      }
      this.resolve(stmt.value);
    }
  }

  visitWhileStmt(stmt) {
    this.resolve(stmt.condition);
    this.resolve(stmt.body);
  }

  visitBreakStmt(_stmt) {}

  // Expressions

  visitVariableExpr(expr) {
    const scope = this.scopes[this.scopes.length - 1];
    if (scope !== undefined && scope.get(expr.name.lexeme) === false) {
      this.errorReporter(expr.name, "Can't read local variable in its own initializer.");
    }
    this.resolveLocal(expr, expr.name);
  }

  visitAssignExpr(expr) {
    this.resolve(expr.value);
    this.resolveLocal(expr, expr.name);
  }

  visitGetExpr(expr) {
    // Property names are looked up dynamically on the object: only the
    // object expression is resolved, never the name after the dot.
    this.resolve(expr.object);
  }

  visitSetExpr(expr) {
    this.resolve(expr.value);
    this.resolve(expr.object);
  }

  visitThisExpr(expr) {
    if (this.currentClass === ClassType.NONE) {
      this.errorReporter(expr.keyword, "Can't use 'this' outside of a class.");
      return;
    }
    this.resolveLocal(expr, expr.keyword);
  }

  visitListLiteralExpr(expr) {
    for (const element of expr.elements) this.resolve(element);
  }

  visitIndexExpr(expr) {
    this.resolve(expr.object);
    this.resolve(expr.index);
  }

  visitIndexSetExpr(expr) {
    this.resolve(expr.object);
    this.resolve(expr.index);
    this.resolve(expr.value);
  }

  visitSuperExpr(expr) {
    if (this.currentClass === ClassType.NONE) {
      this.errorReporter(expr.keyword, "Can't use 'super' outside of a class.");
      return;
    } else if (this.currentClass !== ClassType.SUBCLASS) {
      this.errorReporter(expr.keyword, "Can't use 'super' in a class with no superclass.");
      return;
    }
    this.resolveLocal(expr, expr.keyword);
  }

  visitBinaryExpr(expr) {
    this.resolve(expr.left);
    this.resolve(expr.right);
  }

  visitLogicalExpr(expr) {
    // No short-circuit here: a static pass must look at both sides.
    this.resolve(expr.left);
    this.resolve(expr.right);
  }

  visitCallExpr(expr) {
    this.resolve(expr.callee);
    for (const argument of expr.arguments) this.resolve(argument);
  }

  visitGroupingExpr(expr) {
    this.resolve(expr.expression);
  }

  visitLiteralExpr(_expr) {}

  visitUnaryExpr(expr) {
    this.resolve(expr.right);
  }

  visitTernaryExpr(expr) {
    this.resolve(expr.condition);
    this.resolve(expr.thenBranch);
    this.resolve(expr.elseBranch);
  }

  // Helpers

  resolveFunction(func, type) {
    const enclosingFunction = this.currentFunction;
    this.currentFunction = type;

    // Parameters and body share one scope, mirroring Function.call, which
    // binds the params in the same Environment the body runs in.
    this.beginScope();
    for (const param of func.params) {
      this.declare(param);
      this.define(param);
    }
    this.resolve(func.body);
    this.endScope();

    this.currentFunction = enclosingFunction;
  }

  /**
   * Walks scopes from innermost outwards; the number of hops is exactly the
   * number of `enclosing` links the Interpreter will follow at runtime.
   */
  resolveLocal(expr, name) {
    for (let i = this.scopes.length - 1; i >= 0; i--) {
      if (this.scopes[i].has(name.lexeme)) {
        this.interpreter.resolve(expr, this.scopes.length - 1 - i);
        return;
      }
    }
    // Not found: global.
  }

  beginScope() {
    this.scopes.push(new Map());
  }

  endScope() {
    this.scopes.pop();
  }

  declare(name) {
    if (this.scopes.length === 0) return;
    const scope = this.scopes[this.scopes.length - 1];
    if (scope.has(name.lexeme)) {
      this.errorReporter(name, "Already a variable with this name in this scope.");
    }
    scope.set(name.lexeme, false);
  }

  define(name) {
    if (this.scopes.length === 0) return;
    this.scopes[this.scopes.length - 1].set(name.lexeme, true);
  }
}

module.exports = Resolver;
