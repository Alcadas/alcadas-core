export type VarianteStatus = 'primary' | 'success' | 'warning' | 'danger' | 'neutral' | 'info';

const STATUS = new Map<string, readonly [string, VarianteStatus]>([
  ['PENDENTE', ['Pendente', 'warning']],
  ['EM_AJUSTE', ['Em ajuste', 'info']],
  ['APROVADA', ['Aprovada', 'success']],
  ['REJEITADA', ['Rejeitada', 'danger']],
  ['ATIVO', ['Ativo', 'success']],
  ['FERIAS', ['Férias', 'info']],
  ['INATIVO', ['Inativo', 'neutral']],
  ['SUSPENSO', ['Suspenso', 'danger']],
]);

/** Retorna o rótulo público de um código de status. */
export function rotuloDoStatus(status: string): string {
  return STATUS.get(status)?.[0] ?? 'Outro';
}

/** Retorna a variante visual de um código de status. */
export function varianteDoStatus(status: string): VarianteStatus {
  return STATUS.get(status)?.[1] ?? 'neutral';
}
