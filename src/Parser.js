const TokenType = require('./TokenType');
const Expr = require('./Expr');
const Token = require('./Token');
const Stmt = require('./Stmt');

class ParseError extends Error {}

// The grammar of the language is currently:
/**
  program        → declaration* EOF ;

  declaration    → classDecl
                | funDecl
                | varDecl
                | statement ;

  classDecl      → "class" IDENTIFIER ( "<" IDENTIFIER )? "{" function* "}" ;

  statement      → exprStmt
                | ifStmt
                | printStmt
                | returnStmt
                | whileStmt
                | forStmt
                | breakStmt
                | block ;

  funDecl        → "fun" function ;
  function       → IDENTIFIER "(" parameters? ")" block ;
  parameters     → IDENTIFIER ( "," IDENTIFIER )* ;

  varDecl        → "var" IDENTIFIER ( "=" expression )? ";" ;
  exprStmt       → expression ";" ;
  printStmt      → "print" expression ";" ;
  returnStmt     → "return" expression? ";" ;
  block          → "{" declaration* "}" ;
  ifStmt         → "if" "(" expression ")" statement ( "else" statement )? ;
  whileStmt      → "while" "(" expression ")" statement ;
  forStmt        → "for" "(" ( varDecl | exprStmt | ";" ) expression? ";" expression? ")" statement ;
  breakStmt      → "break" ";" ;   // only valid inside a loop of the current function

  expression     → assignment ;
  assignment     → ( call "." )? IDENTIFIER "=" assignment
                | call "[" expression "]" "=" assignment
                | ternary ;
  ternary        → logic_or ( "?" expression ":" ternary )? ;
  logic_or       → logic_and ( "or" logic_and )* ;
  logic_and      → equality ( "and" equality )* ;
  equality       → comparison ( ( "!=" | "==" ) comparison )* ;
  comparison     → term ( ( ">" | ">=" | "<" | "<=" ) term )* ;
  term           → factor ( ( "-" | "+" ) factor )* ;
  factor         → unary ( ( "/" | "*" ) unary )* ;
  unary          → ( "!" | "-" ) unary | call ;
  call           → primary ( "(" arguments? ")" | "." IDENTIFIER | "[" expression "]" )* ;
  arguments      → expression ( "," expression )* ;
  primary        → NUMBER | STRING | "true" | "false" | "nil" | "this"
                | "(" expression ")" | IDENTIFIER
                | "super" "." IDENTIFIER
                | "[" ( expression ( "," expression )* ","? )? "]" ;
  */

/**
 * The Parser is responsible for taking a sequence of tokens from the Scanner
 * and producing an abstract syntax tree (AST) that represents the grammatical
 * structure of the source code.
 */
class Parser {
  /**
   * @param {Token[]} tokens The list of tokens from the Scanner.
   * @param {function(Token, string): void} errorReporter A function to report errors.
   */
  /**
   * @param {Token[]} tokens
   * @param {function(Token, string): void} errorReporter
   * @param {{ repl?: boolean }} [options] In REPL mode the `;` that ends the
   *   last statement of the line is optional.
   */
  constructor(tokens, errorReporter, { repl = false } = {}) {
    this.tokens = tokens;
    this.errorReporter = errorReporter;
    this.current = 0;
    this.loopDepth = 0;
    this.repl = repl;
  }

  /**
   * The main entry point. Parses a series of statements until it reaches the end.
   * @returns {Stmt[]} A list of statements.
   */
  parse() {
    const statements = [];
    while (!this.isAtEnd()) {
      const declaration = this.declaration();
      if (declaration !== null) {
        statements.push(declaration);
      }
    }
    return statements;
  }

  // Grammar Rule Methods for Statements:
  declaration() {
    try {
      if (this.match(TokenType.CLASS)) return this.classDeclaration();
      if (this.match(TokenType.FUN)) return this.function("function");
      if (this.match(TokenType.VAR)) return this.varDeclaration();
      return this.statement();
    } catch (error) {
      if (error instanceof ParseError) {
        this.synchronize();
        return null;
      }
      throw error;
    }
  }

  classDeclaration() {
    const name = this.consume(TokenType.IDENTIFIER, "Expect class name.");

    let superclass = null;
    if (this.match(TokenType.LESS)) {
      this.consume(TokenType.IDENTIFIER, "Expect superclass name.");
      superclass = new Expr.Variable(this.previous());
    }

    this.consume(TokenType.LEFT_BRACE, "Expect '{' before class body.");

    // Methods are written like functions, minus the `fun` keyword.
    const methods = [];
    while (!this.check(TokenType.RIGHT_BRACE) && !this.isAtEnd()) {
      methods.push(this.function("method"));
    }

    this.consume(TokenType.RIGHT_BRACE, "Expect '}' after class body.");
    return new Stmt.Class(name, superclass, methods);
  }

