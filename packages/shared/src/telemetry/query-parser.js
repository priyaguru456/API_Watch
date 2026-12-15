/**
 * Telemetry Query Language Parser & Parameterized SQL Compiler
 *
 * Parses expressions like:
 *   service=payment AND level>=ERROR AND attr.http.status_code=500 AND text:'timeout'
 *   (service=checkout OR service=billing) AND NOT env=dev
 *   duration>250ms AND status=ERROR
 *
 * Security:
 *   - Produces an AST, then compiles to strictly parameterized SQL ($1, $2, ...).
 *   - User input is NEVER concatenated into SQL strings.
 *   - Field names are mapped via an explicit whitelist.
 *   - Attribute paths (attr.<key>) are validated against /^[a-zA-Z0-9_.-]+$/ and passed as bound parameters.
 */

const LEVEL_RANK = {
  TRACE: 10,
  DEBUG: 20,
  INFO: 30,
  WARN: 40,
  ERROR: 50,
  FATAL: 60,
};

const VALID_ATTR_KEY_RE = /^[a-zA-Z0-9_.-]+$/;

export class QuerySyntaxError extends Error {
  constructor(message, position = 0) {
    super(message);
    this.name = 'QuerySyntaxError';
    this.position = position;
  }
}

/**
 * Lexer: tokenizes a telemetry query string into typed tokens.
 */
export function tokenizeQuery(input) {
  if (typeof input !== 'string') {
    throw new QuerySyntaxError('Query must be a string', 0);
  }
  const tokens = [];
  let i = 0;
  const len = input.length;

  while (i < len) {
    const ch = input[i];

    // Whitespace
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Parentheses
    if (ch === '(') {
      tokens.push({ type: 'LPAREN', value: '(', pos: i });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'RPAREN', value: ')', pos: i });
      i++;
      continue;
    }

    // Colon (e.g. text:'timeout' or service:payment)
    if (ch === ':') {
      tokens.push({ type: 'OP', value: ':', pos: i });
      i++;
      continue;
    }

    // Two-char comparison operators
    const two = input.slice(i, i + 2);
    if (two === '>=' || two === '<=' || two === '!=') {
      tokens.push({ type: 'OP', value: two, pos: i });
      i += 2;
      continue;
    }

    // Single-char comparison operators
    if (ch === '=' || ch === '>' || ch === '<' || ch === '~') {
      tokens.push({ type: 'OP', value: ch, pos: i });
      i++;
      continue;
    }

    // Quoted string ('...' or "...")
    if (ch === "'" || ch === '"') {
      const quote = ch;
      const start = i;
      i++;
      let val = '';
      let closed = false;
      while (i < len) {
        if (input[i] === '\\' && i + 1 < len) {
          val += input[i + 1];
          i += 2;
          continue;
        }
        if (input[i] === quote) {
          closed = true;
          i++;
          break;
        }
        val += input[i++];
      }
      if (!closed) {
        throw new QuerySyntaxError(
          `Unterminated string literal starting at position ${start}`,
          start
        );
      }
      tokens.push({ type: 'STRING', value: val, pos: start });
      continue;
    }

    // Bare word / identifier / number / duration (e.g. AND, OR, NOT, attr.http.status_code, 500, 250ms)
    const start = i;
    while (i < len && !/[\s():=<>!~'"]/.test(input[i])) {
      i++;
    }
    if (i === start) {
      throw new QuerySyntaxError(`Unexpected character '${ch}' at position ${i}`, i);
    }
    const word = input.slice(start, i);
    const upper = word.toUpperCase();
    if (upper === 'AND' || upper === 'OR' || upper === 'NOT') {
      tokens.push({ type: upper, value: upper, pos: start });
    } else {
      tokens.push({ type: 'WORD', value: word, pos: start });
    }
  }

  return tokens;
}

/**
 * Recursive-descent parser -> AST
 */
