const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
};

export function createColors(enabled = true) {
  if (!enabled) {
    return {
      bold: (s) => s,
      dim: (s) => s,
      red: (s) => s,
      green: (s) => s,
      yellow: (s) => s,
      cyan: (s) => s,
    };
  }
  return {
    bold: (s) => `${ANSI.bold}${s}${ANSI.reset}`,
    dim: (s) => `${ANSI.dim}${s}${ANSI.reset}`,
    red: (s) => `${ANSI.red}${s}${ANSI.reset}`,
    green: (s) => `${ANSI.green}${s}${ANSI.reset}`,
    yellow: (s) => `${ANSI.yellow}${s}${ANSI.reset}`,
    cyan: (s) => `${ANSI.cyan}${s}${ANSI.reset}`,
  };
}

/**
 * Formats a sync plan or apply result into colored diff text.
 */
export function formatPlanDiff(plan, { color = true } = {}) {
  const c = createColors(color);
  const lines = [];

  for (const [resourceType, items] of Object.entries(plan.changes || {})) {
    if (!Array.isArray(items) || items.length === 0) continue;
    const activeItems = items.filter((i) => i.action !== 'unchanged');
    if (activeItems.length === 0) continue;

    lines.push(c.bold(`\n[${resourceType}]`));
    for (const item of activeItems) {
      if (item.action === 'create') {
        lines.push(c.green(`  + ${item.key} (${item.name}) [create]`));
      } else if (item.action === 'update') {
        lines.push(c.yellow(`  ~ ${item.key} (${item.name}) [update]`));
      } else if (item.action === 'delete') {
        lines.push(c.red(`  - ${item.key} (${item.name}) [delete]`));
      }

      for (const d of item.diffs || []) {
        if (item.action === 'create') {
          lines.push(c.green(`      + ${d.field}: ${JSON.stringify(d.after)}`));
        } else {
          lines.push(c.red(`      - ${d.field}: ${JSON.stringify(d.before)}`));
          lines.push(c.green(`      + ${d.field}: ${JSON.stringify(d.after)}`));
        }
      }
    }
  }

  const s = plan.summary || { create: 0, update: 0, delete: 0, unchanged: 0 };
  lines.push('');
  lines.push(
    c.bold('Summary: ') +
      c.green(`${s.create} to create`) +
      ', ' +
      c.yellow(`${s.update} to update`) +
      ', ' +
      c.red(`${s.delete} to delete`) +
      ', ' +
      c.dim(`${s.unchanged} unchanged`)
  );

  if (plan.missingSecrets && plan.missingSecrets.length > 0) {
    lines.push(c.red(`Missing secrets: ${plan.missingSecrets.join(', ')}`));
  }

  return lines.join('\n');
}

export function formatValidationErrors(file, errors, { color = true } = {}) {
  const c = createColors(color);
  return errors
    .map((e) =>
      c.red(`${file}:${e.line}:${e.column}: error${e.path ? ` (${e.path})` : ''}: ${e.message}`)
    )
    .join('\n');
}