  function(kind) {
    const name = this.consume(TokenType.IDENTIFIER, `Expect ${kind} name.`);
    this.consume(TokenType.LEFT_PAREN, `Expect '(' after ${kind} name.`);
    
    const parameters = [];
    if (!this.check(TokenType.RIGHT_PAREN)) {
      do {
        if (parameters.length >= 255) {
          this.error(this.peek(), "Can't have more than 255 parameters.");
        }
        parameters.push(this.consume(TokenType.IDENTIFIER, "Expect parameter name."));
      } while (this.match(TokenType.COMMA));
    }
    this.consume(TokenType.RIGHT_PAREN, "Expect ')' after parameters.");
    
    this.consume(TokenType.LEFT_BRACE, `Expect '{' before ${kind} body.`);

    const enclosingLoopDepth = this.loopDepth;
    this.loopDepth = 0;
    let body;
    try {
      body = this.block();
    } finally {
      this.loopDepth = enclosingLoopDepth;
    }

    return new Stmt.Function(name, parameters, body);
  }

  statement() {
    if (this.match(TokenType.BREAK)) return this.breakStatement();
    if (this.match(TokenType.RETURN)) return this.returnStatement();
    if (this.match(TokenType.FOR)) return this.forStatement();
    if (this.match(TokenType.IF)) return this.ifStatement();
    if (this.match(TokenType.PRINT)) return this.printStatement();
    if (this.match(TokenType.WHILE)) return this.whileStatement();
    if (this.match(TokenType.LEFT_BRACE)) {
      return new Stmt.Block(this.block());
    }
    return this.expressionStatement();
  }

  breakStatement() {
    if (this.loopDepth == 0) {
      this.error(this.previous(), "Must be inside a loop to use 'break'.");
    }
    this.consumeStatementEnd("Expect ';' after 'break'.");
    return new Stmt.Break();
  }

  returnStatement() {
    const keyword = this.previous();
    let value = null;
    if (!this.check(TokenType.SEMICOLON)) {
      value = this.expression();
    }

    this.consumeStatementEnd("Expect ';' after return value.");
    return new Stmt.Return(keyword, value);
  }

  ifStatement() {
    this.consume(TokenType.LEFT_PAREN, "Expect '(' after 'if'.");
    const condition = this.expression();
    this.consume(TokenType.RIGHT_PAREN, "Expect ')' after if condition.");

    const thenBranch = this.statement();
    let elseBranch = null;
    if (this.match(TokenType.ELSE)) {
      elseBranch = this.statement();
    }

    return new Stmt.If(condition, thenBranch, elseBranch);
  }

  forStatement() {
    this.loopDepth++;
    try {
      return this.forStatementBody();
    } finally {
      this.loopDepth--;
    }
  }

  forStatementBody() {
    this.consume(TokenType.LEFT_PAREN, "Expect '(' after 'for'.");

    let initializer;
    if (this.match(TokenType.SEMICOLON)) {
      initializer = null;
    } else if (this.match(TokenType.VAR)) {
      initializer = this.varDeclaration();
    } else {
      initializer = this.expressionStatement();
    }

    let condition = null;
    if (!this.check(TokenType.SEMICOLON)) {
      condition = this.expression();
    }
    this.consume(TokenType.SEMICOLON, "Expect ';' after loop condition.");

    let increment = null;
    if (!this.check(TokenType.RIGHT_PAREN)) {
      increment = this.expression();
    }
    this.consume(TokenType.RIGHT_PAREN, "Expect ')' after for clauses.");

    let body = this.statement();

    if (increment !== null) {
      body = new Stmt.Block([
        body,
        new Stmt.Expression(increment)
      ]);
    }

    if (condition === null) condition = new Expr.Literal(true);
    body = new Stmt.While(condition, body);

    if (initializer !== null) {
      body = new Stmt.Block([initializer, body]);
    }

    return body;
  }

  whileStatement() {
    this.loopDepth++;
    try {
      this.consume(TokenType.LEFT_PAREN, "Expect '(' after 'while'.");
      const condition = this.expression();
      this.consume(TokenType.RIGHT_PAREN, "Expect ')' after condition.");
      const body = this.statement();
      return new Stmt.While(condition, body);
    } finally {
      this.loopDepth--;
    }
  }