export function parseQueryToAst(input) {
  const trimmed = (input || '').trim();
  if (!trimmed) {
    return { type: 'MATCH_ALL' };
  }

  const tokens = tokenizeQuery(trimmed);
  let idx = 0;

  const peek = () => tokens[idx] || null;
  const consume = () => tokens[idx++] || null;

  function parseOr() {
    let left = parseAnd();
    while (peek() && peek().type === 'OR') {
      consume();
      const right = parseAnd();
      left = { type: 'OR', left, right };
    }
    return left;
  }

  function parseAnd() {
    let left = parseNot();
    while (peek() && (peek().type === 'AND' || isPrimaryStart(peek()))) {
      if (peek().type === 'AND') consume();
      const right = parseNot();
      left = { type: 'AND', left, right };
    }
    return left;
  }

  function isPrimaryStart(tok) {
    return (
      tok &&
      (tok.type === 'LPAREN' || tok.type === 'WORD' || tok.type === 'STRING' || tok.type === 'NOT')
    );
  }

  function parseNot() {
    if (peek() && peek().type === 'NOT') {
      consume();
      return { type: 'NOT', expr: parseNot() };
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) {
      throw new QuerySyntaxError('Unexpected end of query', trimmed.length);
    }

    if (tok.type === 'LPAREN') {
      consume();
      const expr = parseOr();
      const close = consume();
      if (!close || close.type !== 'RPAREN') {
        throw new QuerySyntaxError('Expected closing parenthesis )', tok.pos);
      }
      return expr;
    }

    if (tok.type === 'STRING') {
      consume();
      return { type: 'PREDICATE', field: 'text', op: ':', value: tok.value };
    }

    if (tok.type === 'WORD') {
      const fieldTok = consume();
      const next = peek();
      if (next && next.type === 'OP') {
        const opTok = consume();
        const valTok = consume();
        if (!valTok || (valTok.type !== 'WORD' && valTok.type !== 'STRING')) {
          throw new QuerySyntaxError(`Expected value after operator '${opTok.value}'`, opTok.pos);
        }
        return {
          type: 'PREDICATE',
          field: fieldTok.value,
          op: opTok.value,
          value: valTok.value,
        };
      }
      // Bare word treated as text search
      return { type: 'PREDICATE', field: 'text', op: ':', value: fieldTok.value };
    }

    throw new QuerySyntaxError(`Unexpected token '${tok.value}' at position ${tok.pos}`, tok.pos);
  }

  const ast = parseOr();
  if (idx < tokens.length) {
    const extra = tokens[idx];
    throw new QuerySyntaxError(
      `Unexpected token '${extra.value}' at position ${extra.pos}`,
      extra.pos
    );
  }
  return ast;
}

function parseDurationNs(val) {
  const s = String(val).trim().toLowerCase();
  const m = s.match(/^(\d+(?:\.\d+)?)(ns|us|ms|s)?$/);
  if (!m) {
    throw new QuerySyntaxError(`Invalid duration value: ${val}`);
  }
  const num = Number(m[1]);
  const unit = m[2] || 'ms';
  const mult = unit === 'ns' ? 1 : unit === 'us' ? 1e3 : unit === 'ms' ? 1e6 : 1e9;
  return Math.round(num * mult);
}

const LOG_FIELD_MAP = {
  service: '"serviceName"',
  servicename: '"serviceName"',
  env: '"environment"',
  environment: '"environment"',
  level: '"level"',
  trace_id: '"traceId"',
  traceid: '"traceId"',
  span_id: '"spanId"',
  spanid: '"spanId"',
};

const SPAN_FIELD_MAP = {
  service: '"serviceName"',
  servicename: '"serviceName"',
  env: '"environment"',
  environment: '"environment"',
  name: '"name"',
  kind: '"kind"',
  status: '"statusCode"',
  statuscode: '"statusCode"',
  trace_id: '"traceId"',
  traceid: '"traceId"',
  span_id: '"spanId"',
  spanid: '"spanId"',
  duration: '"durationNs"',
};

