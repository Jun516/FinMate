import type { ReactNode } from 'react';
import { ShieldCheck } from 'lucide-react';
import art from './symbols.json';
import alps from './alps.png';
import './entry.css';

const mark = art.mark
  .replaceAll('#3559F5', '#0c695b')
  .replaceAll('#1E40D7', '#074c42')
  .replaceAll('#5882FF', '#1b9279')
  .replaceAll('#22b99a', '#f17340');
export function Entry({
  children,
  title,
  detail,
}: {
  children: ReactNode;
  title: string;
  detail: string;
}) {
  return (
    <div
      className="finmate-entry"
      style={{
        backgroundImage:
          'linear-gradient(90deg, #fffaedeb, #fff8ea8a 45%, #eef7ec24),url("' +
          alps +
          '")',
      }}
    >
      <header>
        <div>
          <span aria-hidden dangerouslySetInnerHTML={{ __html: mark }} />
          FinMate
        </div>
        <span>
          <ShieldCheck size={17} />
          本机工作台
        </span>
      </header>
      <main>
        <section>
          <h1>
            你的个人
            <br />
            投资助手<em>。</em>
          </h1>
          <p>
            记录投资判断，跟踪市场变化。
            <br />
            在下一次决定之前，回看当初的依据。
          </p>
        </section>
        <article>
          <h2>{title}</h2>
          <p>{detail}</p>
          {children}
        </article>
      </main>
    </div>
  );
}
