import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import { Btn, useMate } from './client';
import {
  actions,
  downloadTrades,
  maxTrades,
  readTrades,
  reviewTrades,
  tradeColumns,
  type Trade,
  type TradePreview,
} from './trade-csv';

type Props = {
  trades: Trade[];
  label: string;
  existing: Trade[];
  onImport: (rows: Trade[]) => Promise<void>;
};

const pageSize = 8;
const sensitive = new Set(['DataSource', 'Price', 'Quantity', 'Fee', 'Note']);

export function TradeCsv({ trades, label, existing, onImport }: Props) {
  const { zen } = useMate();
  const [open, setOpen] = useState(false);
  const reason = zen
    ? '请先关闭 Zen 模式再导出原始流水'
    : !trades.length
      ? '当前组合暂无可导出的交易流水'
      : '';
  return (
    <>
      <div className="tradeCsvTools">
        <button type="button" onClick={() => setOpen(true)}>
          <Upload size={16} aria-hidden />
          导入 CSV
        </button>
        <button
          type="button"
          disabled={!!reason}
          title={reason || '导出' + label + '的交易流水'}
          onClick={() =>
            downloadTrades(
              trades,
              'FinMate-' + label + '-' + new Date().toISOString().slice(0, 10),
            )
          }
        >
          <Download size={16} aria-hidden />
          导出 CSV
        </button>
      </div>
      {open && (
        <ImportPreview
          existing={existing}
          onImport={onImport}
          close={() => setOpen(false)}
        />
      )}
    </>
  );
}

