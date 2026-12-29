import { useEffect, useState } from 'react';
import { maxTrades, type Trade } from './trade-csv';

const storeName = 'books';
const empty: Trade[] = [];
type Book = { ownerId: string; trades: Trade[]; error: string };
type Change = { expected: Trade[]; next: Trade[] };

function openBooks() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('finmate-csv', 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
    request.onblocked = () => {
      blocked = true;
      reject();
    };
    request.onerror = () => reject(request.error);
  });
}

async function accessBook(ownerId: string, change?: Change) {
  const db = await openBooks();
  try {
    return await new Promise<{ trades: Trade[]; stale: boolean }>(
      (resolve, reject) => {
        const tx = db.transaction(storeName, change ? 'readwrite' : 'readonly');
        const store = tx.objectStore(storeName);
        const request = store.get(ownerId);
        let trades: Trade[] = [];
        let stale = false;
        tx.onabort = () => reject(tx.error);
        tx.oncomplete = () => resolve({ trades, stale });
        request.onsuccess = () => {
          trades = request.result ?? [];
          if (!Array.isArray(trades)) return tx.abort();
          if (!change) return;
          // Compare and write in one transaction so two tabs cannot overwrite each other.
          stale =
            trades.length !== change.expected.length ||
            JSON.stringify(trades) !== JSON.stringify(change.expected);
          if (stale) return;
          trades = change.next;
          if (trades.length) store.put(trades, ownerId);
          else store.delete(ownerId);
        };
      },
    );
  } finally {
    db.close();
  }
}

export function useTradeBook(ownerId: string) {
  const [book, setBook] = useState<Book>();
  useEffect(() => {
    let active = true;
    setBook(undefined);
    if (!ownerId) return;
    void accessBook(ownerId).then(
      ({ trades }) => {
        if (active) setBook({ ownerId, trades, error: '' });
      },
      () => {
        if (active)
          setBook({
            ownerId,
            trades: empty,
            error: '无法读取 CSV 组合，请允许本站保存数据，然后刷新页面。',
          });
      },
    );
    return () => {
      active = false;
    };
  }, [ownerId]);

  const current = book?.ownerId === ownerId ? book : undefined;
  const trades = current?.trades ?? empty;
  const error = ownerId
    ? (current?.error ?? '')
    : '请先登录再使用本地 CSV 组合。';
  const ready = !!current && !error;

  async function commit(next: Trade[]) {
    if (!ready) throw Error(error || '正在读取 CSV 组合，请稍后重试。');
    if (next.length > maxTrades)
      throw Error('CSV 组合最多保存 ' + maxTrades + ' 笔。');
    const result = await accessBook(ownerId, { expected: trades, next }).catch(
      () => {
        throw Error('无法保存 CSV 组合，请检查浏览器的存储权限和可用空间。');
      },
    );
    setBook((prev) =>
      prev?.ownerId === ownerId ? { ...prev, trades: result.trades } : prev,
    );
    if (result.stale)
      throw Error('其他页面已修改 CSV 组合。已刷新，请核对后重新确认。');
  }

  return {
    trades,
    ready,
    error,
    append: (added: Trade[]) => commit([...trades, ...added]),
    clear: () => commit([]),
  };
}
