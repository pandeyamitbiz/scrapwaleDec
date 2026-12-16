import { useQuery } from '@tanstack/react-query';
import { repo } from '../data/repo';
import { rupees, when } from '../format';
import { Modal } from '../components/ui';

/** Every change to one price: when, who, old to new, and where it came from. */
export function HistoryDialog({ priceKeyStr, title, onClose }: { priceKeyStr: string; title: string; onClose(): void }) {
  const { data, error, isLoading } = useQuery({ queryKey: ['priceHistory', priceKeyStr], queryFn: () => repo.catalog.priceHistory(priceKeyStr) });
  return (
    <Modal title={`Price history: ${title}`} onClose={onClose}>
      {error && <div className="banner err" role="alert">{(error as Error).message}</div>}
      {isLoading && <div className="muted">Loading...</div>}
      {data && data.length === 0 && <div className="muted">No changes recorded yet. This price has not been edited since history started.</div>}
      {data && data.length > 0 && (
        <div className="tablewrap" style={{ maxHeight: 320, overflow: 'auto' }}>
          <table>
            <thead><tr><th>When</th><th>Who</th><th className="right">Change</th><th>How</th></tr></thead>
            <tbody>{data.map((h, i) => (
              <tr key={i}>
                <td>{when(h.at)}</td><td className="small">{h.by}</td>
                <td className="right">{h.fromPaise === undefined ? 'set to' : `${rupees(h.fromPaise)} to`} <strong>{rupees(h.toPaise)}</strong></td>
                <td className="small">{h.how}{h.note ? <div className="muted">{h.note}</div> : null}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <div className="actions"><button className="btn" onClick={onClose}>Close</button></div>
    </Modal>
  );
}