  block() {
    const statements = [];
    while (!this.check(TokenType.RIGHT_BRACE) && !this.isAtEnd()) {
      statements.push(this.declaration());
    }
    this.consume(TokenType.RIGHT_BRACE, "Expect '}' after block.");
    return statements;
  }

  varDeclaration() {
    const name = this.consume(TokenType.IDENTIFIER, "Expect variable name.");
    let initializer = null;
    if (this.match(TokenType.EQUAL)) {
      initializer = this.expression();
    }
    this.consumeStatementEnd("Expect ';' after variable declaration.");
    return new Stmt.Var(name, initializer);
  }

  printStatement() {
    const value = this.expression();
    this.consumeStatementEnd("Expect ';' after value.");
    return new Stmt.Print(value);
  }

  expressionStatement() {
    const expr = this.expression();
    this.consumeStatementEnd("Expect ';' after expression.");
    return new Stmt.Expression(expr);
  }

  // Gramar Rule Methods for Expressions:
  expression() {
    return this.assignment();
  }

  assignment() {
    const expr = this.ternary();

    if (this.match(TokenType.EQUAL)) {
      const equals = this.previous();
      const value = this.assignment();

      // The left side was parsed as an ordinary expression (we couldn't know
      // it was a target until we saw `=`); now convert it into a target.
      if (expr instanceof Expr.Variable) {
        const name = expr.name;
        return new Expr.Assign(name, value);
      } else if (expr instanceof Expr.Get) {
        // a.b.c = v → everything but the last `.c` is evaluated normally.
        return new Expr.Set(expr.object, expr.name, value);
      } else if (expr instanceof Expr.Index) {
        return new Expr.IndexSet(expr.object, expr.bracket, expr.index, value);
      }

      this.error(equals, "Invalid assignment target.");
    }

    return expr;
  }

  ternary() {
    let expr = this.or();
    if (this.match(TokenType.QUESTION)) {
      const thenBranch = this.expression();
      this.consume(TokenType.COLON, "Expect ':' after then branch of conditional expression.");
      const elseBranch = this.ternary();
      expr = new Expr.Ternary(expr, thenBranch, elseBranch);
    }
    return expr;
  }

  // `or` binds looser than `and`, so `a or b and c` is `a or (b and c)`.
  or() {
    let expr = this.and();
    while (this.match(TokenType.OR)) {
      const operator = this.previous();
      const right = this.and();
      expr = new Expr.Logical(expr, operator, right);
    }
    return expr;
  }

  and() {
    let expr = this.equality();
    while (this.match(TokenType.AND)) {
      const operator = this.previous();
      const right = this.equality();
      expr = new Expr.Logical(expr, operator, right);
    }
    return expr;
  }

  equality() {
    if (this.match(TokenType.BANG_EQUAL, TokenType.EQUAL_EQUAL)) {
      this.error(this.previous(), "Missing left-hand operand.");
      this.comparison();
      return new Expr.Literal(null);
    }

    let expr = this.comparison();

    while (this.match(TokenType.BANG_EQUAL, TokenType.EQUAL_EQUAL)) {
      const operator = this.previous();
      const right = this.comparison();
      expr = new Expr.Binary(expr, operator, right);
    }
    return expr;
  }
  
  comparison() {
    if (this.match(TokenType.GREATER, TokenType.GREATER_EQUAL, TokenType.LESS, TokenType.LESS_EQUAL)) {
      this.error(this.previous(), "Missing left-hand operand.");
      this.term();
      return new Expr.Literal(null);
    }

    let expr = this.term();

    while (this.match(TokenType.GREATER, TokenType.GREATER_EQUAL, TokenType.LESS, TokenType.LESS_EQUAL)) {
      const operator = this.previous();
      const right = this.term();
      expr = new Expr.Binary(expr, operator, right);
    }
    return expr;
  }
  
  term() {
    if (this.match(TokenType.PLUS)) {
      this.error(this.previous(), "Missing left-hand operand.");
      this.factor();
      return new Expr.Literal(null);
    }

    let expr = this.factor();

    while (this.match(TokenType.MINUS, TokenType.PLUS)) {
      const operator = this.previous();
      const right = this.factor();
      expr = new Expr.Binary(expr, operator, right);
    }
    
    return expr;
  }
  
  factor() {
    if (this.match(TokenType.SLASH, TokenType.STAR)) {
      this.error(this.previous(), "Missing left-hand operand.");
      this.unary();
      return new Expr.Literal(null);
    }

    let expr = this.unary();

    while (this.match(TokenType.SLASH, TokenType.STAR)) {
      const operator = this.previous();
      const right = this.unary();
      expr = new Expr.Binary(expr, operator, right);
    }

    return expr;
  }

