/** Papéis com competência para decidir solicitações (ADR-007). Espelha `PAPEIS_APROVADORES` da API. */
export const PAPEIS_APROVADORES: readonly string[] = [
  'USER_NORMAL',
  'SUPER_USER',
  'APROVADOR_N1',
  'APROVADOR_N2',
  'DIRETOR_CFO',
];

export function podeDecidir(papel: string | undefined): boolean {
  return papel !== undefined && PAPEIS_APROVADORES.includes(papel);
}

const ROTULOS_DOS_PAPEIS: Readonly<Record<string, string>> = {
  SOLICITANTE: 'Solicitante',
  APROVADOR_N1: 'Coordenação',
  APROVADOR_N2: 'Gerência',
  DIRETOR_CFO: 'Diretoria / CFO',
  AUDITOR: 'Auditoria',
  ADMIN: 'Administração',
  SUPER_USER: 'Administração',
  USER_NORMAL: 'Usuário',
  SISTEMA: 'Sistema',
};

/** Nome que a tela mostra para um papel; o código (`APROVADOR_N2`) continua só na API (#180). */
export function rotuloDoPapel(papel: string | null | undefined): string {
  if (!papel) return 'Usuário';
  return ROTULOS_DOS_PAPEIS[papel] ?? papel;
}
