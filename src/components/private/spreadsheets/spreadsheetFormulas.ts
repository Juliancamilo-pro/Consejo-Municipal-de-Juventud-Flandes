import type { SpreadsheetColumn } from '../../../types/cmj';

/**
 * Evaluador seguro de fórmulas tipo Excel para planillas CMJ (sin eval ni new Function).
 * Soporta referencias de columna por letra (A, B, C...) o clave, rangos (B1:D1),
 * operadores (+, -, *, /) y funciones: SUM, PROMEDIO/AVG, CONTAR/COUNT, MIN, MAX, SI/IF.
 */
function colIndexFromLetters(letters: string): number {
  let idx = 0;
  const up = letters.toUpperCase();
  for (let i = 0; i < up.length; i++) {
    idx = idx * 26 + (up.charCodeAt(i) - 64);
  }
  return idx - 1;
}

export function getColumnLetter(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function toNumber(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'string') {
    const cleaned = v.replace(/[$\s,]/g, '').replace(/%$/, '');
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function resolveRefValue(
  token: string,
  columns: SpreadsheetColumn[],
  rows: Array<Record<string, string | number>>,
  currentRowIndex: number
): string | number {
  const cellMatch = /^([A-Z]+)(\d+)$/i.exec(token.trim());
  if (cellMatch) {
    const colIdx = colIndexFromLetters(cellMatch[1]);
    const rowIdx = Number(cellMatch[2]) - 1;
    const col = columns[colIdx];
    const row = rows[rowIdx];
    if (!col || !row) return 0;
    return row[col.key] ?? 0;
  }

  const colOnlyMatch = /^([A-Z]+)$/i.exec(token.trim());
  if (colOnlyMatch) {
    const colIdx = colIndexFromLetters(colOnlyMatch[1]);
    const col = columns[colIdx];
    const row = rows[currentRowIndex];
    if (col && row) return row[col.key] ?? 0;
  }

  const keyRow = rows[currentRowIndex];
  if (keyRow && Object.prototype.hasOwnProperty.call(keyRow, token.trim())) {
    return keyRow[token.trim()] ?? 0;
  }
  return 0;
}

function resolveRangeValues(
  startToken: string,
  endToken: string,
  columns: SpreadsheetColumn[],
  rows: Array<Record<string, string | number>>,
  currentRowIndex: number
): Array<string | number> {
  const m1 = /^([A-Z]+)(\d*)$/i.exec(startToken.trim());
  const m2 = /^([A-Z]+)(\d*)$/i.exec(endToken.trim());
  if (!m1 || !m2) return [];
  const c1 = colIndexFromLetters(m1[1]);
  const c2 = colIndexFromLetters(m2[1]);
  const r1 = m1[2] ? Number(m1[2]) - 1 : currentRowIndex;
  const r2 = m2[2] ? Number(m2[2]) - 1 : currentRowIndex;

  const out: Array<string | number> = [];
  for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++) {
    const row = rows[r];
    if (!row) continue;
    for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) {
      const col = columns[c];
      if (!col) continue;
      out.push(row[col.key] ?? '');
    }
  }
  return out;
}