  unary() {
    if (this.match(TokenType.BANG, TokenType.MINUS)) {
      const operator = this.previous();
      const right = this.unary();
      return new Expr.Unary(operator, right);
    }

    return this.call();
  }

  call() {
    let expr = this.primary();
    while (true) {
      if (this.match(TokenType.LEFT_PAREN)) {
        expr = this.finishCall(expr);
      } else if (this.match(TokenType.DOT)) {
        const name = this.consume(TokenType.IDENTIFIER, "Expect property name after '.'.");
        expr = new Expr.Get(expr, name);
      } else if (this.match(TokenType.LEFT_BRACKET)) {
        const index = this.expression();
        const bracket = this.consume(TokenType.RIGHT_BRACKET, "Expect ']' after index.");
        expr = new Expr.Index(expr, bracket, index);
      } else {
        break;
      }
    }
    return expr;
  }

  finishCall(callee) {
    const args = [];
    if (!this.check(TokenType.RIGHT_PAREN)) {
      do {
        if (args.length >= 255) {
          this.error(this.peek(), "Can't have more than 255 arguments.");
        }
        args.push(this.expression());
      } while (this.match(TokenType.COMMA));
    }

    const paren = this.consume(TokenType.RIGHT_PAREN, "Expect ')' after arguments.");
    return new Expr.Call(callee, paren, args);
  }
  
  primary() {
    if (this.match(TokenType.FALSE)) return new Expr.Literal(false);
    if (this.match(TokenType.TRUE)) return new Expr.Literal(true);
    if (this.match(TokenType.NIL)) return new Expr.Literal(null);
    if (this.match(TokenType.NUMBER, TokenType.STRING)) {
      return new Expr.Literal(this.previous().literal);
    }

    if (this.match(TokenType.THIS)) return new Expr.This(this.previous());

    if (this.match(TokenType.LEFT_BRACKET)) {
      const bracket = this.previous();
      const elements = [];
      // A trailing comma is allowed: [1, 2, 3,] — friendlier for multi-line lists.
      while (!this.check(TokenType.RIGHT_BRACKET)) {
        elements.push(this.expression());
        if (!this.match(TokenType.COMMA)) break;
      }
      this.consume(TokenType.RIGHT_BRACKET, "Expect ']' after list elements.");
      return new Expr.ListLiteral(bracket, elements);
    }

    if (this.match(TokenType.SUPER)) {
      const keyword = this.previous();
      this.consume(TokenType.DOT, "Expect '.' after 'super'.");
      const method = this.consume(TokenType.IDENTIFIER, "Expect superclass method name.");
      return new Expr.Super(keyword, method);
    }

    if (this.match(TokenType.IDENTIFIER)) {
      return new Expr.Variable(this.previous());
    }

    if (this.match(TokenType.LEFT_PAREN)) {
      const expr = this.expression();
      this.consume(TokenType.RIGHT_PAREN, "Expect ')' after expression.");
      return new Expr.Grouping(expr);
    }

    throw this.error(this.peek(), "Expect expression.");
  }

  match(...types) {
    for (const type of types) {
      if (this.check(type)) {
        this.advance();
        return true;
      }
    }
    return false;
  }

  /**
   * Consumes the `;` that ends a statement. In the REPL, typing `1 + 2` and
   * hitting enter should just work, so a missing `;` right before EOF is OK.
   */
  consumeStatementEnd(message) {
    if (this.repl && this.isAtEnd()) return;
    this.consume(TokenType.SEMICOLON, message);
  }

  consume(type, message) {
    if (this.check(type)) return this.advance();
    throw this.error(this.peek(), message);
  }

  check(type) {
    if (this.isAtEnd()) return false;
    return this.peek().type === type;
  }
  
  advance() {
    if (!this.isAtEnd()) this.current++;
    return this.previous();
  }

  isAtEnd() {
    return this.peek().type === TokenType.EOF;
  }
  
  peek() {
    return this.tokens[this.current];
  }

  previous() {
    return this.tokens[this.current - 1];
  }

  error(token, message) {
    this.errorReporter(token, message);
    return new ParseError();
  }

  synchronize() {
    this.advance();
    while (!this.isAtEnd()) {
      if (this.previous().type === TokenType.SEMICOLON) return;
      switch (this.peek().type) {
        case TokenType.CLASS: 
        case TokenType.FUN: 
        case TokenType.VAR:
        case TokenType.FOR: 
        case TokenType.IF: 
        case TokenType.WHILE:
        case TokenType.PRINT:
        case TokenType.RETURN:
        case TokenType.BREAK:
          return;
      }
      this.advance();
    }
  }
}

module.exports = Parser;