function levelsMatchingOp(op, targetLevel) {
  const upper = String(targetLevel).toUpperCase();
  const targetRank = LEVEL_RANK[upper];
  if (!targetRank) {
    throw new QuerySyntaxError(
      `Invalid log level '${targetLevel}'. Expected TRACE, DEBUG, INFO, WARN, ERROR, or FATAL`
    );
  }
  return Object.entries(LEVEL_RANK)
    .filter(([, rank]) => {
      if (op === '=' || op === ':') return rank === targetRank;
      if (op === '!=') return rank !== targetRank;
      if (op === '>=') return rank >= targetRank;
      if (op === '>') return rank > targetRank;
      if (op === '<=') return rank <= targetRank;
      if (op === '<') return rank < targetRank;
      return false;
    })
    .map(([lvl]) => lvl);
}

/**
 * Compiles an AST into parameterized PostgreSQL WHERE clause + bound parameters.
 * Zero string interpolation of user-controlled values or attribute keys.
 */
export function compileAstToSql(ast, { table = 'logs', startParamIndex = 1 } = {}) {
  const params = [];
  const pushParam = (val) => {
    params.push(val);
    return `$${startParamIndex + params.length - 1}`;
  };

  const fieldMap = table === 'spans' ? SPAN_FIELD_MAP : LOG_FIELD_MAP;

  function compileNode(node) {
    if (!node || node.type === 'MATCH_ALL') return '1=1';

    if (node.type === 'AND') {
      return `(${compileNode(node.left)} AND ${compileNode(node.right)})`;
    }
    if (node.type === 'OR') {
      return `(${compileNode(node.left)} OR ${compileNode(node.right)})`;
    }
    if (node.type === 'NOT') {
      return `(NOT ${compileNode(node.expr)})`;
    }

    if (node.type === 'PREDICATE') {
      const fieldLower = node.field.toLowerCase();
      const op = node.op;

      // Full-text / substring search
      if (fieldLower === 'text' || fieldLower === 'message' || fieldLower === 'msg') {
        const col = table === 'spans' ? '"name"' : '"message"';
        const p = pushParam(`%${String(node.value)}%`);
        return op === '!=' ? `${col} NOT ILIKE ${p}` : `${col} ILIKE ${p}`;
      }

      // Level comparison on logs (supports level>=ERROR, level=WARN, etc.)
      if (fieldLower === 'level' && table === 'logs') {
        const matching = levelsMatchingOp(op, node.value);
        if (matching.length === 0) return '1=0';
        const p = pushParam(matching);
        return `"level" = ANY(${p}::text[])`;
      }

      // Duration comparison on spans (duration>200ms)
      if (fieldLower === 'duration' && table === 'spans') {
        const ns = parseDurationNs(node.value);
        const sqlOp = {
          '=': '=',
          ':': '=',
          '!=': '!=',
          '>': '>',
          '>=': '>=',
          '<': '<',
          '<=': '<=',
        }[op];
        if (!sqlOp) throw new QuerySyntaxError(`Unsupported operator '${op}' for duration`);
        const p = pushParam(ns);
        return `"durationNs" ${sqlOp} ${p}`;
      }

      // Attribute JSONB lookup: attr.http.status_code=500
      if (fieldLower.startsWith('attr.')) {
        const attrKey = node.field.slice(5);
        if (!VALID_ATTR_KEY_RE.test(attrKey)) {
          throw new QuerySyntaxError(`Invalid attribute key: ${attrKey}`);
        }
        const kParam = pushParam(attrKey);
        if (op === '~') {
          const vParam = pushParam(`%${String(node.value)}%`);
          return `("attributes"->>${kParam}) ILIKE ${vParam}`;
        }
        if (op === '>' || op === '>=' || op === '<' || op === '<=') {
          const num = Number(node.value);
          if (!Number.isFinite(num)) {
            throw new QuerySyntaxError(
              `Numeric value required for operator '${op}' on attr.${attrKey}`
            );
          }
          const vParam = pushParam(num);
          return `(("attributes"->>${kParam})::double precision ${op} ${vParam})`;
        }
        const sqlOp = op === '!=' ? '!=' : '=';
        const vParam = pushParam(String(node.value));
        return `("attributes"->>${kParam}) ${sqlOp} ${vParam}`;
      }

      // Standard whitelisted column
      const sqlCol = fieldMap[fieldLower];
      if (!sqlCol) {
        throw new QuerySyntaxError(`Unknown query field '${node.field}'`);
      }

      if (op === '~') {
        const p = pushParam(`%${String(node.value)}%`);
        return `${sqlCol} ILIKE ${p}`;
      }
      const sqlOp = op === '!=' ? '!=' : '=';
      const p = pushParam(String(node.value));
      return `${sqlCol} ${sqlOp} ${p}`;
    }

    throw new QuerySyntaxError(`Unsupported AST node type: ${node.type}`);
  }

  const whereSql = compileNode(ast);
  return { sql: whereSql, params };
}