export function evaluateFormulaExpression(
  rawFormula: string,
  columns: SpreadsheetColumn[],
  rows: Array<Record<string, string | number>>,
  rowIndex: number,
  depth = 0
): string | number {
  if (depth > 4) return '#CICLO';
  const trimmed = rawFormula.trim();
  if (!trimmed.startsWith('=')) return trimmed;
  const expr = trimmed.slice(1).trim();
  if (!expr) return '';

  // Función de alto nivel simple: =FN(args)
  const fnMatch = /^([A-ZÁÉÍÓÚ_]+)\((.*)\)$/i.exec(expr);
  if (fnMatch) {
    const fn = fnMatch[1].toUpperCase();
    const argsRaw = fnMatch[2].trim();

    if (fn === 'SI' || fn === 'IF') {
      const parts = splitTopLevelArgs(argsRaw);
      if (parts.length >= 2) {
        const condOk = evaluateCondition(parts[0], columns, rows, rowIndex, depth + 1);
        const branch = condOk ? parts[1] : parts[2] ?? '';
        const cleanBranch = branch.trim();
        if (
          (cleanBranch.startsWith('"') && cleanBranch.endsWith('"')) ||
          (cleanBranch.startsWith("'") && cleanBranch.endsWith("'"))
        ) {
          return cleanBranch.slice(1, -1);
        }
        return evaluateArithmeticOrValue(cleanBranch, columns, rows, rowIndex, depth + 1);
      }
    }

    const args = splitTopLevelArgs(argsRaw);
    const values: Array<string | number> = [];
    for (const arg of args) {
      if (arg.includes(':')) {
        const [a, b] = arg.split(':');
        values.push(...resolveRangeValues(a, b, columns, rows, rowIndex));
      } else if (/^".*"$/.test(arg.trim()) || /^'.*'$/.test(arg.trim())) {
        values.push(arg.trim().slice(1, -1));
      } else if (!Number.isNaN(Number(arg.trim()))) {
        values.push(Number(arg.trim()));
      } else {
        values.push(resolveRefValue(arg, columns, rows, rowIndex));
      }
    }

    const nums = values.filter((v) => v !== '' && v !== null && v !== undefined).map(toNumber);
    if (fn === 'SUM' || fn === 'SUMA') {
      return Math.round(nums.reduce((a, b) => a + b, 0) * 100) / 100;
    }
    if (fn === 'PROMEDIO' || fn === 'AVG' || fn === 'AVERAGE') {
      if (nums.length === 0) return 0;
      return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100;
    }
    if (fn === 'CONTAR' || fn === 'COUNT') {
      return values.filter((v) => String(v ?? '').trim() !== '').length;
    }
    if (fn === 'MIN') {
      return nums.length ? Math.min(...nums) : 0;
    }
    if (fn === 'MAX') {
      return nums.length ? Math.max(...nums) : 0;
    }
  }

  return evaluateArithmeticOrValue(expr, columns, rows, rowIndex, depth + 1);
}

function splitTopLevelArgs(input: string): string[] {
  const out: string[] = [];
  let buf = '';
  let parens = 0;
  let quote: string | null = null;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      buf += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      buf += ch;
      continue;
    }
    if (ch === '(') parens += 1;
    if (ch === ')') parens = Math.max(0, parens - 1);
    if ((ch === ',' || ch === ';') && parens === 0) {
      out.push(buf.trim());
      buf = '';
      continue;
    }
    buf += ch;
  }
  if (buf.trim()) out.push(buf.trim());
  return out;
}

function evaluateCondition(
  rawCond: string,
  columns: SpreadsheetColumn[],
  rows: Array<Record<string, string | number>>,
  rowIndex: number,
  depth: number
): boolean {
  const ops = ['>=', '<=', '!=', '<>', '=', '>', '<'];
  for (const op of ops) {
    const idx = rawCond.indexOf(op);
    if (idx > 0) {
      const leftRaw = rawCond.slice(0, idx).trim();
      const rightRaw = rawCond.slice(idx + op.length).trim();
      const left = evaluateArithmeticOrValue(leftRaw, columns, rows, rowIndex, depth);
      const right = evaluateArithmeticOrValue(rightRaw, columns, rows, rowIndex, depth);
      const lNum = Number(left);
      const rNum = Number(right);
      const bothNum =
        String(left).trim() !== '' &&
        String(right).trim() !== '' &&
        Number.isFinite(lNum) &&
        Number.isFinite(rNum);

      if (op === '=' ) return bothNum ? lNum === rNum : String(left) === String(right);
      if (op === '!=' || op === '<>') return bothNum ? lNum !== rNum : String(left) !== String(right);
      if (op === '>') return lNum > rNum;
      if (op === '<') return lNum < rNum;
      if (op === '>=') return lNum >= rNum;
      if (op === '<=') return lNum <= rNum;
    }
  }
  return Boolean(evaluateArithmeticOrValue(rawCond, columns, rows, rowIndex, depth));
}

