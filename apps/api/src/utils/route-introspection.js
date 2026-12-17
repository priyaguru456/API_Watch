/**
 * Express 4 route table introspection utility.
 * Walks app._router.stack recursively and returns normalized { method, path } entries.
 */

function extractMountPath(layer) {
  if (layer.regexp?.fast_slash) return '';
  if (layer.regexp?.fast_star) return '/*';
  if (!layer.regexp?.source) return '';

  const keys = Array.isArray(layer.keys) ? layer.keys : [];
  let keyIndex = 0;

  let src = layer.regexp.source;
  // Strip leading ^ and trailing Express router boundary lookahead
  src = src.replace(/^\^/, '');
  src = src.replace(/\\\/\?\(\?=\\\/\|\$\)$/, '');
  src = src.replace(/\(\?=\\\/\|\$\)$/, '');
  src = src.replace(/\$$/, '');

  // Replace capture groups for path parameters with :paramName
  src = src.replace(/\(\?:\\\/\(\[\^\\\/\]\+\?\)\)/g, () => {
    const key = keys[keyIndex++];
    return key ? `/:${key.name}` : '/:param';
  });
  src = src.replace(/\(\?:\(\[\^\\\/\]\+\?\)\)/g, () => {
    const key = keys[keyIndex++];
    return key ? `:${key.name}` : ':param';
  });
  src = src.replace(/\(\[\^\\\/\]\+\?\)/g, () => {
    const key = keys[keyIndex++];
    return key ? `:${key.name}` : ':param';
  });

  // Unescape slashes
  src = src.replace(/\\\//g, '/');
  return src;
}

function normalizePath(p) {
  const cleaned = p.replace(/\/+/g, '/');
  if (cleaned.length > 1 && cleaned.endsWith('/')) {
    return cleaned.slice(0, -1);
  }
  return cleaned || '/';
}

/**
 * Extracts all registered routes from an Express application instance.
 * @param {import('express').Express} app
 * @returns {Array<{ method: string, path: string }>}
 */
export function extractExpressRoutes(app) {
  const routes = [];
  const seen = new Set();

  function walk(stack, prefix = '') {
    if (!Array.isArray(stack)) return;
    for (const layer of stack) {
      if (layer.route) {
        const routePaths = Array.isArray(layer.route.path) ? layer.route.path : [layer.route.path];
        const methods = Object.keys(layer.route.methods || {})
          .filter((m) => layer.route.methods[m])
          .map((m) => m.toUpperCase());

        for (const rp of routePaths) {
          const fullPath = normalizePath(`${prefix}${rp === '/' ? '' : rp}`);
          for (const method of methods) {
            const key = `${method} ${fullPath}`;
            if (!seen.has(key)) {
              seen.add(key);
              routes.push({ method, path: fullPath });
            }
          }
        }
      } else if (layer.name === 'router' && layer.handle?.stack) {
        const mount = extractMountPath(layer);
        walk(layer.handle.stack, `${prefix}${mount}`);
      }
    }
  }

  walk(app?._router?.stack || []);
  return routes;
}
