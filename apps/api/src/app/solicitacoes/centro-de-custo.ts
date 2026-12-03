import { BadRequestException } from '@nestjs/common';
import { FirestoreService } from '../database/firestore.service';

const COST_CENTERS_COLLECTION = 'cost_centers';

/**
 * O centro de custo decide o fluxo, as faixas de alçada e o isolamento do aprovador (RN01).
 * Um ID que não existe no tenant faria o pedido cair nas faixas padrão, longe da regra do
 * centro; por isso vale como campo obrigatório não informado (CA-02.1, alcadas-core#169).
 */
export async function garantirCentroDeCustoAtivo(
  firestore: FirestoreService,
  tenantId: string,
  centroCustoId: unknown,
): Promise<void> {
  if (typeof centroCustoId !== 'string' || centroCustoId.trim() === '') {
    throw new BadRequestException('O campo centroCustoId é obrigatório (CA-02.1).');
  }

  const centro = await firestore.getTenantDocument<{ active?: boolean; isActive?: boolean }>(
    tenantId,
    COST_CENTERS_COLLECTION,
    centroCustoId,
  );
  if (!centro) {
    throw new BadRequestException(
      'O campo centroCustoId não corresponde a um centro de custo desta organização (CA-02.1).',
    );
  }
  // Os seeds e a sincronização de departamentos gravam `active`; o cadastro (US-01) grava `isActive`.
  if (centro.active === false || centro.isActive === false) {
    throw new BadRequestException('O centro de custo informado está inativo (CA-02.1).');
  }
}