function evaluateArithmeticOrValue(
  expr: string,
  columns: SpreadsheetColumn[],
  rows: Array<Record<string, string | number>>,
  rowIndex: number,
  _depth: number
): string | number {
  const clean = expr.trim();
  if ((clean.startsWith('"') && clean.endsWith('"')) || (clean.startsWith("'") && clean.endsWith("'"))) {
    return clean.slice(1, -1);
  }
  if (!Number.isNaN(Number(clean)) && clean !== '') {
    return Number(clean);
  }

  // Tokenizador aritmético seguro (+ - * / paréntesis, números y referencias)
  const tokens: Array<string> = [];
  let i = 0;
  while (i < clean.length) {
    const ch = clean[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if ('+-*/()'.includes(ch)) {
      tokens.push(ch);
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let num = '';
      while (i < clean.length && /[0-9.]/.test(clean[i])) {
        num += clean[i];
        i += 1;
      }
      tokens.push(num);
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let ref = '';
      while (i < clean.length && /[A-Za-z0-9_]/.test(clean[i])) {
        ref += clean[i];
        i += 1;
      }
      const val = resolveRefValue(ref, columns, rows, rowIndex);
      if (tokens.length === 0 && i === clean.length && typeof val === 'string') {
        return val;
      }
      tokens.push(String(toNumber(val)));
      continue;
    }
    return '#ERR';
  }

  let pos = 0;
  const parseExpr = (): number => {
    let val = parseTerm();
    while (pos < tokens.length && (tokens[pos] === '+' || tokens[pos] === '-')) {
      const op = tokens[pos++];
      const rhs = parseTerm();
      val = op === '+' ? val + rhs : val - rhs;
    }
    return val;
  };
  const parseTerm = (): number => {
    let val = parseFactor();
    while (pos < tokens.length && (tokens[pos] === '*' || tokens[pos] === '/')) {
      const op = tokens[pos++];
      const rhs = parseFactor();
      if (op === '*') val = val * rhs;
      else val = rhs === 0 ? 0 : val / rhs;
    }
    return val;
  };
  const parseFactor = (): number => {
    if (tokens[pos] === '(') {
      pos++;
      const val = parseExpr();
      if (tokens[pos] === ')') pos++;
      return val;
    }
    if (tokens[pos] === '-') {
      pos++;
      return -parseFactor();
    }
    const num = Number(tokens[pos++] ?? 0);
    return Number.isFinite(num) ? num : 0;
  };

  try {
    const result = parseExpr();
    return Number.isFinite(result) ? Math.round(result * 100) / 100 : 0;
  } catch {
    return '#ERR';
  }
}

export function getComputedCellDisplay(
  col: SpreadsheetColumn,
  row: Record<string, string | number>,
  columns: SpreadsheetColumn[],
  rows: Array<Record<string, string | number>>,
  rowIndex: number
): string | number {
  const raw = row[col.key];
  if (col.type === 'formula' && col.formula) {
    return evaluateFormulaExpression(col.formula, columns, rows, rowIndex);
  }
  if (typeof raw === 'string' && raw.trim().startsWith('=')) {
    return evaluateFormulaExpression(raw, columns, rows, rowIndex);
  }
  return raw ?? '';
}

export function formatCellForDisplay(
  value: string | number,
  type: SpreadsheetColumn['type']
): string {
  if (value === '' || value === null || value === undefined) return '—';
  if (type === 'currency') {
    const n = toNumber(value);
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      maximumFractionDigits: 0,
    }).format(n);
  }
  if (type === 'percent') {
    const n = toNumber(value);
    return `${Math.round(n * 100) / 100}%`;
  }
  return String(value);
}
