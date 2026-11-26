'use client';

interface TicketCardProps {
  index: number;
  ticket: number[];
  fixedNumbers: number[];
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function TicketCard({ index, ticket, fixedNumbers }: TicketCardProps) {
  const ticketSet = new Set(ticket);
  const fixedSet = new Set(fixedNumbers);
  const even = ticket.filter((n) => n % 2 === 0).length;
  const sum = ticket.reduce((a, b) => a + b, 0);

  return (
    <div
      style={{
        padding: '0.9rem',
        borderRadius: '0.75rem',
        backgroundColor: '#18181b',
        border: '1px solid #27272a',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          marginBottom: '0.6rem',
          fontSize: '0.8rem',
        }}
      >
        <strong style={{ color: '#4ade80' }}>Cartão #{pad2(index + 1)}</strong>
        <span style={{ color: '#a1a1aa' }}>
          {15 - even}I / {even}P • Soma {sum}
        </span>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(5, 1fr)',
          gap: '0.35rem',
        }}
      >
        {Array.from({ length: 25 }, (_, i) => i + 1).map((num) => {
          const isSelected = ticketSet.has(num);
          const isFixed = fixedSet.has(num);

          return (
            <div
              key={num}
              style={{
                textAlign: 'center',
                padding: '0.4rem 0',
                borderRadius: '0.4rem',
                fontSize: '0.85rem',
                fontWeight: isSelected ? 800 : 400,
                backgroundColor: isFixed
                  ? '#ca8a04'
                  : isSelected
                  ? '#16a34a'
                  : '#09090b',
                color: isSelected ? '#ffffff' : '#52525b',
                border: isFixed
                  ? '1px solid #fef08a'
                  : isSelected
                  ? '1px solid #4ade80'
                  : '1px solid #1f1f23',
              }}
            >
              {pad2(num)}
            </div>
          );
        })}
      </div>
    </div>
  );
}
