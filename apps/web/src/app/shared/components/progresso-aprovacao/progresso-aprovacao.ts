import type { ApprovalStep, RequestStatus, StepSignature, WorkflowDestination } from '../../../features/requests/requests.models';

/** Como cada etapa aparece no progresso das aprovações (#198). */
export type EstadoDaEtapa = 'concluida' | 'atual' | 'ajuste' | 'rejeitada' | 'pendente';

export interface EtapaDoProgresso {
  chave: string;
  titulo: string;
  /** Número da aprovação (1, 2, 3…). A Submissão é o ponto de partida e não tem número. */
  numero: number | null;
  papel: string;
  estado: EstadoDaEtapa;
  rotuloDoEstado: string;
  /** Etapa em que o pedido está agora (recebe `aria-current="step"`). */
  atual: boolean;
  responsavelNome?: string;
  dataHora?: string;
  comentario?: string;
  assinatura?: StepSignature;
}

export interface ProgressoDaAprovacao {
  etapas: EtapaDoProgresso[];
  /** Aprovação em que o pedido está (1 a `totalAprovacoes`). */
  aprovacaoAtual: number;
  totalAprovacoes: number;
  /** Ex.: "Aprovação 1 de 3", "3 de 3 aprovações concluídas", "Rejeitado na aprovação 2 de 3". */
  resumo: string;
  encerrado: boolean;
}

const ESTADOS: Record<ApprovalStep['status'], { estado: EstadoDaEtapa; rotulo: string }> = {
  CONCLUIDA: { estado: 'concluida', rotulo: 'Concluído' },
  EM_ANALISE: { estado: 'atual', rotulo: 'Em análise' },
  AJUSTE: { estado: 'ajuste', rotulo: 'Aguardando ajuste' },
  REJEITADA: { estado: 'rejeitada', rotulo: 'Rejeitado' },
  PENDENTE: { estado: 'pendente', rotulo: 'Pendente' },
};

function ehSubmissao(etapa: ApprovalStep, indice: number): boolean {
  return indice === 0 && /^submiss/i.test(etapa.nome);
}

/**
 * Monta o progresso a partir das etapas que a tela já tem (`fluxoDaAlcada`). A Submissão vira o
 * ponto de partida, e só as aprovações entram na contagem: "Etapa 2 de 4" num fluxo de
 * 3 aprovações passa a ser "Aprovação 1 de 3" (#198).
 */
export function montarProgresso(
  fluxo: Pick<WorkflowDestination, 'etapas'>,
  status: RequestStatus,
): ProgressoDaAprovacao {
  const etapas = fluxo.etapas ?? [];
  let numero = 0;
  const convertidas: EtapaDoProgresso[] = etapas.map((etapa, indice) => {
    const submissao = ehSubmissao(etapa, indice);
    const { estado, rotulo } = ESTADOS[etapa.status] ?? ESTADOS.PENDENTE;
    return {
      chave: `${indice}-${etapa.numero}`,
      titulo: submissao ? 'Envio do pedido' : etapa.nome.replace(/^Aprovação:\s*/, ''),
      numero: submissao ? null : ++numero,
      papel: etapa.papel,
      estado,
      rotuloDoEstado: submissao ? 'Enviado' : rotulo,
      atual: false,
      responsavelNome: etapa.responsavelNome,
      dataHora: etapa.dataHora,
      comentario: etapa.comentario,
      assinatura: etapa.assinatura,
    };
  });

  const aprovacoes = convertidas.filter((e) => e.numero !== null);
  const total = aprovacoes.length;
  const emAndamento = aprovacoes.find((e) => e.estado !== 'concluida');
  const encerrado = status === 'APROVADA' || status === 'REJEITADA';
  if (emAndamento && status !== 'APROVADA') emAndamento.atual = true;

  const aprovacaoAtual = emAndamento?.numero ?? total;
  const resumo =
    total === 0
      ? 'Sem aprovações previstas'
      : status === 'APROVADA'
        ? `${total} de ${total} ${total === 1 ? 'aprovação concluída' : 'aprovações concluídas'}`
        : status === 'REJEITADA'
          ? `Rejeitado na aprovação ${aprovacaoAtual} de ${total}`
          : `Aprovação ${aprovacaoAtual} de ${total}`;

  return { etapas: convertidas, aprovacaoAtual, totalAprovacoes: total, resumo, encerrado };
}

/** Há quanto tempo o pedido está parado na etapa atual, em linguagem simples (#198). */
export function tempoParado(desdeIso: string | null | undefined, agora: Date = new Date()): string | null {
  if (!desdeIso) return null;
  const desde = new Date(desdeIso);
  if (Number.isNaN(desde.getTime())) return null;
  const horas = Math.floor((agora.getTime() - desde.getTime()) / 3_600_000);
  if (horas < 0) return null;
  if (horas < 1) return 'há menos de 1 hora';
  if (horas < 24) return `há ${horas} ${horas === 1 ? 'hora' : 'horas'}`;
  const dias = Math.floor(horas / 24);
  return `há ${dias} ${dias === 1 ? 'dia' : 'dias'}`;
}
