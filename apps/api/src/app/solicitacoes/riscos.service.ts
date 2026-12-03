import { Injectable } from '@nestjs/common';
import { ApprovalTier } from '@alcadas-core/models';
import { FirestoreService } from '../database/firestore.service';

export const JANELA_FRACIONAMENTO_DIAS = 30;
export const JANELA_DUPLICIDADE_DIAS = 7;
export const TETO_PADRAO_FRACIONAMENTO = 5000.0;

const MS_POR_DIA = 24 * 60 * 60 * 1000;
const REQUESTS_COLLECTION = 'requests';
const APPROVAL_TIERS_COLLECTION = 'approval_tiers';

export interface EntradaAvaliacaoRisco {
  tenantId: string;
  centroCustoId: string;
  categoria: string;
  valor: number;
  fornecedor?: string | null;
  agora?: Date;
  /** Sobrescritas opcionais vindas do nó `RISK_CHECK` do fluxo da categoria. */
  janelaFracionamentoDias?: number;
  verificarFracionamento?: boolean;
  verificarDuplicidade?: boolean;
  tetoReferencia?: number;
}

export interface RegistroSolicitacaoHistorico {
  id?: string;
  tenantId?: string;
  centroCustoId?: string;
  categoria?: string;
  valor?: number;
  fornecedor?: string | null;
  status?: string;
  createdAt?: string;
}

export interface ResultadoAvaliacaoRisco {
  splitSuspected: boolean;
  suspiciousDuplicate: boolean;
  somaJanela30Dias: number;
  tetoReferencia: number;
  solicitacoesNaJanela30d: number;
  duplicataDeId: string | null;
  alertaRisco: string | null;
}

function normalizarTexto(valor: string | null | undefined): string {
  return (valor ?? '').trim().toLowerCase();
}

function arredondarCentavos(valor: number): number {
  return Math.round(valor * 100) / 100;
}

/**
 * Motor Preventivo de Riscos (Jornada 4 — RF05 / RN05 / RF06 / RN06 / US-06 / US-12).
 *
 * - Anti-Fracionamento (janela móvel de 30 dias corridos): soma pedidos no mesmo
 *   `tenantId` + `centroCustoId` + `categoria` (excluindo REJEITADA) com
 *   `createdAt >= agora - 30 dias`. Se a soma ultrapassar o teto do nível inferior
 *   (ex.: R$ 5.000,00 -> R$ 5.000,01 bloqueia), marca `splitSuspected: true`.
 * - Detecção de Duplicidade (janela < 7 dias): correspondência exata de `valor`,
 *   `centroCustoId` e `fornecedor` no mesmo `tenantId` em intervalo estritamente
 *   inferior a 7 dias marca `suspiciousDuplicate: true` (alerta sem bloqueio).
 */
@Injectable()
export class RiscosService {
  constructor(private readonly firestore: FirestoreService) {}

  async avaliar(entrada: EntradaAvaliacaoRisco): Promise<ResultadoAvaliacaoRisco> {
    const agora = entrada.agora ?? new Date();
    const [historico, tetoPadrao] = await Promise.all([
      this.firestore.listTenantCollection<RegistroSolicitacaoHistorico>(
        entrada.tenantId,
        REQUESTS_COLLECTION,
      ),
      typeof entrada.tetoReferencia === 'number' && entrada.tetoReferencia > 0
        ? Promise.resolve(entrada.tetoReferencia)
        : this.obterTetoReferencia(entrada.tenantId, entrada.centroCustoId),
    ]);

    return this.avaliarEmMemoria(entrada, historico, tetoPadrao, agora);
  }

