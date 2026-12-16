'use client';

import { useState } from 'react';
import { APP_VERSION, SUPPORT_CONTACTS } from '@/lib/config/plans';

interface LegalModalProps {
  isOpen: boolean;
  initialTab?: 'terms' | 'privacy' | 'responsible';
  onClose: () => void;
}

export function LegalModal({
  isOpen,
  initialTab = 'terms',
  onClose,
}: LegalModalProps) {
  const [activeTab, setActiveTab] = useState<'terms' | 'privacy' | 'responsible'>(
    initialTab
  );

  if (!isOpen) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0,0,0,0.88)',
        zIndex: 60,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '480px',
          backgroundColor: '#120d18',
          border: '1.5px solid #930089',
          borderRadius: '1rem',
          padding: '1.2rem',
          maxHeight: '85vh',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <strong style={{ fontSize: '0.98rem', color: '#f0abfc' }}>
            ⚖️ Informações Legais & Transparência ({APP_VERSION})
          </strong>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              color: '#a1a1aa',
              fontSize: '1.1rem',
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr 1fr',
            gap: '0.35rem',
            backgroundColor: '#09060d',
            padding: '0.3rem',
            borderRadius: '0.55rem',
          }}
        >
          <button
            type="button"
            onClick={() => setActiveTab('terms')}
            style={{
              padding: '0.45rem 0.25rem',
              borderRadius: '0.4rem',
              border: 'none',
              fontSize: '0.72rem',
              fontWeight: 700,
              cursor: 'pointer',
              backgroundColor: activeTab === 'terms' ? '#930089' : 'transparent',
              color: activeTab === 'terms' ? '#fff' : '#a1a1aa',
            }}
          >
            Termos de Uso
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('responsible')}
            style={{
              padding: '0.45rem 0.25rem',
              borderRadius: '0.4rem',
              border: 'none',
              fontSize: '0.72rem',
              fontWeight: 700,
              cursor: 'pointer',
              backgroundColor:
                activeTab === 'responsible' ? '#930089' : 'transparent',
              color: activeTab === 'responsible' ? '#fff' : '#a1a1aa',
            }}
          >
            Jogo Responsável
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('privacy')}
            style={{
              padding: '0.45rem 0.25rem',
              borderRadius: '0.4rem',
              border: 'none',
              fontSize: '0.72rem',
              fontWeight: 700,
              cursor: 'pointer',
              backgroundColor:
                activeTab === 'privacy' ? '#930089' : 'transparent',
              color: activeTab === 'privacy' ? '#fff' : '#a1a1aa',
            }}
          >
            Privacidade
          </button>
        </div>

        <div
          style={{
            fontSize: '0.78rem',
            color: '#d4d4d8',
            lineHeight: 1.55,
            display: 'flex',
            flexDirection: 'column',
            gap: '0.6rem',
            backgroundColor: '#09060d',
            padding: '0.9rem',
            borderRadius: '0.65rem',
            border: '1px solid #2e1538',
          }}
        >
          {activeTab === 'terms' && (
            <>
              <strong style={{ color: '#f0abfc' }}>1. Natureza do Serviço</strong>
              <p style={{ margin: 0 }}>
                O <strong>LOTO ENGINE ({APP_VERSION})</strong> é uma plataforma independente de análise estatística, combinatória e gestão de banca (Livro-Caixa). Não possuímos qualquer vínculo, patrocínio ou afiliação com a Caixa Econômica Federal ou casas lotéricas.
              </p>
              <strong style={{ color: '#f0abfc' }}>2. Ausência de Garantia de Premiação</strong>
              <p style={{ margin: 0 }}>
                Loterias são modalidades baseadas em sorteios oficiais aleatórios. Nossos algoritmos aplicam filtros matemáticos e históricos para otimizar combinações, mas <strong>não garantem lucros ou acertos futuros</strong>.
              </p>
              <strong style={{ color: '#f0abfc' }}>3. Assinatura & Uso Pessoal</strong>
              <p style={{ margin: 0 }}>
                O acesso é pessoal e intransferível, liberado conforme o plano contratado (Semanal, Mensal, Trimestral ou Trimestral Pro). O registro efetivo das apostas oficiais deve ser feito pelo próprio usuário nos canais autorizados.
              </p>
            </>
          )}

          {activeTab === 'responsible' && (
            <>
              <strong style={{ color: '#fbbf24' }}>🔞 Proibido para Menores de 18 Anos</strong>
              <p style={{ margin: 0 }}>
                O uso desta ferramenta e a realização de apostas oficiais são estritamente destinados a pessoas maiores de 18 anos.
              </p>
              <strong style={{ color: '#f0abfc' }}>🛡️ Prática Consciente</strong>
              <p style={{ margin: 0 }}>
                Encare as loterias exclusivamente como entretenimento. Nunca utilize recursos destinados a despesas essenciais (moradia, alimentação, saúde ou família) para realizar apostas.
              </p>
              <strong style={{ color: '#f0abfc' }}>📊 Gestão de Banca</strong>
              <p style={{ margin: 0 }}>
                Utilize o <strong>Livro-Caixa</strong> do LOTO ENGINE para definir um orçamento mensal máximo e acompanhar seu saldo líquido com disciplina.
              </p>
            </>
          )}

          {activeTab === 'privacy' && (
            <>
              <strong style={{ color: '#f0abfc' }}>🔒 Proteção de Dados (LGPD)</strong>
              <p style={{ margin: 0 }}>
                Coletamos apenas seu nome, e-mail e histórico de simulações dentro da plataforma para autenticação e funcionamento do Livro-Caixa.
              </p>
              <strong style={{ color: '#f0abfc' }}>💳 Segurança Financeira</strong>
              <p style={{ margin: 0 }}>
                Não armazenamos dados de cartão de crédito em nossos servidores. Todos os pagamentos via Pix ou Cartão são processados diretamente em ambiente criptografado pelo <strong>Mercado Pago</strong>.
              </p>
              <p style={{ margin: 0, color: '#a1a1aa' }}>
                Solicitações de suporte ou exclusão de conta: <strong>{SUPPORT_CONTACTS.supportEmail}</strong>.
              </p>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          style={{
            width: '100%',
            padding: '0.7rem',
            borderRadius: '0.55rem',
            border: 'none',
            backgroundColor: '#930089',
            color: '#fff',
            fontSize: '0.82rem',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          Li e Compreendi
        </button>
      </div>
    </div>
  );
}
