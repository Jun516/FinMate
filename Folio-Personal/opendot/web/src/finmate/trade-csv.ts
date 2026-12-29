import Papa from 'papaparse';

export const tradeColumns = [
  'Date',
  'Code',
  'DataSource',
  'Currency',
  'Price',
  'Quantity',
  'Action',
  'Fee',
  'Note',
] as const;
export const actions = ['BUY', 'SELL', 'DIVIDEND', 'INTEREST', 'FEE'] as const;
export type Trade = {
  Date: string;
  Code: string;
  DataSource: string;
  Currency: string;
  Price: number;
  Quantity: number;
  Action: (typeof actions)[number];
  Fee: number;
  Note: string;
};

export const maxTrades = 5000;
const maxBytes = 2 * 1024 * 1024;
const formula = /^'*(?:[\t\r\n]|\s*[=+\-@＝＋－＠])/u;

export function downloadTrades(rows: Trade[], name: string) {
  const csv = Papa.unparse(
    {
      fields: [...tradeColumns],
      data: rows.map((t) => tradeColumns.map((k) => t[k])),
    },
    { escapeFormulae: formula, newline: '\r\n' },
  );
  const url = URL.createObjectURL(
    new Blob(['\uFEFF', csv], {
      type: 'text/csv;charset=utf-8',
    }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = name + '.csv';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function parseNumber(raw: string, label: string) {
  // Also accept the exponent notation emitted by JS for small fractional trades.
  const value = Number(raw);
  if (
    !/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw) ||
    !Number.isFinite(value) ||
    value > Number.MAX_SAFE_INTEGER ||
    (value === 0 && /[1-9]/.test(raw.split(/[eE]/)[0]))
  ) {
    throw Error(label + '应为有效的非负数');
  }
  return value;
}

function parseTrade(row: string[], indexes: number[]): Trade {
  const [date, code, source, currency, price, quantity, action, fee, note] =
    indexes.map((column, i) => {
      const text = row[column] ?? '';
      return tradeColumns[i] === 'Note' ? text : text.trim();
    });
  if (
    !/^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(
      date,
    ) ||
    !Number.isFinite(Date.parse(date)) ||
    new Date(date.slice(0, 10)).toISOString().slice(0, 10) !== date.slice(0, 10)
  ) {
    throw Error('请使用有效日期 YYYY-MM-DD 或带时区的 ISO 时间');
  }
  if (!/^[a-z0-9^][a-z0-9.\-_:^=/]{0,39}$/i.test(code))
    throw Error('请检查标的代码');
  if (source && !/^[a-z0-9][a-z0-9._ -]{0,39}$/i.test(source))
    throw Error('请检查数据源代码');
  if (!/^[a-z]{3}$/i.test(currency)) throw Error('币种应为三位字母');
  const type = actions.find((a) => a === action.toUpperCase());
  if (!type) throw Error('不支持该交易类型');
  // Reverse the spreadsheet-protection prefix added by downloadTrades.
  const Note =
    note.startsWith("'") && formula.test(note.slice(1)) ? note.slice(1) : note;
  if (Note.length > 2000) throw Error('备注最多 2000 个字符');
  const Price = parseNumber(price || (type === 'FEE' ? '0' : ''), '单价');
  const Quantity = parseNumber(quantity || (type === 'FEE' ? '0' : ''), '数量');
  const Fee = parseNumber(fee || '0', '手续费');
  if (type === 'FEE' && !Fee) throw Error('费用流水的 Fee 必须大于 0');
  if (type !== 'FEE' && !Quantity) throw Error('数量必须大于 0');
  if (Price * Quantity + Fee > Number.MAX_SAFE_INTEGER)
    throw Error('金额超出计算范围');
  return {
    Date: date,
    Code: code.toUpperCase(),
    DataSource: source,
    Currency: currency.toUpperCase(),
    Price,
    Quantity,
    Action: type,
    Fee,
    Note,
  };
}

export type TradePreview = {
  rows: { index: number; trade?: Trade; error?: string }[];
  extraColumns: number;
};

export async function readTrades(file: File): Promise<TradePreview> {
  if (file.size > maxBytes) throw Error('文件超过 2 MB，请拆分后导入。');
  const bytes = await file.arrayBuffer();
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw Error('请将文件另存为 UTF-8 CSV 格式。');
  }
  if (!text.trim()) throw Error('文件为空，请选择有流水记录的 CSV。');
  if (text.includes('\0'))
    throw Error('文件包含无效字符，请使用 UTF-8 CSV 格式。');
  const { data, errors, meta } = Papa.parse<string[]>(text, {
    delimiter: ',',
    skipEmptyLines: true,
    // Papa counts blank lines towards its preview cap before discarding them.
    preview: maxTrades * 2,
  });
  if (errors.length) throw Error('CSV 引号或换行格式错误，请检查文件。');
  if (meta.truncated) throw Error('文件行数过多，请删除空行或拆分后再导入。');
  if (!data.length) throw Error('文件为空，请选择有流水记录的 CSV。');
  if (data.length > maxTrades + 1)
    throw Error(`每个文件最多包含 ${maxTrades} 笔交易。`);
  const header = data[0].map((v) => v.trim().toLowerCase());
  if (new Set(header).size !== header.length)
    throw Error('表头存在重复列，请核对列名。');
  const indexes = tradeColumns.map((k) => header.indexOf(k.toLowerCase()));
  const missing = tradeColumns.filter((_, i) => indexes[i] === -1);
  if (missing.length) throw Error('表头缺少 ' + missing.join('、') + ' 列。');
  const rows = data.slice(1).map((row, i) => {
    const index = i + 2;
    try {
      if (row.length !== header.length) throw Error('列数与表头不一致');
      return { index, trade: parseTrade(row, indexes) };
    } catch (e) {
      return { index, error: (e as Error).message };
    }
  });
  if (!rows.length) throw Error('文件仅包含表头，请添加交易记录。');
  return { rows, extraColumns: header.length - tradeColumns.length };
}

export function reviewTrades(preview: TradePreview, existing: Trade[]) {
  const key = (t: Trade) => JSON.stringify(tradeColumns.map((k) => t[k]));
  const seen = new Set(existing.map(key));
  const added: Trade[] = [];
  let duplicates = 0;
  const rows = preview.rows.map((row) => {
    const id = row.trade && key(row.trade);
    const duplicate = id !== undefined && seen.has(id);
    if (duplicate) duplicates++;
    else if (row.trade && id) {
      added.push(row.trade);
      seen.add(id);
    }
    return { ...row, duplicate };
  });
  return {
    rows,
    added,
    duplicates,
    invalid: rows.length - duplicates - added.length,
  };
}