  /**
   * Função pura e determinística (sem I/O) para cálculo de riscos e testes BVA.
   */
  avaliarEmMemoria(
    entrada: EntradaAvaliacaoRisco,
    historico: RegistroSolicitacaoHistorico[],
    tetoReferencia = TETO_PADRAO_FRACIONAMENTO,
    agora = new Date(),
  ): ResultadoAvaliacaoRisco {
    const agoraMs = agora.getTime();
    const janelaDias =
      typeof entrada.janelaFracionamentoDias === 'number' && entrada.janelaFracionamentoDias > 0
        ? entrada.janelaFracionamentoDias
        : JANELA_FRACIONAMENTO_DIAS;
    const verificarSplit = entrada.verificarFracionamento !== false;
    const verificarDup = entrada.verificarDuplicidade !== false;
    const limite30dMs = agoraMs - janelaDias * MS_POR_DIA;
    const limite7dMs = agoraMs - JANELA_DUPLICIDADE_DIAS * MS_POR_DIA;

    const ccAlvo = normalizarTexto(entrada.centroCustoId);
    const catAlvo = normalizarTexto(entrada.categoria);
    const fornAlvo = normalizarTexto(entrada.fornecedor);
    const valorAlvo = arredondarCentavos(entrada.valor);

    let somaAnterior30d = 0;
    let qtdAnterior30d = 0;
    let duplicataDeId: string | null = null;

    for (const item of historico) {
      // Isolamento defensivo de tenant (RNF07)
      if (item.tenantId && item.tenantId !== entrada.tenantId) {
        continue;
      }
      if (item.status === 'REJEITADA') {
        continue;
      }

      const criadoEmMs = item.createdAt ? Date.parse(item.createdAt) : Number.NaN;
      if (Number.isNaN(criadoEmMs) || criadoEmMs > agoraMs) {
        continue;
      }

      const itemCc = normalizarTexto(item.centroCustoId);
      const itemCat = normalizarTexto(item.categoria);
      const itemValor = typeof item.valor === 'number' ? arredondarCentavos(item.valor) : 0;

      // 1. Janela móvel de fracionamento (inclusiva: >= agora - janelaDias)
      if (verificarSplit && criadoEmMs >= limite30dMs && itemCc === ccAlvo && itemCat === catAlvo) {
        somaAnterior30d = arredondarCentavos(somaAnterior30d + itemValor);
        qtdAnterior30d += 1;
      }

      // 2. Janela de duplicidade estritamente inferior a 7 dias (> agora - 7 dias)
      if (
        verificarDup &&
        !duplicataDeId &&
        fornAlvo.length > 0 &&
        criadoEmMs > limite7dMs &&
        itemCc === ccAlvo &&
        itemValor === valorAlvo &&
        normalizarTexto(item.fornecedor) === fornAlvo
      ) {
        duplicataDeId = item.id ?? 'solicitacao-anterior';
      }
    }

    const somaJanela30Dias = arredondarCentavos(somaAnterior30d + valorAlvo);
    // Fracionamento só existe quando há acúmulo (ao menos 1 pedido anterior na janela de 30 dias)
    // e a soma ultrapassa o teto de referência do nível inferior (CA-06.1 / CA-06.2).
    const splitSuspected = qtdAnterior30d > 0 && somaJanela30Dias > tetoReferencia;
    const suspiciousDuplicate = duplicataDeId !== null;

    const alertas: string[] = [];
    if (splitSuspected) {
      alertas.push(
        `Suspeita de fracionamento (RF05): soma acumulada de R$ ${somaJanela30Dias.toFixed(2)} nos últimos ${JANELA_FRACIONAMENTO_DIAS} dias excede o teto de R$ ${tetoReferencia.toFixed(2)}. Escalonado para nível superior.`,
      );
    }
    if (suspiciousDuplicate) {
      alertas.push(
        `Suspeita de duplicidade (RF06): lançamento idêntico (R$ ${valorAlvo.toFixed(2)}, mesmo centro de custo e fornecedor) encontrado nos últimos ${JANELA_DUPLICIDADE_DIAS} dias.`,
      );
    }

    return {
      splitSuspected,
      suspiciousDuplicate,
      somaJanela30Dias,
      tetoReferencia,
      solicitacoesNaJanela30d: qtdAnterior30d + 1,
      duplicataDeId,
      alertaRisco: alertas.length > 0 ? alertas.join(' | ') : null,
    };
  }

  private async obterTetoReferencia(tenantId: string, centroCustoId: string): Promise<number> {
    try {
      const tiers = await this.firestore.listTenantCollection<ApprovalTier>(
        tenantId,
        APPROVAL_TIERS_COLLECTION,
      );
      const tierN2 =
        tiers.find((t) => t.level === 'N2' && t.costCenterId === centroCustoId) ??
        tiers.find((t) => t.level === 'N2' && !t.costCenterId);

      if (tierN2 && typeof tierN2.maxAmount === 'number' && tierN2.maxAmount > 0) {
        return tierN2.maxAmount;
      }
    } catch {
      // Fallback para o teto padrão N2
    }
    return TETO_PADRAO_FRACIONAMENTO;
  }
}
