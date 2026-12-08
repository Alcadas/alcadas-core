import type { EloAuditoriaDto } from '@alcadas-core/models';
import type { RiscoEtapa } from '../../shared/components/alerta-risco/alerta-risco.component';
import type { EstadoEtapa, EtapaExecucao, LogEtapa } from '../../shared/components/timeline-execucao/timeline-execucao.component';
import { etapasDaTrilha } from './requests.mapper';
import type { ApprovalStep, ApprovalStepStatus, RequestItem, WorkflowDestination } from './requests.models';

const estados: Record<ApprovalStepStatus, EstadoEtapa> = {
  CONCLUIDA: 'sucesso', EM_ANALISE: 'em_execucao', PENDENTE: 'pendente', REJEITADA: 'falha', AJUSTE: 'falha',
};

function etapaDePasso(passo: ApprovalStep, prefixo: string): EtapaExecucao {
  return {
    id: prefixo + passo.numero,
    ordem: passo.numero,
    nome: passo.nome,
    responsavel: passo.responsavelNome ?? passo.papel,
    estado: estados[passo.status],
    logs: passo.dataHora || passo.comentario || passo.assinatura ? [{
      timestampUtc: passo.dataHora ?? '',
      mensagem: passo.comentario ?? passo.nome,
      autor: passo.responsavelNome,
      hash: passo.assinatura?.hashSha256,
    }] : [],
  };
}

export function etapasDeFluxo(fluxo: WorkflowDestination): EtapaExecucao[] {
  return fluxo.etapas.map((passo) => etapaDePasso(passo, 'etapa-'));
}

export function riscoDeSolicitacao(request: RequestItem): RiscoEtapa | null {
  if (!request.alertaRisco && !request.splitSuspected && !request.suspiciousDuplicate) return null;
  const tipo = request.splitSuspected ? 'FRACIONAMENTO' : request.suspiciousDuplicate ? 'DUPLICIDADE' : 'OUTRO';
  const mensagem = request.alertaRisco || (request.splitSuspected
    ? 'Possível fracionamento de despesas.'
    : request.suspiciousDuplicate ? 'Possível solicitação duplicada.' : 'Confira o alerta desta solicitação.');
  const detalhe = request.somaJanela30Dias
    ? 'Total em 30 dias: ' + new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(request.somaJanela30Dias)
    : undefined;
  return { tipo, mensagem, detalhe, severidade: request.splitSuspected ? 'danger' : 'warning' };
}

export function etapasDaSolicitacao(request: RequestItem): EtapaExecucao[] {
  const risco = riscoDeSolicitacao(request);
  const etapas = etapasDeFluxo(request.fluxoDestinado);
  const indicada = request.fluxoDestinado.etapaAtualNumero ?? request.etapaAtual;
  const etapaIndicada = etapas.find((etapa) => etapa.ordem === indicada);
  const atual = etapaIndicada?.estado === 'sucesso'
    ? etapas.find((etapa) => etapa.ordem > etapaIndicada.ordem && etapa.estado !== 'sucesso')?.ordem ?? indicada
    : indicada;
  return etapas.map((etapa) => (
    risco && etapa.ordem === atual ? { ...etapa, risco } : etapa
  ));
}

export function logsDeTrilha(elos: readonly EloAuditoriaDto[]): LogEtapa[] {
  const ordenados = [...elos].sort((a, b) => a.sequencia - b.sequencia);
  return etapasDaTrilha(ordenados).map((passo, indice) => ({
    timestampUtc: ordenados[indice].timestampUtc,
    mensagem: passo.comentario ? passo.nome + ' · ' + passo.comentario : passo.nome,
    autor: passo.responsavelNome,
    hash: ordenados[indice].hashAtual,
  }));
}

export function eventosDeTrilha(elos: readonly EloAuditoriaDto[]): EtapaExecucao[] {
  const logs = logsDeTrilha(elos);
  return etapasDaTrilha(elos).map((passo, indice) => ({
    ...etapaDePasso(passo, 'evento-'),
    logs: [logs[indice]],
  }));
}
