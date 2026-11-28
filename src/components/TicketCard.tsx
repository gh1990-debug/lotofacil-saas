'use client';

interface TicketCardProps {
  index: number;
  ticket: number[];
  fixedNumbers: number[];
  isMirrorCard?: boolean;
  onRemove?: () => void;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function TicketCard({
  index,
  ticket,
  fixedNumbers,
  isMirrorCard = false,
  onRemove,
}: TicketCardProps) {
  const fixedSet = new Set(fixedNumbers);
  const oddCount = ticket.filter((n) => n % 2 !== 0).length;
  const evenCount = ticket.length - oddCount;
  const sum = ticket.reduce((acc, n) => acc + n, 0);

  return (
    <div
      style={{
        padding: '0.85rem',
        borderRadius: '0.75rem',
        backgroundColor: '#120d18',
        border: isMirrorCard ? '1.5px solid #0284c7' : '1px solid #3b1747',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.55rem',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: '0.75rem',
          gap: '0.35rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
          <strong style={{ color: '#e879f9' }}>
            Cartão #{pad2(index + 1)} ({ticket.length} dez.)
          </strong>
          {isMirrorCard && (
            <span
              style={{
                backgroundColor: '#e0f2fe',
                border: '1px solid #38bdf8',
                color: '#0369a1',
                fontSize: '0.64rem',
                fontWeight: 800,
                padding: '0.1rem 0.4rem',
                borderRadius: '999px',
              }}
            >
              🪞 Espelho ei
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
          <span style={{ color: '#a1a1aa' }}>
            {oddCount}I/{evenCount}P • Soma {sum}
          </span>
          {onRemove && (
            <button
              type="button"
              onClick={onRemove}
              title="Descartar este cartão"
              style={{
                background: 'none',
                border: '1px solid #52525b',
                borderRadius: '0.35rem',
                padding: '0.15rem 0.45rem',
                color: '#fca5a5',
                fontSize: '0.7rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              ✕ Excluir
            </button>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.32rem' }}>
        {ticket.map((num) => {
          const isFixed = fixedSet.has(num);
          return (
            <span
              key={num}
              style={{
                width: '2rem',
                height: '2rem',
                borderRadius: '999px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '0.78rem',
                fontWeight: 800,
                backgroundColor: isFixed ? '#930089' : '#1e1b4b',
                border: isFixed ? '1.5px solid #f0abfc' : '1px solid #4c1d95',
                color: '#fff',
              }}
            >
              {pad2(num)}
            </span>
          );
        })}
      </div>
    </div>
  );
}
