import { Field } from './client';

export type ThesisTerms = {
  direction: 'up' | 'down';
  target: number;
  stop: number;
};
export const defaultTerms: ThesisTerms = {
  direction: 'up',
  target: 10,
  stop: 5,
};

export function ThesisFields({
  terms,
  onChange,
}: {
  terms: ThesisTerms;
  onChange: (value: ThesisTerms) => void;
}) {
  return (
    <div className="fmThesisFields">
      <Field label="预期方向">
        <select
          value={terms.direction}
          onChange={(event) =>
            onChange({
              ...terms,
              direction: event.target.value === 'down' ? 'down' : 'up',
            })
          }
        >
          <option value="up">看多 ↑</option>
          <option value="down">看空 ↓</option>
        </select>
      </Field>
      {(['target', 'stop'] as const).map((k) => (
        <Field key={k} label={(k === 'target' ? '目标' : '止损') + '幅度 (%)'}>
          <input
            type="number"
            min="0.01"
            max="99"
            step="0.01"
            required
            value={Number.isFinite(terms[k]) ? terms[k] : ''}
            onChange={(event) =>
              onChange({ ...terms, [k]: event.target.valueAsNumber })
            }
          />
        </Field>
      ))}
    </div>
  );
}
