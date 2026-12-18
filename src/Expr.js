/**
 * The base class for all expression classes.
 * We don't instantiate this directly, but instead extend it.
 */
class Expr {
  /**
   * The base 'accept' method for the Visitor pattern.
   * This forces subclasses to implement their own version.
   * @param {Visitor} _visitor The visitor object.
   */
  accept(_visitor) {
    throw new Error("The 'accept' method must be implemented in the subclass.");
  }
}

class Visitor {
  visitBinaryExpr(_expr) { throw new Error("Method not implemented."); }
  visitGroupingExpr(_expr) { throw new Error("Method not implemented."); }
  visitLiteralExpr(_expr) { throw new Error("Method not implemented."); }
  visitUnaryExpr(_expr) { throw new Error("Method not implemented."); }
  visitTernaryExpr(_expr) { throw new Error("Method not implemented."); }
  visitVariableExpr(_expr) { throw new Error("Method not implemented."); }
  visitAssignExpr(_expr) { throw new Error("Method not implemented."); }
  visitCallExpr(_expr) { throw new Error("Method not implemented."); }
  visitLogicalExpr(_expr) { throw new Error("Method not implemented."); }
  visitGetExpr(_expr) { throw new Error("Method not implemented."); }
  visitSetExpr(_expr) { throw new Error("Method not implemented."); }
  visitThisExpr(_expr) { throw new Error("Method not implemented."); }
  visitSuperExpr(_expr) { throw new Error("Method not implemented."); }
  visitListLiteralExpr(_expr) { throw new Error("Method not implemented."); }
  visitIndexExpr(_expr) { throw new Error("Method not implemented."); }
  visitIndexSetExpr(_expr) { throw new Error("Method not implemented."); }
}

/**
 * Represents a binary operation in the tree.
 * Ex: 5 * 3
 */
class Binary extends Expr {
  constructor(left, operator, right) {
    super();
    this.left = left;
    this.operator = operator;
    this.right = right;
  }

  /**
   * Implements the Visitor pattern for Binary expressions.
   * @param {Visitor} visitor
   */
  accept(visitor) {
    return visitor.visitBinaryExpr(this);
  }
}

/**
 * Represents an assignment expression.
 * Ex: myVariable = "new value";
 */
class Assign extends Expr {
  /**
   * @param {Token} name The token for the variable being assigned to.
   * @param {Expr} value The new value expression.
   */
  constructor(name, value) {
    super();
    this.name = name;
    this.value = value;
  }
  
  accept(visitor) {
    return visitor.visitAssignExpr(this);
  }
}

/**
 * Represents a grouping expression.
 * Ex: (5 * 3)
 */
class Grouping extends Expr {
  constructor(expression) {
    super();
    this.expression = expression;
  }

  /**
   * Implements the Visitor pattern for Grouping expressions.
   * @param {Visitor} visitor
   */
  accept(visitor) {
    return visitor.visitGroupingExpr(this);
  }
}

/**
 * Represents a literal value.
 * Ex: 5, "hello", true, nil
 */
class Literal extends Expr {
  constructor(value) {
    super();
    this.value = value;
  }

  /**
   * Implements the Visitor pattern for Literal expressions.
   * @param {Visitor} visitor
   */
  accept(visitor) {
    return visitor.visitLiteralExpr(this);
  }
}

/**
 * Represents a unary operation.
 * Ex: -5, !isReady
 */
class Unary extends Expr {
  constructor(operator, right) {
    super();
    this.operator = operator;
    this.right = right;
  }

  /**
   * Implements the Visitor pattern for Unary expressions.
   * @param {Visitor} visitor
   */
  accept(visitor) {
    return visitor.visitUnaryExpr(this);
  }
}

/**
 * Represents a ternary operation.
 * Ex: condition ? trueValue : falseValue
 */
class Ternary extends Expr {
  constructor(condition, thenBranch, elseBranch) {
    super();
    this.condition = condition;
    this.thenBranch = thenBranch;
    this.elseBranch = elseBranch;
  }

  accept(visitor) {
    return visitor.visitTernaryExpr(this);
  }
}

/**
 * Represents a variable being accessed in an expression.
 * Ex: var myVariable;
 */
class Variable extends Expr {
  /**
   * @param {Token} name The token for the variable's name.
   */
  constructor(name) {
    super();
    this.name = name;
  }
  
  accept(visitor) {
    return visitor.visitVariableExpr(this);
  }
}

/**
 * Represents a function call expression.
 */