function ImportPreview({
  existing,
  onImport,
  close,
}: Pick<Props, 'existing' | 'onImport'> & { close: () => void }) {
  const { notice, zen } = useMate();
  const dialog = useRef<HTMLDialogElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<TradePreview & { filename: string }>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'read' | 'save'>();
  const [page, setPage] = useState(0);
  const [onlyErrors, setOnlyErrors] = useState(false);
  const review = useMemo(
    () => preview && reviewTrades(preview, existing),
    [preview, existing],
  );
  const rows = review?.rows.filter((r) => !onlyErrors || r.error) ?? [];
  const pages = Math.ceil(rows.length / pageSize);
  const overLimit = existing.length + (review?.added.length ?? 0) > maxTrades;
  const ready =
    review && !busy && !review.invalid && !overLimit && review.added.length > 0;
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  async function load(file: File) {
    if (busy) return;
    setBusy('read');
    setPreview(undefined);
    setError('');
    setOnlyErrors(false);
    setPage(0);
    try {
      setPreview({ ...(await readTrades(file)), filename: file.name });
    } catch (e) {
      setError(
        e instanceof Error && e.name === 'Error'
          ? e.message
          : '无法读取文件，请重新选择。',
      );
    } finally {
      setBusy(undefined);
    }
  }

  async function save() {
    if (!ready || !review) return;
    setBusy('save');
    setError('');
    try {
      await onImport(review.added);
      notice('已向 CSV 组合追加 ' + review.added.length + ' 笔交易');
      close();
    } catch (e) {
      setError(
        !zen && e instanceof Error
          ? e.message
          : '导入未完成，请检查本地存储空间后重试。',
      );
      setBusy(undefined);
    }
  }

  return (
    <dialog
      ref={dialog}
      className={'fmModal tradeCsvDialog' + (preview ? ' reviewing' : '')}
      aria-labelledby="tradeCsvTitle"
      onCancel={(e) => (busy === 'save' ? e.preventDefault() : close())}
      onClick={(e) => {
        if (busy !== 'save' && e.target === e.currentTarget) close();
      }}
    >
      <div className="stack g16 tradeCsvBody">
        <div className="dialogHead sp">
          <h2 id="tradeCsvTitle">导入交易流水</h2>
          <Btn
            on={close}
            title="关闭"
            icon="X"
            kind="icon"
            disabled={busy === 'save'}
          />
        </div>
        <div>
          文件仅在本机预览。确认后追加到独立的 CSV 组合，不影响原组合或模拟盘。
        </div>
        <input
          hidden
          ref={picker}
          type="file"
          accept=".csv,text/csv"
          aria-label="选择 CSV 文件"
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            if (file) void load(file);
          }}
        />
        <button
          className="tradeCsvPicker"
          type="button"
          disabled={!!busy}
          onClick={() => picker.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (busy) return;
            if (e.dataTransfer.files.length === 1)
              void load(e.dataTransfer.files[0]);
            else {
              setPreview(undefined);
              setError('每次只能预览一个 CSV 文件。');
            }
          }}
        >
          <FileSpreadsheet size={24} aria-hidden />
          {busy === 'read' ? (
            '正在读取…'
          ) : preview ? (
            <>
              <b>{zen ? 'CSV 文件' : preview.filename}</b>重新选择
            </>
          ) : (
            '选择 CSV 文件或拖放到这里'
          )}
        </button>
        {!preview && (
          <div className="stack g8 tradeCsvHelp">
            <div className="sp g8">
              Ghostfolio 格式 · UTF-8 · 最大 2 MB
              <Btn on={() => downloadTrades([], 'FinMate-template')}>
                下载空白模板
              </Btn>
            </div>
            <div>{tradeColumns.join(', ')}</div>
            <div>
              日期使用 YYYY-MM-DD 或带时区的 ISO 时间。支持 {actions.join('、')}
              ，组合最多 {maxTrades} 笔。
            </div>
          </div>
        )}
        {review && preview && (
          <>
            <div className="tradeCsvSummary" role="status">
              <strong>可新增 {review.added.length} 笔</strong>
              <span>跳过重复 {review.duplicates} 笔</span>
              {review.invalid > 0 && (
                <button
                  type="button"
                  aria-pressed={onlyErrors}
                  onClick={() => {
                    setPage(0);
                    setOnlyErrors(!onlyErrors);
                  }}
                >
                  {onlyErrors
                    ? '显示全部'
                    : '查看 ' + review.invalid + ' 笔错误'}
                </button>
              )}
            </div>
            <div
              className="tradeCsvScroll"
              tabIndex={0}
              role="region"
              aria-label="交易流水预览"
            >
              <table>
                <thead>
                  <tr>
                    <th scope="col">行</th>
                    <th scope="col">状态</th>
                    {tradeColumns.map((k) => (
                      <th key={k} scope="col">
                        {k}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows
                    .slice(page * pageSize, (page + 1) * pageSize)
                    .map(({ index, trade, error, duplicate }) => (
                      <tr
                        key={index}
                        className={duplicate ? 'tradeCsvDuplicate' : ''}
                      >
                        <th scope="row">{index}</th>
                        {trade ? (
                          <>
                            <td>{duplicate ? '重复' : '新增'}</td>
                            {tradeColumns.map((k) => (
                              <td key={k}>
                                {zen && sensitive.has(k) ? '••••' : trade[k]}
                              </td>
                            ))}
                          </>
                        ) : (
                          <td
                            className="tradeCsvError"
                            colSpan={tradeColumns.length + 1}
                          >
                            {error}
                          </td>
                        )}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            {pages > 1 && (
              <div className="row center">
                <Btn disabled={!page} on={() => setPage(page - 1)}>
                  上一页
                </Btn>
                {page + 1} / {pages}
                <Btn disabled={page + 1 >= pages} on={() => setPage(page + 1)}>
                  下一页
                </Btn>
              </div>
            )}
            <div className="tradeCsvHelp">
              {preview.extraColumns > 0 &&
                '只导入表中九项，忽略 ' +
                  preview.extraColumns +
                  ' 个额外字段。'}
              {review.duplicates > 0 &&
                '九项内容相同的流水只保留一笔，可通过 Note 区分不同成交。'}
              {review.invalid > 0 && '请修正文件中的错误后重新选择。'}
              已存 {existing.length} / {maxTrades} 笔。
            </div>
          </>
        )}
        {(error || overLimit) && (
          <div className="tradeCsvError" role="alert">
            {error ||
              '超出组合容量，最多还可追加 ' +
                Math.max(0, maxTrades - existing.length) +
                ' 笔。'}
          </div>
        )}
        <div className="row tradeCsvFooter">
          <Btn on={close} kind="plain" disabled={busy === 'save'}>
            取消
          </Btn>
          <Btn kind="action" on={save} disabled={!ready}>
            {busy === 'save'
              ? '正在导入…'
              : '确认导入' + (review ? ' ' + review.added.length + ' 笔' : '')}
          </Btn>
        </div>
      </div>
    </dialog>
  );
}