/**
 * Convenience helper: parses query string and compiles to parameterized SQL.
 */
export function parseAndCompileQuery(queryString, options = {}) {
  const ast = parseQueryToAst(queryString);
  return { ast, ...compileAstToSql(ast, options) };
}

/**
 * Evaluates a parsed AST against an in-memory log or span record
 * (used by mock-db, unit tests, and SSE live-tail filtering).
 */
export function evaluateAst(ast, record, { type = 'logs' } = {}) {
  if (!ast || ast.type === 'MATCH_ALL') return true;
  if (ast.type === 'AND')
    return evaluateAst(ast.left, record, { type }) && evaluateAst(ast.right, record, { type });
  if (ast.type === 'OR')
    return evaluateAst(ast.left, record, { type }) || evaluateAst(ast.right, record, { type });
  if (ast.type === 'NOT') return !evaluateAst(ast.expr, record, { type });

  if (ast.type === 'PREDICATE') {
    const fieldLower = ast.field.toLowerCase();
    const op = ast.op;
    const val = ast.value;

    if (fieldLower === 'text' || fieldLower === 'message' || fieldLower === 'msg') {
      const hay = String(type === 'spans' ? record.name || '' : record.message || '').toLowerCase();
      const needle = String(val).toLowerCase();
      const matched = hay.includes(needle);
      return op === '!=' ? !matched : matched;
    }

    if (fieldLower === 'level' && type === 'logs') {
      const matching = levelsMatchingOp(op, val);
      return matching.includes(String(record.level || 'INFO').toUpperCase());
    }

    if (fieldLower === 'duration' && type === 'spans') {
      const targetNs = parseDurationNs(val);
      const actualNs = Number(record.durationNs || 0);
      if (op === '=' || op === ':') return actualNs === targetNs;
      if (op === '!=') return actualNs !== targetNs;
      if (op === '>') return actualNs > targetNs;
      if (op === '>=') return actualNs >= targetNs;
      if (op === '<') return actualNs < targetNs;
      if (op === '<=') return actualNs <= targetNs;
      return false;
    }

    if (fieldLower.startsWith('attr.')) {
      const key = ast.field.slice(5);
      const actual = record.attributes?.[key];
      if (actual === undefined || actual === null) {
        return op === '!=';
      }
      if (op === '~') return String(actual).toLowerCase().includes(String(val).toLowerCase());
      if (op === '>' || op === '>=' || op === '<' || op === '<=') {
        const aNum = Number(actual);
        const vNum = Number(val);
        if (!Number.isFinite(aNum) || !Number.isFinite(vNum)) return false;
        if (op === '>') return aNum > vNum;
        if (op === '>=') return aNum >= vNum;
        if (op === '<') return aNum < vNum;
        if (op === '<=') return aNum <= vNum;
      }
      const eq = String(actual) === String(val);
      return op === '!=' ? !eq : eq;
    }

    const propMap = {
      service: 'serviceName',
      servicename: 'serviceName',
      env: 'environment',
      environment: 'environment',
      name: 'name',
      kind: 'kind',
      status: 'statusCode',
      statuscode: 'statusCode',
      trace_id: 'traceId',
      traceid: 'traceId',
      span_id: 'spanId',
      spanid: 'spanId',
    };
    const prop = propMap[fieldLower];
    if (!prop) return false;
    const actual = record[prop];
    if (op === '~')
      return String(actual || '')
        .toLowerCase()
        .includes(String(val).toLowerCase());
    const eq = String(actual || '') === String(val);
    return op === '!=' ? !eq : eq;
  }

  return false;
}
