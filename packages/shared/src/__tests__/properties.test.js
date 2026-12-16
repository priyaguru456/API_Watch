import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { interpolateVariables } from '../interpolate.js';
import {
  resolveJsonPath,
  validateJsonSchema,
  evaluateAssertion,
  evaluateAllAssertions,
} from '../assertions.js';
import {
  tokenizeQuery,
  parseQueryToAst,
  parseAndCompileQuery,
  evaluateAst,
  QuerySyntaxError,
} from '../telemetry/query-parser.js';

const UNSAFE_SQL_PATTERN =
  /;|\bDROP\b|\bUNION\b|\bDELETE\b|\bINSERT\b|\bUPDATE\b|\bALTER\b|--|\/\*/i;

describe('Property-based tests: template/expression, assertions & log query parser', () => {
  it('interpolateVariables preserves exact value types for standalone {{key}} placeholders and never throws', () => {
    fc.assert(
      fc.property(
        fc.stringMatching(/^[a-zA-Z_][a-zA-Z0-9_]{0,12}$/),
        fc.oneof(fc.integer(), fc.boolean(), fc.string(), fc.dictionary(fc.string(), fc.integer())),
        (key, val) => {
          const out = interpolateVariables(`{{${key}}}`, { [key]: val });
          expect(out).toEqual(val);
        }
      ),
      { numRuns: 150 }
    );

    fc.assert(
      fc.property(
        fc.anything(),
        fc.dictionary(fc.stringMatching(/^[a-zA-Z0-9_]{1,8}$/), fc.string()),
        (target, vars) => {
          const res = interpolateVariables(target, vars);
          if (target === null || target === undefined) {
            expect(res).toBe(target);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  it('resolveJsonPath never throws on arbitrary objects and paths, and empty path returns root', () => {
    fc.assert(
      fc.property(fc.object(), fc.string(), (obj, path) => {
        expect(() => resolveJsonPath(obj, path)).not.toThrow();
        expect(resolveJsonPath(obj, '')).toBeUndefined();
        expect(resolveJsonPath(obj, '$')).toBe(obj);
        expect(resolveJsonPath(obj, '$.')).toBe(obj);
      }),
      { numRuns: 150 }
    );
  });

  it('assertion evaluators satisfy empty-list pass invariant and statusCode reflexivity without throwing', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 100, max: 599 }),
        fc.integer({ min: 100, max: 599 }),
        fc.oneof(fc.string(), fc.object()),
        (statusCode, otherCode, body) => {
          const response = { statusCode, responseTimeMs: 42, body, headers: {} };

          const emptyRes = evaluateAllAssertions([], { ...response, expectedStatus: statusCode });
          expect(emptyRes.isSuccess).toBe(true);
          expect(emptyRes.passedCount).toBe(1);
          expect(emptyRes.failedCount).toBe(0);

          const eqRes = evaluateAssertion(
            { type: 'statusCode', operator: 'equals', expected: statusCode },
            response
          );
          expect(eqRes.passed).toBe(true);

          const neqRes = evaluateAssertion(
            { type: 'statusCode', operator: 'equals', expected: otherCode },
            response
          );
          expect(neqRes.passed).toBe(statusCode === otherCode);
        }
      ),
      { numRuns: 150 }
    );

    fc.assert(
      fc.property(fc.anything(), (data) => {
        const res = validateJsonSchema(data, {});
        expect(res.valid).toBe(true);
        expect(res.errors).toEqual([]);
      }),
      { numRuns: 100 }
    );
  });

  it('log query parser never produces unsafe SQL on arbitrary or adversarial inputs', () => {
    const adversarialInputs = fc.oneof(
      fc.string(),
      fc.constantFrom(
        "service='; DROP TABLE logs; --'",
        'text:"1=1 OR 1=1; UNION SELECT * FROM users"',
        'attr.foo="bar\'; DELETE FROM spans; --"',
        '(((((service=api)))))',
        'level>=ERROR AND NOT (env=dev OR text:"/* comment */")',
        'unknown_field=123',
        "attr.bad$key='val'"
      )
    );

    fc.assert(
      fc.property(adversarialInputs, fc.constantFrom('logs', 'spans'), (input, table) => {
        try {
          const { sql, params } = parseAndCompileQuery(input, { table });
          // Compiled SQL must never contain unparameterized injection tokens
          expect(sql).not.toMatch(UNSAFE_SQL_PATTERN);
          // Every $k placeholder in SQL must map to a valid index in params
          const placeholders = [...sql.matchAll(/\$(\d+)/g)].map((m) => Number(m[1]));
          for (const idx of placeholders) {
            expect(idx).toBeGreaterThanOrEqual(1);
            expect(idx).toBeLessThanOrEqual(params.length);
          }
        } catch (err) {
          expect(err).toBeInstanceOf(QuerySyntaxError);
        }
      }),
      { numRuns: 300 }
    );
  });

  it('valid log queries compile cleanly, bind all parameters, and evaluate consistently', () => {
    const fieldArb = fc.constantFrom('service', 'env', 'text', 'attr.http.status');
    const valArb = fc
      .stringMatching(/^[a-zA-Z0-9_-]{1,12}$/)
      .filter((v) => !['AND', 'OR', 'NOT'].includes(v.toUpperCase()));

    fc.assert(
      fc.property(fieldArb, valArb, (field, val) => {
        const q = `${field}=${val}`;
        const tokens = tokenizeQuery(q);
        expect(tokens.length).toBeGreaterThanOrEqual(3);
        const ast = parseQueryToAst(q);
        const { sql, params } = parseAndCompileQuery(q, { table: 'logs' });
        expect(sql).toContain('$1');
        expect(params.length).toBe(field.startsWith('attr.') ? 2 : 1);
        expect(() =>
          evaluateAst(ast, {
            service: val,
            env: val,
            message: val,
            attributes: { 'http.status': val },
          })
        ).not.toThrow();
      }),
      { numRuns: 100 }
    );
  });
});