class Call extends Expr {
  /**
   * @param {Expr} callee The expression that evaluates to the function to be called.
   * @param {Token} paren The closing parenthesis token, used for error reporting.
   * @param {Expr[]} args The list of argument expressions.
   */
  constructor(callee, paren, args) {
    super();
    this.callee = callee;
    this.paren = paren;
    this.arguments = args;
  }
  accept(visitor) {
    return visitor.visitCallExpr(this);
  }
}

/**
 * Represents a short-circuiting logical operation (`and` / `or`).
 * Kept separate from Binary because the right operand may never be evaluated.
 * Ex: a or "default"
 */
class Logical extends Expr {
  /**
   * @param {Expr} left
   * @param {Token} operator The `and` or `or` token.
   * @param {Expr} right
   */
  constructor(left, operator, right) {
    super();
    this.left = left;
    this.operator = operator;
    this.right = right;
  }

  accept(visitor) {
    return visitor.visitLogicalExpr(this);
  }
}

/**
 * Property access.
 * Ex: breakfast.omelette
 */
class Get extends Expr {
  /**
   * @param {Expr} object The expression on the left of the dot.
   * @param {Token} name The property name.
   */
  constructor(object, name) {
    super();
    this.object = object;
    this.name = name;
  }

  accept(visitor) {
    return visitor.visitGetExpr(this);
  }
}

/**
 * Property assignment. Produced by the parser when it finds `=` after a Get.
 * Ex: breakfast.omelette = "filling"
 */
class Set extends Expr {
  /**
   * @param {Expr} object
   * @param {Token} name
   * @param {Expr} value
   */
  constructor(object, name, value) {
    super();
    this.object = object;
    this.name = name;
    this.value = value;
  }

  accept(visitor) {
    return visitor.visitSetExpr(this);
  }
}

/**
 * The `this` keyword. Resolved like a variable named "this".
 */
class This extends Expr {
  /** @param {Token} keyword */
  constructor(keyword) {
    super();
    this.keyword = keyword;
  }

  accept(visitor) {
    return visitor.visitThisExpr(this);
  }
}

/**
 * A superclass method access. `super` alone is not an expression: it is
 * always followed by `.method`.
 * Ex: super.cook
 */
class Super extends Expr {
  /**
   * @param {Token} keyword The `super` token.
   * @param {Token} method The method name after the dot.
   */
  constructor(keyword, method) {
    super();
    this.keyword = keyword;
    this.method = method;
  }

  accept(visitor) {
    return visitor.visitSuperExpr(this);
  }
}

/**
 * A list literal.
 * Ex: [1, "two", nil]
 */
class ListLiteral extends Expr {
  /**
   * @param {Token} bracket The opening `[`, used for error reporting.
   * @param {Expr[]} elements
   */
  constructor(bracket, elements) {
    super();
    this.bracket = bracket;
    this.elements = elements;
  }

  accept(visitor) {
    return visitor.visitListLiteralExpr(this);
  }
}

/**
 * Subscript read.
 * Ex: list[0], "abc"[1]
 */
class Index extends Expr {
  /**
   * @param {Expr} object
   * @param {Token} bracket The closing `]`, used for error reporting.
   * @param {Expr} index
   */
  constructor(object, bracket, index) {
    super();
    this.object = object;
    this.bracket = bracket;
    this.index = index;
  }

  accept(visitor) {
    return visitor.visitIndexExpr(this);
  }
}

/**
 * Subscript assignment. Produced by the parser when it finds `=` after an Index.
 * Ex: list[0] = "new"
 */
class IndexSet extends Expr {
  /**
   * @param {Expr} object
   * @param {Token} bracket
   * @param {Expr} index
   * @param {Expr} value
   */
  constructor(object, bracket, index, value) {
    super();
    this.object = object;
    this.bracket = bracket;
    this.index = index;
    this.value = value;
  }

  accept(visitor) {
    return visitor.visitIndexSetExpr(this);
  }
}

Expr.Visitor  = Visitor;
Expr.ListLiteral = ListLiteral;
Expr.Index    = Index;
Expr.IndexSet = IndexSet;
Expr.Super    = Super;
Expr.Get      = Get;
Expr.Set      = Set;
Expr.This     = This;
Expr.Assign   = Assign;
Expr.Binary   = Binary;
Expr.Grouping = Grouping;
Expr.Literal  = Literal;
Expr.Unary    = Unary;
Expr.Ternary  = Ternary;
Expr.Variable = Variable;
Expr.Call     = Call;
Expr.Logical  = Logical;

module.exports = Expr;