const fs = require('fs');
const process = require('process');
const readline = require('readline');

const Scanner = require('./Scanner');
const Parser = require('./Parser');
const Interpreter = require('./Interpreter');
const Resolver = require('./Resolver');
const TokenType = require('./TokenType');
const Token = require('./Token');

let hadError = false;
let hadRuntimeError = false;

const interpreter = new Interpreter(runtimeError);

function main() {
  const args = process.argv.slice(2);

  if (args.length > 1) {
    console.log("Usage: node oxente.js [script.oxe]");
    process.exit(64); 
  } else if (args.length === 1) {
    runFile(args[0]);
  } else {
    runPrompt();
  }
}

function runFile(path) {
  let source;
  try {
    source = fs.readFileSync(path, 'utf8');
  } catch (error) {
    console.error(`Error reading file: ${path} (${error.code || error.message})`);
    process.exit(74);
  }

  run(source);
  if (hadError) process.exit(65);
  if (hadRuntimeError) process.exit(70);
}

function runPrompt() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: '> '
  });

  rl.prompt();

  rl.on('line', (line) => {
    run(line, { repl: true });
    hadError = false;
    hadRuntimeError = false;
    rl.prompt();
  });

  rl.on('close', () => {
    console.log('\nExiting.');
    process.exit(0);
  });
}

/**
 * The core function that runs the source code.
 * @param {string} source - The source code to execute.
 * @param {{ repl?: boolean }} [options] REPL mode: optional final `;` and
 *   bare expressions echo their value.
 */
function run(source, { repl = false } = {}) {
  const scanner = new Scanner(source, error);
  const tokens = scanner.scanTokens();

  const parser = new Parser(tokens, error, { repl });
  const statements = parser.parse();

  // Stop on syntax errors: the AST may be incomplete.
  if (hadError) return;

  const resolver = new Resolver(interpreter, error);
  resolver.resolve(statements);

  // Stop on resolution errors too: never run code we know is wrong.
  if (hadError) return;

  interpreter.interpret(statements, { echo: repl });
}

/**
 * Reports a compile-time error. The Scanner passes a line number; the Parser
 * passes the offending Token.
 * @param {number | Token} lineOrToken
 * @param {string} message
 */
function error(lineOrToken, message) {
  if (lineOrToken instanceof Token) {
    const token = lineOrToken;
    if (token.type === TokenType.EOF) {
      report(token.line, " at end", message);
    } else {
      report(token.line, ` at '${token.lexeme}'`, message);
    }
  } else {
    report(lineOrToken, "", message);
  }
}

function runtimeError(error) {
  console.error(`Runtime Error: ${error.message} [line ${error.token.line}]`);
  hadRuntimeError = true;
}

function report(line, where, message) {
  console.error(`[line ${line}] Error${where}: ${message}`);
  hadError = true;
}

main();