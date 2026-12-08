import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { APP_CONFIG } from '../../../core/config/app-config';
import { lerClaimsDoJwt } from '../../../core/auth/jwt';
import { ApprovalHistorySummary, UserProfile } from '../models/user-profile.model';
import {
  ApiKeyItem,
  DepartmentMemberView,
  DepartmentMembersQuery,
  EmployeeRoleType,
  IntegrationConnector,
  OrganizationData,
  OrganizationDepartment,
  OrganizationEmployee,
  OrganizationPolicies,
  PaginatedDepartmentMembers,
  SaasClientTenant,
  SaasPlanType,
  SaasTenantStatus,
  TenantProfession,
} from '../models/organization.model';

const STORAGE_KEY_TENANTS = 'alcadas.saas.tenants.v2';
const STORAGE_KEY_SESSION = 'alcadas.sessao';
const STORAGE_KEY_PROFILE_EDITS = 'alcadas.perfil.edicoes.v1';
const STORAGE_KEY_SIGNED_APPROVALS = 'alcadas.perfil.deliberacoes.v1';
/** Quantas deliberações assinadas ficam guardadas por conta em "Minha alçada". */
export const LIMITE_DELIBERACOES_NO_HISTORICO = 20;

/** Campos que a própria pessoa edita em "Meus dados" e que precisam sobreviver ao recarregar. */
const CAMPOS_EDITAVEIS_PERFIL = [
  'displayName',
  'fullName',
  'cpf',
  'bio',
  'email',
  'phone',
  'location',
  'timezone',
  'signatureStyle',
  'savedSignatureDataUrl',
  'avatarColor',
] as const satisfies readonly (keyof UserProfile)[];

type EdicoesPerfil = Partial<Pick<UserProfile, (typeof CAMPOS_EDITAVEIS_PERFIL)[number]>>;

function lerEdicoesPerfilSalvas(): Record<string, EdicoesPerfil> {
  try {
    const bruto = localStorage.getItem(STORAGE_KEY_PROFILE_EDITS);
    const parsed: unknown = bruto ? JSON.parse(bruto) : null;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, EdicoesPerfil>) : {};
  } catch {
    return {};
  }
}

function lerDeliberacoesSalvas(): Record<string, ApprovalHistorySummary[]> {
  try {
    const bruto = localStorage.getItem(STORAGE_KEY_SIGNED_APPROVALS);
    const parsed: unknown = bruto ? JSON.parse(bruto) : null;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, ApprovalHistorySummary[]>) : {};
  } catch {
    return {};
  }
}

function salvarDeliberacoes(loginEmail: string, itens: ApprovalHistorySummary[]): void {
  try {
    const todas = lerDeliberacoesSalvas();
    todas[loginEmail] = itens;
    localStorage.setItem(STORAGE_KEY_SIGNED_APPROVALS, JSON.stringify(todas));
  } catch {
    // Ignora se localStorage estiver bloqueado
  }
}

function salvarEdicoesPerfil(loginEmail: string, edicoes: EdicoesPerfil): void {
  try {
    const todas = lerEdicoesPerfilSalvas();
    todas[loginEmail] = { ...todas[loginEmail], ...edicoes };
    localStorage.setItem(STORAGE_KEY_PROFILE_EDITS, JSON.stringify(todas));
  } catch {
    // Ignora se localStorage estiver bloqueado
  }
}

export const TODAS_FUNCIONALIDADES_SISTEMA: string[] = [
  'dashboard',
  'minhas_aprovacoes',
  'solicitacoes',
  'meus_fluxos',
  'minhas_regras',
  'trilha',
  'motor_riscos',
  'delegacoes',
  'organizacao',
];

export function criarProfissoesPadrao(): TenantProfession[] {
  return [
    {
      id: 1,
      nome: 'Diretor',
      systemRole: 'DIRETOR_CFO',
      funcionalidades: [
        'dashboard',
        'minhas_aprovacoes',
        'meus_fluxos',
        'minhas_regras',
        'trilha',
        'motor_riscos',
        'delegacoes',
        'organizacao',
      ],
    },
    {
      id: 2,
      nome: 'Engenheiro',
      systemRole: 'SOLICITANTE',
      funcionalidades: ['solicitacoes'],
    },
    {
      id: 3,
      nome: 'Administrador',
      systemRole: 'ADMIN',
      funcionalidades: [
        'dashboard',
        'minhas_aprovacoes',
        'solicitacoes',
        'meus_fluxos',
        'minhas_regras',
        'delegacoes',
        'organizacao',
      ],
    },
    {
      id: 4,
      nome: 'Auditor',
      systemRole: 'AUDITOR',
      funcionalidades: ['dashboard', 'trilha', 'motor_riscos'],
    },
    {
      id: 5,
      nome: 'Gerente Aprovador',
      systemRole: 'APROVADOR_N2',
      funcionalidades: ['dashboard', 'minhas_aprovacoes', 'meus_fluxos'],
    },
  ];
}

export function mapearRoleParaProfissaoId(
  role: EmployeeRoleType,
  profissoes: TenantProfession[],
): number {
  const mapaNome: Record<EmployeeRoleType, string[]> = {
    DIRETOR: ['diretor', 'cfo'],
    CFO: ['diretor', 'cfo'],
    ADMINISTRADOR: ['administrador', 'admin'],
    GERENTE: ['gerente', 'aprovador', 'diretor'],
    ANALISTA: ['gerente', 'engenheiro', 'analista'],
    SOLICITANTE: ['engenheiro', 'solicitante'],
    AUDITOR: ['auditor'],
  };
  const candidatos = mapaNome[role] ?? ['engenheiro'];
  for (const termo of candidatos) {
    const achada = profissoes.find((p) => p.nome.toLowerCase().includes(termo));
    if (achada) return achada.id;
  }
  return profissoes[0]?.id ?? 1;
}

export function mapearProfissaoParaRole(nomeProfissao: string): EmployeeRoleType {
  const n = nomeProfissao.toLowerCase();
  if (n.includes('diretor')) return 'DIRETOR';
  if (n.includes('cfo')) return 'CFO';
  if (n.includes('admin')) return 'ADMINISTRADOR';
  if (n.includes('gerente') || n.includes('coordenador')) return 'GERENTE';
  if (n.includes('auditor') || n.includes('compliance')) return 'AUDITOR';
  if (n.includes('analista')) return 'ANALISTA';
  return 'SOLICITANTE';
}

export function mapearRoleParaClaimBackend(
  role: EmployeeRoleType,
): 'ADMIN' | 'DIRETOR_CFO' | 'APROVADOR_N2' | 'APROVADOR_N1' | 'SOLICITANTE' | 'AUDITOR' {
  switch (role) {
    case 'DIRETOR':
    case 'CFO':
      return 'DIRETOR_CFO';
    case 'ADMINISTRADOR':
      return 'ADMIN';
    case 'GERENTE':
      return 'APROVADOR_N2';
    case 'ANALISTA':
      return 'APROVADOR_N1';
    case 'AUDITOR':
      return 'AUDITOR';
    default:
      return 'SOLICITANTE';
  }
}

/**
 * Reconcilia divergências entre o papel oficial do funcionário (role, definido na área de Funcionários)
 * e o vínculo legado de profissão (profissaoId, antes editável na tela de Delegações).
 * Regra de prevalência (#114 / RF01 / RF04): o papel configurado na área de Funcionários (employee.role)
 * é a fonte única da verdade e prevalece sobre qualquer profissaoId divergente.
 */
export function reconciliarCargoUnicoFuncionario(
  employee: OrganizationEmployee,
  profissoes: TenantProfession[],
): OrganizationEmployee {
  const profissaoCanonicaId = mapearRoleParaProfissaoId(employee.role, profissoes);
  if (employee.profissaoId === profissaoCanonicaId) {
    return employee;
  }
  return {
    ...employee,
    profissaoId: profissaoCanonicaId,
  };
}

/**
 * Valida conflito de Segregação de Funções (SoD - RN03 / RN12 / RF04) nas permissões de um papel/profissão.
 * Retorna a mensagem de erro de conflito SoD ou null quando a configuração é compatível.
 */
export function validarConflitoSodProfissao(
  funcionalidades: string[],
  papelOuSystemRole?: string,
): string | null {
  const normalizado = (papelOuSystemRole || '').toUpperCase();
  const isAdmin = normalizado === 'ADMIN' || normalizado === 'ADMINISTRADOR' || normalizado === 'SUPER_USER';
  if (isAdmin) {
    return null;
  }

  const temSolicitacoes = funcionalidades.includes('solicitacoes');
  const temAprovacoes = funcionalidades.includes('minhas_aprovacoes');

  if (temSolicitacoes && temAprovacoes) {
    return 'Conflito de Segregação de Funções (SoD): um mesmo papel não pode acumular emissão de solicitações e deliberação de aprovações.';
  }

  if (normalizado === 'AUDITOR' && (temSolicitacoes || temAprovacoes)) {
    return 'Conflito de Segregação de Funções (SoD): o papel de Auditor não pode emitir solicitações nem deliberar aprovações.';
  }

  if (normalizado === 'SOLICITANTE' && temAprovacoes) {
    return 'Conflito de Segregação de Funções (SoD): o papel de Solicitante não pode receber permissão de aprovação.';
  }

  const papeisAprovadores = ['DIRETOR_CFO', 'DIRETOR', 'CFO', 'APROVADOR_N2', 'GERENTE', 'APROVADOR_N1', 'ANALISTA'];
  if (papeisAprovadores.includes(normalizado) && temSolicitacoes) {
    return 'Conflito de Segregação de Funções (SoD): papéis aprovadores não podem receber permissão de emissão de solicitações.';
  }

  return null;
}

/**
 * Valida conflito de papéis (SoD - RF04 / RN12) em delegação de competência entre dois funcionários,
 * utilizando exclusivamente o papel único (role) definido na área de Funcionários.
 */
export function validarConflitoPapelDelegacao(
  delegante: Pick<OrganizationEmployee, 'id' | 'email' | 'role'>,
  delegado: Pick<OrganizationEmployee, 'id' | 'email' | 'role'>,
): { valido: boolean; motivo?: string } {
  const mesmoId = Boolean(delegante.id && delegado.id && delegante.id === delegado.id);
  const mesmoEmail =
    delegante.email.trim().toLowerCase() === delegado.email.trim().toLowerCase();
  if (mesmoId || mesmoEmail) {
    return {
      valido: false,
      motivo: 'Conflito de SoD: um funcionário não pode delegar alçada para si mesmo.',
    };
  }

  const papeisSemAlcadaAprovacao: EmployeeRoleType[] = ['SOLICITANTE', 'AUDITOR'];
  if (papeisSemAlcadaAprovacao.includes(delegante.role)) {
    return {
      valido: false,
      motivo:
        'Conflito de papéis (SoD): o delegante não possui papel de aprovação ativo na área de Funcionários.',
    };
  }

  if (papeisSemAlcadaAprovacao.includes(delegado.role)) {
    return {
      valido: false,
      motivo:
        'Conflito de papéis (SoD): não é permitido delegar alçada de aprovação para funcionário com papel de Solicitante ou Auditor.',
    };
  }

  return { valido: true };
}

/**
 * Retorna a lista de funcionalidades padrão por papel (RBAC / Segregação de Funções - SoD - RN03).
 * Princípio do Menor Privilégio: usuários desconhecidos ou novos recebem apenas acesso de Solicitante.
 */
export function obterFuncionalidadesPadraoPorRole(role?: string): string[] {
  const normalizada = (role || '').toUpperCase();
  switch (normalizada) {
    case 'SUPER_USER':
      return [...TODAS_FUNCIONALIDADES_SISTEMA, 'clientes'];
    case 'ADMIN':
    case 'ADMINISTRADOR':
      return [
        'dashboard',
        'minhas_aprovacoes',
        'solicitacoes',
        'meus_fluxos',
        'minhas_regras',
        'delegacoes',
        'organizacao',
      ];
    case 'DIRETOR_CFO':
    case 'DIRETOR':
    case 'CFO':
      // SoD (RN03): Diretor/CFO delibera alçadas e administra regras, sem emitir solicitações ordinárias
      return [
        'dashboard',
        'minhas_aprovacoes',
        'meus_fluxos',
        'minhas_regras',
        'trilha',
        'motor_riscos',
        'delegacoes',
        'organizacao',
      ];
    case 'APROVADOR_N2':
    case 'GERENTE':
      // Gerente delibera alçadas de segundo nível e acompanha fluxos, sem editar regras corporativas nem emitir pedidos (SoD)
      return ['dashboard', 'minhas_aprovacoes', 'meus_fluxos'];
    case 'APROVADOR_N1':
    case 'COORDENADOR':
      return ['dashboard', 'minhas_aprovacoes'];
    case 'ANALISTA':
      return ['dashboard', 'minhas_aprovacoes'];
    case 'AUDITOR':
      return ['dashboard', 'trilha', 'motor_riscos'];
    case 'SOLICITANTE':
    default:
      // Princípio do Menor Privilégio: emissão de solicitações e dashboard operacional
      return ['dashboard', 'solicitacoes'];
  }
}

export function mapearRoleParaCargoPadrao(role?: string): string {
  const normalizada = (role || '').toUpperCase();
  switch (normalizada) {
    case 'SUPER_USER':
      return 'Desenvolvedor (Super Admin)';
    case 'ADMIN':
    case 'ADMINISTRADOR':
      return 'Administrador da Empresa';
    case 'DIRETOR_CFO':
    case 'DIRETOR':
      return 'Diretor de Operações';
    case 'CFO':
      return 'Diretor Financeiro (CFO)';
    case 'APROVADOR_N2':
    case 'GERENTE':
      return 'Gerente Departamental';
    case 'APROVADOR_N1':
    case 'COORDENADOR':
      return 'Coordenador';
    case 'ANALISTA':
      return 'Analista';
    case 'AUDITOR':
      return 'Auditor de Riscos & Compliance';
    case 'SOLICITANTE':
    default:
      return 'Analista de Operações';
  }
}

export function mapearRoleParaLimitePadrao(role?: string): number {
  const normalizada = (role || '').toUpperCase();
  switch (normalizada) {
    case 'SUPER_USER':
      return 9999999;
    case 'CFO':
      return 1000000;
    case 'DIRETOR_CFO':
    case 'DIRETOR':
      return 200000;
    case 'APROVADOR_N2':
    case 'GERENTE':
      return 75000;
    case 'APROVADOR_N1':
    case 'COORDENADOR':
    case 'ANALISTA':
      return 15000;
    case 'AUDITOR':
    case 'SOLICITANTE':
    default:
      return 0;
  }
}

function criarTenantsIniciais(): SaasClientTenant[] {
  const startopOrg: OrganizationData = {
    cnpj: '11.222.333/0001-81',
    legalName: 'Startop Sistemas & Governança Corporativa LTDA',
    tradeName: 'Startop Enterprise',
    stateRegistration: '07.482.910/001-45',
    taxRegime: 'Lucro Real',
    corporateEmail: 'governanca@startop.com.br',
    corporatePhone: '+55 (61) 3321-8900',
    website: 'https://startop.com.br',
    address: {
      zip: '70070-120',
      street: 'SBS Quadra 2 Bloco E Edifício Prime Business',
      number: '206',
      complement: 'Andar 14 · Conjuntos 1401 a 1408',
      district: 'Asa Sul',
      city: 'Brasília',
      state: 'DF',
    },
    departments: [
      {
        id: 'dep-fin',
        code: 'FIN',
        name: 'Controladoria & Finanças',
        costCenter: 'CC-101',
        monthlyBudget: 450000,
        managerName: 'Julia Campos Santana',
        color: '#f59e0b',
        units: ['Matriz Corporativa SP'],
      },
      {
        id: 'dep-ti',
        code: 'TI',
        name: 'Tecnologia & Infraestrutura',
        costCenter: 'CC-305',
        monthlyBudget: 320000,
        managerName: 'Rafael Costa Mendes',
        color: '#644ef3',
        units: ['Matriz Corporativa SP', 'Filial Curitiba'],
      },
      {
        id: 'dep-eng',
        code: 'ENG',
        name: 'Engenharia & Obras',
        costCenter: 'CC-204',
        monthlyBudget: 680000,
        managerName: 'Carlos Eduardo Lima',
        color: '#10b981',
        units: ['Matriz Corporativa SP', 'Filial Rio de Janeiro'],
      },
      {
        id: 'dep-op',
        code: 'OPE',
        name: 'Operações & Logística',
        costCenter: 'CC-402',
        monthlyBudget: 290000,
        managerName: 'Mariana Alves Rocha',
        color: '#ec4899',
        units: ['Matriz Corporativa SP', 'Filial Rio de Janeiro', 'Filial Curitiba'],
      },
      {
        id: 'dep-jur',
        code: 'JUR',
        name: 'Jurídico & Compliance',
        costCenter: 'CC-501',
        monthlyBudget: 150000,
        managerName: 'Dr. Henrique Vasconcelos',
        color: '#0284c7',
        units: ['Matriz Corporativa SP'],
      },
      {
        id: 'dep-rh',
        code: 'RH',
        name: 'Recursos Humanos',
        costCenter: 'CC-103',
        monthlyBudget: 220000,
        managerName: 'Ana Paula Nogueira',
        color: '#8b5cf6',
        units: ['Matriz Corporativa SP', 'Filial Curitiba'],
      },
    ],
    employees: [
      {
        id: 'emp-1',
        employeeCode: 'STP-0142',
        fullName: 'Julia Campos Santana',
        email: 'julia.santana@startop.com.br',
        phone: '+55 (61) 99350-0062',
        jobTitle: 'Gerente Financeira Sênior',
        role: 'GERENTE',
        departmentId: 'dep-fin',
        departmentName: 'Controladoria & Finanças',
        unit: 'Matriz Corporativa SP',
        approvalLimit: 50000,
        status: 'ATIVO',
        joinedAt: '12/03/2023',
        password: '123456',
        profissaoId: 5,
      },
      {
        id: 'emp-2',
        employeeCode: 'STP-0018',
        fullName: 'Mariana Alves Rocha',
        email: 'mariana.alves@startop.com.br',
        phone: '+55 (61) 99812-4410',
        jobTitle: 'Diretora de Operações (COO)',
        role: 'DIRETOR',
        departmentId: 'dep-op',
        departmentName: 'Operações & Logística',
        unit: 'Matriz Corporativa SP',
        approvalLimit: 200000,
        status: 'ATIVO',
        joinedAt: '05/01/2022',
        password: '123456',
        profissaoId: 1,
        isCompanyAdmin: true,
      },
      {
        id: 'emp-3',
        employeeCode: 'STP-0094',
        fullName: 'Rafael Costa Mendes',
        email: 'rafael.costa@startop.com.br',
        phone: '+55 (11) 98741-3302',
        jobTitle: 'Head de Tecnologia & Cloud',
        role: 'ADMINISTRADOR',
        departmentId: 'dep-ti',
        departmentName: 'Tecnologia & Infraestrutura',
        unit: 'Matriz Corporativa SP',
        approvalLimit: 75000,
        status: 'ATIVO',
        joinedAt: '19/08/2023',
        password: '123456',
        profissaoId: 3,
        isCompanyAdmin: true,
      },
      {
        id: 'emp-4',
        employeeCode: 'STP-0115',
        fullName: 'Carlos Eduardo Lima',
        email: 'carlos.lima@startop.com.br',
        phone: '+55 (11) 97210-1988',
        jobTitle: 'Engenheiro Líder de Expansão',
        role: 'ANALISTA',
        departmentId: 'dep-eng',
        departmentName: 'Engenharia & Obras',
        unit: 'Filial Rio de Janeiro',
        approvalLimit: 15000,
        status: 'ATIVO',
        joinedAt: '10/02/2024',
        password: '123456',
        profissaoId: 5,
      },
      {
        id: 'emp-5',
        employeeCode: 'STP-0203',
        fullName: 'Ana Clara Souza',
        email: 'ana.souza@startop.com.br',
        phone: '+55 (61) 99123-7741',
        jobTitle: 'Analista de Suprimentos Pleno',
        role: 'SOLICITANTE',
        departmentId: 'dep-op',
        departmentName: 'Operações & Logística',
        unit: 'Filial Curitiba',
        approvalLimit: 0,
        status: 'ATIVO',
        joinedAt: '03/06/2024',
        password: '123456',
        profissaoId: 2,
      },
      {
        id: 'emp-6',
        employeeCode: 'STP-0041',
        fullName: 'Henrique Vasconcelos',
        email: 'henrique.juridico@startop.com.br',
        phone: '+55 (61) 98400-5120',
        jobTitle: 'Auditor de Riscos & Compliance',
        role: 'AUDITOR',
        departmentId: 'dep-jur',
        departmentName: 'Jurídico & Compliance',
        unit: 'Matriz Corporativa SP',
        approvalLimit: 30000,
        status: 'FERIAS',
        joinedAt: '14/05/2022',
        password: '123456',
        profissaoId: 4,
      },
      {
        id: 'emp-seed-solicitante',
        employeeCode: 'STP-0001',
        fullName: 'Solicitante Startop',
        email: 'solicitante@startop.com.br',
        phone: '+55 (61) 99100-0001',
        jobTitle: 'Analista de Operações',
        role: 'SOLICITANTE',
        departmentId: 'dep-op',
        departmentName: 'Operações & Logística',
        approvalLimit: 0,
        status: 'ATIVO',
        joinedAt: '01/01/2026',
        password: '',
        profissaoId: 2,
      },
      {
        id: 'emp-seed-gerente',
        employeeCode: 'STP-0002',
        fullName: 'Gerente Startop',
        email: 'gerente@startop.com.br',
        phone: '+55 (61) 99100-0002',
        jobTitle: 'Gerente Departamental',
        role: 'GERENTE',
        departmentId: 'dep-op',
        departmentName: 'Operações & Logística',
        approvalLimit: 75000,
        status: 'ATIVO',
        joinedAt: '01/01/2026',
        password: '',
        profissaoId: 5,
      },
      {
        id: 'emp-seed-diretor',
        employeeCode: 'STP-0003',
        fullName: 'Diretor Startop',
        email: 'diretor@startop.com.br',
        phone: '+55 (61) 99100-0003',
        jobTitle: 'Diretor de Operações',
        role: 'DIRETOR',
        departmentId: 'dep-op',
        departmentName: 'Operações & Logística',
        approvalLimit: 200000,
        status: 'ATIVO',
        joinedAt: '01/01/2026',
        password: '',
        profissaoId: 1,
      },
      {
        id: 'emp-seed-cfo',
        employeeCode: 'STP-0004',
        fullName: 'CFO Startop',
        email: 'cfo@startop.com.br',
        phone: '+55 (61) 99100-0004',
        jobTitle: 'Diretor Financeiro (CFO)',
        role: 'CFO',
        departmentId: 'dep-fin',
        departmentName: 'Controladoria & Finanças',
        approvalLimit: 1000000,
        status: 'ATIVO',
        joinedAt: '01/01/2026',
        password: '',
        profissaoId: 1,
      },
    ],
    policies: {
      defaultCurrency: 'BRL',
      autoApproveBelow: 500,
      defaultSlaHours: 24,
      autoEscalateOnSla: true,
      strictSod: true,
      requireCryptographicSignature: true,
      dualApprovalThreshold: 100000,
      minQuotesCount: 3,
      minQuotesThreshold: 10000,
      requireCostCenterOnRequests: true,
      auditRetentionYears: 7,
    },
  };

  const nagoyaOrg: OrganizationData = {
    cnpj: '45.987.123/0001-08',
    legalName: 'Nagoya Indústria & Tecnologia Automotiva S.A.',
    tradeName: 'Nagoya Company',
    stateRegistration: '110.042.490.114',
    taxRegime: 'Lucro Real',
    corporateEmail: 'diretoria@nagoya.com.br',
    corporatePhone: '+55 (11) 4002-8922',
    website: 'https://nagoya.com.br',
    address: {
      zip: '04538-132',
      street: 'Av. Brigadeiro Faria Lima',
      number: '3477',
      complement: 'Torre Norte · 18º Andar',
      district: 'Itaim Bibi',
      city: 'São Paulo',
      state: 'SP',
    },
    departments: [
      {
        id: 'nag-dep-dir',
        code: 'DIR',
        name: 'Diretoria & Estratégia',
        costCenter: 'CC-NAG-01',
        monthlyBudget: 850000,
        managerName: 'Roberto Takahashi',
        color: '#644ef3',
        units: ['Matriz Corporativa SP'],
      },
      {
        id: 'nag-dep-eng',
        code: 'ENG',
        name: 'Engenharia Industrial',
        costCenter: 'CC-NAG-02',
        monthlyBudget: 520000,
        managerName: 'Lucas Watanabe',
        color: '#10b981',
        units: ['Matriz Corporativa SP', 'Filial Curitiba'],
      },
    ],
    employees: [
      {
        id: 'nag-emp-1',
        employeeCode: 'NAG-0001',
        fullName: 'Roberto Takahashi',
        email: 'roberto@nagoya.com.br',
        phone: '+55 (11) 99800-1001',
        jobTitle: 'CEO & Diretor Geral',
        role: 'DIRETOR',
        departmentId: 'nag-dep-dir',
        departmentName: 'Diretoria & Estratégia',
        approvalLimit: 500000,
        status: 'ATIVO',
        joinedAt: '10/01/2025',
        password: '123456',
        profissaoId: 1,
        isCompanyAdmin: true,
      },
      {
        id: 'nag-emp-2',
        employeeCode: 'NAG-0002',
        fullName: 'Lucas Watanabe',
        email: 'lucas@nagoya.com.br',
        phone: '+55 (11) 99800-1002',
        jobTitle: 'Engenheiro de Produção',
        role: 'SOLICITANTE',
        departmentId: 'nag-dep-eng',
        departmentName: 'Engenharia Industrial',
        approvalLimit: 0,
        status: 'ATIVO',
        joinedAt: '15/02/2025',
        password: '123456',
        profissaoId: 2,
      },
    ],
    policies: {
      defaultCurrency: 'BRL',
      autoApproveBelow: 1000,
      defaultSlaHours: 18,
      autoEscalateOnSla: true,
      strictSod: true,
      requireCryptographicSignature: true,
      dualApprovalThreshold: 150000,
      minQuotesCount: 3,
      minQuotesThreshold: 15000,
      requireCostCenterOnRequests: true,
      auditRetentionYears: 7,
    },
  };

  return [
    {
      tenantId: 'startop',
      plan: 'ENTERPRISE',
      status: 'ATIVO',
      createdAt: '05/01/2024',
      maxUsers: 100,
      ownerName: 'Mariana Alves Rocha',
      ownerEmail: 'mariana.alves@startop.com.br',
      ownerJobTitle: 'Diretora Executiva (CEO)',
      ownerRole: 'DIRETOR',
      organization: startopOrg,
      profissoes: criarProfissoesPadrao(),
    },
    {
      tenantId: 'nagoya-corp',
      plan: 'ENTERPRISE',
      status: 'ATIVO',
      createdAt: '10/01/2025',
      maxUsers: 50,
      ownerName: 'Roberto Takahashi',
      ownerEmail: 'roberto@nagoya.com.br',
      ownerJobTitle: 'Diretor Geral Executivo',
      ownerRole: 'DIRETOR',
      organization: nagoyaOrg,
      profissoes: criarProfissoesPadrao(),
    },
  ];
}

function carregarTenantsSalvos(): SaasClientTenant[] {
  try {
    const bruto =
      localStorage.getItem(STORAGE_KEY_TENANTS) ||
      localStorage.getItem('alcadas.saas.tenants.v1');
    const iniciais = criarTenantsIniciais();
    if (!bruto) return iniciais;
    const parsed: unknown = JSON.parse(bruto);
    if (Array.isArray(parsed) && parsed.length > 0) {
      const lista = parsed as SaasClientTenant[];
      const startop = lista.find((t) => t.tenantId === 'startop');
      const startopInicial = iniciais.find((t) => t.tenantId === 'startop');
      if (startop && startopInicial) {
        for (const empPadrao of startopInicial.organization.employees) {
          const existe = startop.organization.employees.some(
            (e) => e.email.toLowerCase() === empPadrao.email.toLowerCase(),
          );
          if (!existe) {
            startop.organization.employees.push(empPadrao);
          }
        }
      }
      return lista.map((t) => {
        const profissoesNormalizadas = (t.profissoes || criarProfissoesPadrao()).map((p) => {
          if (p.systemRole === 'APROVADOR_N2' || p.systemRole === 'DIRETOR_CFO') {
            return {
              ...p,
              funcionalidades: p.funcionalidades.filter((f) => f !== 'solicitacoes'),
            };
          }
          return p;
        });
        return {
          ...t,
          profissoes: profissoesNormalizadas,
          organization: {
            ...t.organization,
            employees: (t.organization?.employees || []).map((emp) =>
              reconciliarCargoUnicoFuncionario(emp, profissoesNormalizadas),
            ),
          },
        };
      });
    }
    return iniciais;
  } catch {
    return criarTenantsIniciais();
  }
}

function salvarTenantsNoStorage(tenants: SaasClientTenant[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_TENANTS, JSON.stringify(tenants));
  } catch {
    // Ignora se localStorage estiver bloqueado
  }
}

function lerContextoSessaoSalva(): {
  tenantId: string;
  email: string;
  role: string;
  name: string;
} {
  try {
    const bruto = sessionStorage.getItem(STORAGE_KEY_SESSION);
    if (!bruto) {
      return { tenantId: 'startop', email: '', role: '', name: '' };
    }
    const sessao = JSON.parse(bruto) as { idToken?: string };
    const claims = sessao?.idToken ? lerClaimsDoJwt(sessao.idToken) : null;
    return {
      tenantId: typeof claims?.['tenantId'] === 'string' && claims['tenantId'] ? claims['tenantId'] : 'startop',
      email: typeof claims?.['email'] === 'string' ? claims['email'] : '',
      role: typeof claims?.['role'] === 'string' ? claims['role'] : '',
      name: typeof claims?.['name'] === 'string' ? claims['name'] : '',
    };
  } catch {
    return { tenantId: 'startop', email: '', role: '', name: '' };
  }
}

function criarPerfilInicial(ctx: { email: string; role: string; name: string }): UserProfile {
  const emailLimpo = (ctx.email || '').trim().toLowerCase();
  const isDev = emailLimpo === 'dev@alcadas.com' || ctx.role === 'SUPER_USER';
  if (isDev) {
    return {
      fullName: 'Desenvolvedor',
      displayName: 'Desenvolvedor',
      cpf: '000.000.000-00',
      bio: 'Conta de Acesso Geral de Desenvolvedor e Administração SaaS Multi-Tenant.',
      avatarUrl: null,
      avatarColor: '#0f172a',
      email: 'dev@alcadas.com',
      additionalEmails: [{ email: 'dev@alcadas.com', isPrimary: true, verified: true }],
      phone: '+55 (61) 99999-0000',
      location: 'Brasília, DF — Brasil',
      timezone: 'America/Sao_Paulo (GMT-03:00)',
      company: 'Startop Sistemas & Governança LTDA',
      cnpj: '11.222.333/0001-81',
      jobTitle: 'Desenvolvedor (Super Admin)',
      department: 'Engenharia de Plataforma',
      employeeId: 'DEV-0001',
      roles: ['SUPER_USER', 'Desenvolvedor', 'Admin Geral'],
      approvalLimit: 9999999,
      costCenters: [],
      activeDelegation: null,
      signatureStyle: 'drawn',
      certificateIssuer: 'ICP-Brasil · Certificado ativo',
      lastAccess: new Date(),
      isActive: true,
      recentApprovals: [],
    };
  }
  const emailEfetivo = emailLimpo || 'usuario@startop.com.br';
  const nome = ctx.name || (emailLimpo ? emailLimpo.split('@')[0] : 'Usuário');
  const cargo = mapearRoleParaCargoPadrao(ctx.role);
  const limite = mapearRoleParaLimitePadrao(ctx.role);
  return {
    fullName: nome,
    displayName: nome,
    cpf: '000.000.000-00',
    bio: '',
    avatarUrl: null,
    avatarColor: '#644ef3',
    email: emailEfetivo,
    additionalEmails: [{ email: emailEfetivo, isPrimary: true, verified: true }],
    phone: '+55 (61) 99999-0000',
    location: 'Brasília, DF — Brasil',
    timezone: 'America/Sao_Paulo (GMT-03:00)',
    company: 'Startop Enterprise',
    cnpj: '11.222.333/0001-81',
    jobTitle: cargo,
    department: 'Operações & Logística',
    employeeId: 'EMP-0001',
    roles: [ctx.role || 'SOLICITANTE'],
    approvalLimit: limite,
    costCenters: [],
    activeDelegation: null,
    signatureStyle: 'drawn',
    certificateIssuer: 'ICP-Brasil · Certificado ativo',
    lastAccess: new Date(),
    isActive: true,
    recentApprovals: [],
  };
}

@Injectable({ providedIn: 'root' })
export class SettingsService {
  private readonly http = inject(HttpClient, { optional: true });
  private readonly appConfig = inject(APP_CONFIG, { optional: true });
  private readonly initialCtx = lerContextoSessaoSalva();

  readonly tenants = signal<SaasClientTenant[]>(carregarTenantsSalvos());
  readonly activeTenantId = signal<string>(this.initialCtx.tenantId);
  readonly activeUserEmail = signal<string>(this.initialCtx.email);
  readonly activeUserRole = signal<string>(this.initialCtx.role);

  readonly activeTenant = computed<SaasClientTenant>(() => {
    const lista = this.tenants();
    const id = this.activeTenantId();
    return lista.find((t) => t.tenantId === id) ?? lista[0];
  });

  readonly organization = computed<OrganizationData>(() => this.activeTenant().organization);
  readonly activeProfissoes = computed<TenantProfession[]>(() => this.activeTenant().profissoes);

  readonly isPlatformSuperAdmin = computed<boolean>(() => {
    const role = this.activeUserRole();
    const email = this.activeUserEmail().toLowerCase();
    return role === 'SUPER_USER' || email === 'dev@alcadas.com';
  });

  readonly userProfile = signal<UserProfile>(criarPerfilInicial(this.initialCtx));

  readonly integrations = signal<IntegrationConnector[]>([
    {
      id: 'int-sap',
      name: 'SAP S/4HANA Cloud',
      provider: 'SAP SE',
      category: 'ERP',
      description: 'Sincroniza centros de custo, ordens de compra e bloqueio orçamentário em tempo real.',
      icon: 'dns',
      connected: true,
      lastSync: 'Há 12 minutos',
      endpointUrl: 'https://api.sap.startop.internal/v2/cost-centers',
    },
    {
      id: 'int-totvs',
      name: 'TOTVS Protheus',
      provider: 'TOTVS S.A.',
      category: 'ERP',
      description: 'Integração com módulo de compras, títulos financeiros e notas fiscais.',
      icon: 'account_balance',
      connected: false,
      lastSync: null,
    },
    {
      id: 'int-slack',
      name: 'Slack Enterprise Grid',
      provider: 'Salesforce / Slack',
      category: 'MENSAGERIA',
      description: 'Dispara notificações interativas de aprovação rápida nos canais dos gestores.',
      icon: 'forum',
      connected: true,
      lastSync: 'Ativo em #alcadas-alertas',
    },
    {
      id: 'int-icp',
      name: 'Validador ICP-Brasil & Carimbo de Tempo',
      provider: 'ITI / Bry Cert',
      category: 'ASSINATURA',
      description: 'Assinatura digital qualificada e trilha de auditoria protegida.',
      icon: 'verified_user',
      connected: true,
      lastSync: 'Operacional (99.98% uptime)',
    },
  ]);

  readonly apiKeys = signal<ApiKeyItem[]>([
    {
      id: 'key-1',
      name: 'Conector ERP Produção (SAP)',
      prefix: 'alc_live_98f4...c21a',
      environment: 'production',
      createdAt: '10 Jan 2026',
      lastUsedAt: 'Há 4 minutos',
      scopes: ['requests:read', 'approvals:write', 'webhooks:trigger'],
    },
    {
      id: 'key-2',
      name: 'Ambiente de Homologação / QA',
      prefix: 'alc_test_41b0...8e09',
      environment: 'sandbox',
      createdAt: '18 Ago 2026',
      lastUsedAt: 'Ontem às 19:40',
      scopes: ['requests:read', 'rules:read'],
    },
  ]);

  constructor() {
    if (this.initialCtx.email) {
      this.sincronizarPerfilComColaboradorLogado(
        this.initialCtx.email,
        this.initialCtx.tenantId,
        this.initialCtx.name,
        this.initialCtx.role,
      );
      this.aplicarDadosSalvosDoPerfil(this.initialCtx.email);
    }
  }

  private get apiUrl(): string {
    return this.appConfig?.apiBaseUrl ?? '/api';
  }

  /**
   * Carrega os tenants persistidos no Firestore via API; se o Firestore estiver vazio,
   * envia os tenants atuais para o Firestore (garantindo sincronização de departamentos/centros de custo).
   */
  readonly erroCarregarTenants = signal<string | null>(null);
  private carregamentoTenants = 0;

  carregarOuSincronizarTenantsComBackend(): void {
    // `GET /saas/tenants` é exclusiva do SUPER_USER (#28). Os demais papéis só recebiam 403
    // a cada abertura do dashboard (#163); eles seguem com os tenants da sessão.
    if (!this.http || !this.isPlatformSuperAdmin()) return;
    const carregamento = ++this.carregamentoTenants;
    this.erroCarregarTenants.set(null);
    const registrarErro = () => {
      if (carregamento === this.carregamentoTenants && this.isPlatformSuperAdmin()) {
        this.erroCarregarTenants.set('Não foi possível sincronizar os dados corporativos.');
      }
    };
    this.http
      .get<{ items: SaasClientTenant[] }>(`${this.apiUrl}/saas/tenants`)
      .subscribe({
        next: (res) => {
          if (carregamento !== this.carregamentoTenants || !this.isPlatformSuperAdmin()) return;
          const remotos = Array.isArray(res?.items) ? res.items : [];
          if (remotos.length > 0) {
            const locais = this.tenants();
            const mapa = new Map<string, SaasClientTenant>();
            for (const l of locais) mapa.set(l.tenantId, l);
            for (const r of remotos) {
              if (r && r.tenantId && r.organization) {
                const profs = r.profissoes || criarProfissoesPadrao();
                mapa.set(r.tenantId, {
                  ...r,
                  profissoes: profs,
                  organization: {
                    ...r.organization,
                    employees: (r.organization.employees || []).map((emp) =>
                      reconciliarCargoUnicoFuncionario(emp, profs),
                    ),
                  },
                });
              }
            }
            const mesclados = Array.from(mapa.values());
            this.tenants.set(mesclados);
            salvarTenantsNoStorage(mesclados);
          } else {
            this.http
              ?.post(`${this.apiUrl}/saas/tenants/sync`, { tenants: this.tenants() })
              .subscribe({ error: registrarErro });
          }
        },
        error: registrarErro,
      });
  }

  private persistirTenantNoBackend(tenant: SaasClientTenant): void {
    if (!this.http) return;
    this.http
      .put(`${this.apiUrl}/saas/tenants/${encodeURIComponent(tenant.tenantId)}`, tenant)
      .subscribe({ error: () => undefined });
  }

  /**
   * Sincroniza o tenant ativo e os dados do perfil pessoal sempre que o usuário faz login ou troca de sessão.
   */
  syncSessionContext(ctx: {
    email?: string;
    tenantId?: string;
    role?: string;
    name?: string;
    profissaoNome?: string;
    jobTitle?: string;
    departmentName?: string;
    approvalLimit?: number;
  } | null): void {
    if (!ctx) {
      this.activeTenantId.set('startop');
      this.activeUserEmail.set('');
      this.activeUserRole.set('');
      return;
    }
    const tenantId = ctx.tenantId || 'startop';
    this.activeTenantId.set(tenantId);
    this.activeUserEmail.set(ctx.email || '');
    this.activeUserRole.set(ctx.role || '');
    if (ctx.email) {
      this.sincronizarPerfilComColaboradorLogado(
        ctx.email,
        tenantId,
        ctx.name,
        ctx.role,
        ctx.profissaoNome || ctx.jobTitle,
        ctx.departmentName,
        ctx.approvalLimit,
      );
      this.aplicarDadosSalvosDoPerfil(ctx.email);
    }
  }

  /**
   * Busca uma conta de cliente ou colaborador cadastrada em qualquer empresa (tenant) pelo e-mail.
   */
  findAccountByEmail(email: string): {
    tenant: SaasClientTenant;
    employee: OrganizationEmployee;
    profissao: TenantProfession;
  } | null {
    const emailLimpo = email.trim().toLowerCase();
    if (!emailLimpo) return null;

    for (const tenant of this.tenants()) {
      const emp = tenant.organization.employees.find(
        (e) => e.email.trim().toLowerCase() === emailLimpo,
      );
      if (emp) {
        const profId = mapearRoleParaProfissaoId(emp.role, tenant.profissoes);
        const profissao =
          tenant.profissoes.find((p) => p.id === profId) ??
          tenant.profissoes[0] ??
          criarProfissoesPadrao()[0];
        return {
          tenant,
          employee: reconciliarCargoUnicoFuncionario(emp, tenant.profissoes),
          profissao,
        };
      }
    }
    return null;
  }

  /**
   * Retorna as chaves de funcionalidades liberadas para o usuário logado com base na matriz de Delegações (/delegacoes)
   * da empresa dele. O Admin Geral da plataforma (SUPER_USER) tem acesso a todas as telas.
   */
  readonly currentUserAllowedFeatures = computed<string[]>(() => {
    if (this.isPlatformSuperAdmin()) {
      return [...TODAS_FUNCIONALIDADES_SISTEMA, 'clientes'];
    }
    const email = this.activeUserEmail();
    const match = this.findAccountByEmail(email);
    if (match) {
      return match.profissao.funcionalidades;
    }
    const role = this.activeUserRole();
    return obterFuncionalidadesPadraoPorRole(role);
  });

  /**
   * Verifica se o usuário atual pode acessar uma determinada rota da aplicação conforme as delegações da empresa.
   */
  canCurrentUserAccessUrl(url: string): boolean {
    if (this.isPlatformSuperAdmin()) return true;
    const permitidas = this.currentUserAllowedFeatures();

    if (url.includes('/configuracoes/clientes')) {
      return this.isPlatformSuperAdmin();
    }
    if (url.includes('/configuracoes/delegacoes') || url.includes('/delegacoes')) {
      return permitidas.includes('delegacoes') || permitidas.includes('organizacao');
    }
    const telasGestaoCorporativa = ['organizacao', 'empresa', 'departamentos', 'funcionarios', 'politicas'];
    if (telasGestaoCorporativa.some((tela) => url.includes(`/configuracoes/${tela}`))) {
      return permitidas.includes('organizacao') || permitidas.includes('delegacoes');
    }
    // Perfil pessoal e segurança estão sempre liberados para o próprio usuário logado
    if (url.includes('/configuracoes')) {
      return true;
    }
    if (url.includes('/aprovacoes')) return permitidas.includes('minhas_aprovacoes');
    if (url.includes('/solicitacoes')) return permitidas.includes('solicitacoes');
    if (url.includes('/alcadas/regras')) return permitidas.includes('minhas_regras');
    if (url.includes('/alcadas')) {
      return permitidas.includes('meus_fluxos') || permitidas.includes('trilha');
    }
    if (url.includes('/auditoria')) {
      return permitidas.includes('trilha') || permitidas.includes('meus_fluxos');
    }
    if (url.includes('/riscos')) return permitidas.includes('motor_riscos');
    if (url.includes('/dashboard')) return permitidas.includes('dashboard');
    return true;
  }

  getFirstAllowedRouteForCurrentUser(): string {
    const permitidas = this.currentUserAllowedFeatures();
    const mapaRota: Record<string, string> = {
      dashboard: '/dashboard',
      solicitacoes: '/solicitacoes',
      minhas_aprovacoes: '/aprovacoes',
      meus_fluxos: '/alcadas/minhas-alcadas',
      minhas_regras: '/alcadas/regras',
      trilha: '/auditoria',
      motor_riscos: '/riscos',
      delegacoes: '/configuracoes/delegacoes',
      organizacao: '/configuracoes/empresa',
    };
    for (const chave of permitidas) {
      if (mapaRota[chave]) return mapaRota[chave];
    }
    return '/configuracoes/perfil';
  }

  // =========================================================================
  // GESTÃO SAAS MULTI-TENANT (CADASTRO DE EMPRESAS E CONTAS DE CLIENTES)
  // =========================================================================

  registerClientTenant(payload: {
    tenantId?: string;
    tradeName: string;
    legalName: string;
    cnpj: string;
    corporateEmail: string;
    corporatePhone: string;
    plan: SaasPlanType;
    maxUsers: number;
    ownerName: string;
    ownerEmail: string;
    ownerPassword: string;
    ownerJobTitle: string;
    ownerRole: EmployeeRoleType;
    ownerApprovalLimit: number;
  }): SaasClientTenant {
    const slugBase = (payload.tenantId || payload.tradeName)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const tenantId = slugBase || `empresa-${Date.now()}`;
    const sigla = payload.tradeName
      .replace(/[^A-Za-z]/g, '')
      .slice(0, 3)
      .toUpperCase() || 'EMP';

    const profissoes = criarProfissoesPadrao();
    const profissaoId = mapearRoleParaProfissaoId(payload.ownerRole, profissoes);
    const deptId = `dep-${Date.now()}`;
    const hoje = new Intl.DateTimeFormat('pt-BR').format(new Date());

    const novoTenant: SaasClientTenant = {
      tenantId,
      plan: payload.plan,
      status: 'ATIVO',
      createdAt: hoje,
      maxUsers: payload.maxUsers || 50,
      ownerName: payload.ownerName.trim(),
      ownerEmail: payload.ownerEmail.trim().toLowerCase(),
      ownerJobTitle: payload.ownerJobTitle.trim() || 'Titular / Diretor Executivo',
      ownerRole: payload.ownerRole,
      profissoes,
      organization: {
        cnpj: payload.cnpj,
        legalName: payload.legalName.trim(),
        tradeName: payload.tradeName.trim(),
        stateRegistration: 'Isento / Em homologação',
        taxRegime: 'Lucro Real',
        corporateEmail: payload.corporateEmail.trim().toLowerCase(),
        corporatePhone: payload.corporatePhone.trim() || '+55 (11) 3000-0000',
        website: '',
        address: {
          zip: '01310-100',
          street: 'Av. Paulista',
          number: '1000',
          complement: 'Conjunto 101',
          district: 'Bela Vista',
          city: 'São Paulo',
          state: 'SP',
        },
        departments: [
          {
            id: deptId,
            code: 'DIR',
            name: 'Diretoria & Administração Geral',
            costCenter: `CC-${sigla}-01`,
            monthlyBudget: Math.max(payload.ownerApprovalLimit * 2, 200000),
            managerName: payload.ownerName.trim(),
            color: '#644ef3',
          },
        ],
        employees: [
          {
            id: `emp-${Date.now()}`,
            employeeCode: `${sigla}-0001`,
            fullName: payload.ownerName.trim(),
            email: payload.ownerEmail.trim().toLowerCase(),
            phone: payload.corporatePhone.trim(),
            jobTitle: payload.ownerJobTitle.trim() || 'Diretor Executivo',
            role: payload.ownerRole,
            departmentId: deptId,
            departmentName: 'Diretoria & Administração Geral',
            approvalLimit: payload.ownerApprovalLimit,
            status: 'ATIVO',
            joinedAt: hoje,
            password: payload.ownerPassword || '123456',
            profissaoId,
            isCompanyAdmin: true,
          },
        ],
        policies: {
          defaultCurrency: 'BRL',
          autoApproveBelow: 500,
          defaultSlaHours: 24,
          autoEscalateOnSla: true,
          strictSod: true,
          requireCryptographicSignature: true,
          dualApprovalThreshold: 100000,
          minQuotesCount: 3,
          minQuotesThreshold: 10000,
          requireCostCenterOnRequests: true,
          auditRetentionYears: 7,
        },
      },
    };

    this.tenants.update((lista) => {
      const atualizada = [novoTenant, ...lista];
      salvarTenantsNoStorage(atualizada);
      return atualizada;
    });
    this.persistirTenantNoBackend(novoTenant);

    return novoTenant;
  }

  addClientAccountToTenant(
    tenantId: string,
    payload: {
      fullName: string;
      email: string;
      password: string;
      jobTitle: string;
      role: EmployeeRoleType;
      approvalLimit: number;
      isCompanyAdmin?: boolean;
    },
  ): OrganizationEmployee | null {
    let criado: OrganizationEmployee | null = null;
    const hoje = new Intl.DateTimeFormat('pt-BR').format(new Date());

    this.tenants.update((lista) => {
      const atualizada = lista.map((t) => {
        if (t.tenantId !== tenantId) return t;
        const sigla =
          t.organization.tradeName
            .replace(/[^A-Za-z]/g, '')
            .slice(0, 3)
            .toUpperCase() || 'EMP';
        const dept = t.organization.departments[0];
        const profissaoId = mapearRoleParaProfissaoId(payload.role, t.profissoes);
        criado = {
          id: `emp-${Date.now()}`,
          employeeCode: `${sigla}-0${100 + t.organization.employees.length + 1}`,
          fullName: payload.fullName.trim(),
          email: payload.email.trim().toLowerCase(),
          phone: t.organization.corporatePhone,
          jobTitle: payload.jobTitle.trim() || 'Gestor Corporativo',
          role: payload.role,
          departmentId: dept?.id ?? 'dep-dir',
          departmentName: dept?.name ?? 'Diretoria Geral',
          approvalLimit: payload.approvalLimit,
          status: 'ATIVO',
          joinedAt: hoje,
          password: payload.password || '123456',
          profissaoId,
          isCompanyAdmin: payload.isCompanyAdmin ?? true,
        };
        return {
          ...t,
          organization: {
            ...t.organization,
            employees: [criado, ...t.organization.employees],
          },
        };
      });
      salvarTenantsNoStorage(atualizada);
      const atualizado = atualizada.find((t) => t.tenantId === tenantId);
      if (atualizado) {
        this.persistirTenantNoBackend(atualizado);
      }
      return atualizada;
    });

    return criado;
  }

  updateTenantStatus(tenantId: string, status: SaasTenantStatus): void {
    this.tenants.update((lista) => {
      const atualizada = lista.map((t) => (t.tenantId === tenantId ? { ...t, status } : t));
      salvarTenantsNoStorage(atualizada);
      const atualizado = atualizada.find((t) => t.tenantId === tenantId);
      if (atualizado) {
        this.persistirTenantNoBackend(atualizado);
      }
      return atualizada;
    });
  }

  removeTenant(tenantId: string): void {
    if (tenantId === 'startop') return;
    this.tenants.update((lista) => {
      const atualizada = lista.filter((t) => t.tenantId !== tenantId);
      salvarTenantsNoStorage(atualizada);
      return atualizada;
    });
    if (this.activeTenantId() === tenantId) {
      this.activeTenantId.set('startop');
    }
  }

  // =========================================================================
  // GESTÃO DE PROFISSÕES E DELEGAÇÕES DA EMPRESA ATIVA (/delegacoes)
  // =========================================================================

  updateActiveProfissoes(profissoes: TenantProfession[]): void {
    this.atualizarTenantAtivo((t) => ({
      ...t,
      profissoes,
    }));
  }

  // =========================================================================
  // GESTÃO DA ORGANIZAÇÃO ATIVA (/configuracoes/organizacao)
  // =========================================================================

  updateUserProfile(patch: Partial<UserProfile>): void {
    this.userProfile.update((prev) => ({
      ...prev,
      ...patch,
    }));

    // Sem endpoint de perfil no backend, as edições ficam salvas no navegador por conta de login.
    const loginEmail = this.activeUserEmail().trim().toLowerCase();
    if (!loginEmail) return;
    const edicoes: EdicoesPerfil = {};
    for (const campo of CAMPOS_EDITAVEIS_PERFIL) {
      if (patch[campo] !== undefined) {
        (edicoes as Record<string, unknown>)[campo] = patch[campo];
      }
    }
    if (Object.keys(edicoes).length > 0) {
      salvarEdicoesPerfil(loginEmail, edicoes);
    }
  }

  /**
   * Registra em "Minha alçada" uma solicitação que a pessoa logada acabou de assinar.
   * Fica salvo no navegador por conta de login, porque a API ainda não devolve esse histórico.
   */
  registrarDeliberacaoAssinada(item: Omit<ApprovalHistorySummary, 'id'>): void {
    const novo: ApprovalHistorySummary = { ...item, id: `${item.code}-${Date.now()}` };
    const lista = [novo, ...this.userProfile().recentApprovals].slice(0, LIMITE_DELIBERACOES_NO_HISTORICO);
    this.userProfile.update((prev) => ({ ...prev, recentApprovals: lista }));

    const loginEmail = this.activeUserEmail().trim().toLowerCase();
    if (loginEmail) {
      salvarDeliberacoes(loginEmail, lista);
    }
  }

  /**
   * Reaplica o que a pessoa já editou em "Meus dados" e as deliberações que ela assinou
   * por cima dos dados vindos do login.
   */
  private aplicarDadosSalvosDoPerfil(loginEmail: string): void {
    const email = loginEmail.trim().toLowerCase();
    const edicoes = lerEdicoesPerfilSalvas()[email];
    const deliberacoes = lerDeliberacoesSalvas()[email] ?? [];
    this.userProfile.update((prev) => ({ ...prev, ...edicoes, recentApprovals: deliberacoes }));
  }

  addContactEmail(email: string): boolean {
    const clean = email.trim().toLowerCase();
    if (!clean) return false;
    const exists = this.userProfile().additionalEmails.some(
      (e) => e.email.toLowerCase() === clean,
    );
    if (exists) return false;

    this.userProfile.update((prev) => ({
      ...prev,
      additionalEmails: [
        ...prev.additionalEmails,
        { email: clean, isPrimary: false, verified: false },
      ],
    }));
    return true;
  }

  removeContactEmail(email: string): void {
    this.userProfile.update((prev) => ({
      ...prev,
      additionalEmails: prev.additionalEmails.filter(
        (item) => item.email !== email || item.isPrimary,
      ),
    }));
  }

  setPrimaryEmail(email: string): void {
    this.userProfile.update((prev) => ({
      ...prev,
      email,
      additionalEmails: prev.additionalEmails.map((item) => ({
        ...item,
        isPrimary: item.email === email,
        verified: item.email === email ? true : item.verified,
      })),
    }));
  }

  updateCompanyDetails(
    patch: Partial<
      Pick<
        OrganizationData,
        | 'cnpj'
        | 'legalName'
        | 'tradeName'
        | 'stateRegistration'
        | 'taxRegime'
        | 'corporateEmail'
        | 'corporatePhone'
        | 'website'
        | 'address'
      >
    >,
  ): void {
    this.atualizarOrganizacaoAtiva((prev) => ({
      ...prev,
      ...patch,
    }));
    if (patch.legalName || patch.cnpj) {
      this.userProfile.update((u) => ({
        ...u,
        company: patch.legalName ?? u.company,
        cnpj: patch.cnpj ?? u.cnpj,
      }));
    }
  }

  addDepartment(dept: Omit<OrganizationDepartment, 'id'>): OrganizationDepartment {
    const created: OrganizationDepartment = {
      ...dept,
      id: `dep-${Date.now()}`,
    };
    this.atualizarOrganizacaoAtiva((prev) => ({
      ...prev,
      departments: [...prev.departments, created],
    }));
    return created;
  }

  updateDepartment(id: string, patch: Partial<OrganizationDepartment>): void {
    this.atualizarOrganizacaoAtiva((prev) => ({
      ...prev,
      departments: prev.departments.map((d) => (d.id === id ? { ...d, ...patch } : d)),
    }));
  }

  removeDepartment(id: string): void {
    this.atualizarOrganizacaoAtiva((prev) => ({
      ...prev,
      departments: prev.departments.filter((d) => d.id !== id),
    }));
  }

  addEmployee(emp: Omit<OrganizationEmployee, 'id' | 'joinedAt'>): OrganizationEmployee {
    const profissoes = this.activeProfissoes();
    const profissaoId = mapearRoleParaProfissaoId(emp.role, profissoes);
    const created: OrganizationEmployee = {
      ...emp,
      id: `emp-${Date.now()}`,
      joinedAt: new Intl.DateTimeFormat('pt-BR').format(new Date()),
      password: emp.password || '123456',
      profissaoId,
    };
    this.atualizarOrganizacaoAtiva((prev) => ({
      ...prev,
      employees: [created, ...prev.employees],
    }));
    return created;
  }

  updateEmployee(id: string, patch: Partial<OrganizationEmployee>): void {
    const profissoes = this.activeProfissoes();
    this.atualizarOrganizacaoAtiva((prev) => ({
      ...prev,
      employees: prev.employees.map((e) => {
        if (e.id !== id) return e;
        const nextRole = patch.role ?? e.role;
        const nextProfissaoId = mapearRoleParaProfissaoId(nextRole, profissoes);
        return {
          ...e,
          ...patch,
          role: nextRole,
          profissaoId: nextProfissaoId,
          password: patch.password || e.password || '123456',
        };
      }),
    }));
  }

  /**
   * Valida se a delegação de alçada entre dois funcionários do tenant ativo respeita a
   * Segregação de Funções (SoD - RF04 / RN12) usando a fonte única de cargo/papel (employee.role).
   */
  validarDelegacaoEntreFuncionarios(
    deleganteIdOuEmail: string,
    delegadoIdOuEmail: string,
  ): { valido: boolean; motivo?: string } {
    const employees = this.organization().employees;
    const chaveDelegante = deleganteIdOuEmail.trim().toLowerCase();
    const chaveDelegado = delegadoIdOuEmail.trim().toLowerCase();

    const delegante = employees.find(
      (e) => e.id.toLowerCase() === chaveDelegante || e.email.trim().toLowerCase() === chaveDelegante,
    );
    const delegado = employees.find(
      (e) => e.id.toLowerCase() === chaveDelegado || e.email.trim().toLowerCase() === chaveDelegado,
    );

    if (!delegante || !delegado) {
      return {
        valido: false,
        motivo: 'Funcionário delegante ou delegado não encontrado na organização ativa.',
      };
    }

    return validarConflitoPapelDelegacao(delegante, delegado);
  }

  removeEmployee(id: string): void {
    this.atualizarOrganizacaoAtiva((prev) => ({
      ...prev,
      employees: prev.employees.filter((e) => e.id !== id),
    }));
  }

  /**
   * Consulta os membros (funcionários) de um departamento da organização ativa,
   * respeitando o isolamento por organização (RNF07) e aplicando filtros e paginação (#116).
   */
  getDepartmentMembers(
    departmentId: string,
    query: DepartmentMembersQuery = {},
  ): PaginatedDepartmentMembers {
    const activeTenant = this.activeTenant();
    const requestedTenantId = query.tenantId?.trim();
    if (
      requestedTenantId &&
      !this.isPlatformSuperAdmin() &&
      requestedTenantId !== activeTenant.tenantId
    ) {
      throw new Error(
        'RNF07: Acesso negado. Não é permitido consultar membros de departamento de outra organização.',
      );
    }

    const targetTenant =
      requestedTenantId && this.isPlatformSuperAdmin()
        ? (this.tenants().find((t) => t.tenantId === requestedTenantId) ?? activeTenant)
        : activeTenant;

    const deptIdClean = (departmentId || '').trim();
    const department = targetTenant.organization.departments.find(
      (d) =>
        d.id === deptIdClean ||
        d.code.trim().toLowerCase() === deptIdClean.toLowerCase(),
    );

    const page = Math.max(1, Math.floor(Number(query.page ?? 1)));
    const limit = Math.min(100, Math.max(1, Math.floor(Number(query.limit ?? 10))));

    if (!department) {
      return {
        departmentId: deptIdClean,
        departmentName: '',
        tenantId: targetTenant.tenantId,
        items: [],
        total: 0,
        page,
        limit,
        totalPages: 1,
      };
    }

    const defaultUnit =
      Array.isArray(department.units) && department.units.length > 0
        ? department.units[0]
        : 'Matriz Corporativa SP';

    const search = (query.search ?? '').trim().toLowerCase();
    const roleFilter = (query.role ?? '').trim().toUpperCase();
    const unitFilter = (query.unit ?? '').trim().toLowerCase();

    const members: DepartmentMemberView[] = targetTenant.organization.employees
      .filter(
        (emp) =>
          emp.departmentId === department.id ||
          emp.departmentName.trim().toLowerCase() === department.name.trim().toLowerCase(),
      )
      .map((emp) => ({
        id: emp.id,
        employeeCode: emp.employeeCode,
        fullName: emp.fullName,
        email: emp.email,
        jobTitle: emp.jobTitle,
        role: emp.role,
        unit: emp.unit?.trim() || defaultUnit,
        departmentId: department.id,
        departmentName: department.name,
        status: emp.status,
        approvalLimit: emp.approvalLimit,
      }));

    const filtered = members.filter((m) => {
      if (roleFilter && roleFilter !== 'TODOS' && m.role.toUpperCase() !== roleFilter) {
        return false;
      }
      if (
        unitFilter &&
        unitFilter !== 'todas' &&
        unitFilter !== 'todos' &&
        m.unit.toLowerCase() !== unitFilter
      ) {
        return false;
      }
      if (search) {
        const matches =
          m.fullName.toLowerCase().includes(search) ||
          m.jobTitle.toLowerCase().includes(search) ||
          m.role.toLowerCase().includes(search) ||
          m.unit.toLowerCase().includes(search) ||
          m.email.toLowerCase().includes(search) ||
          m.employeeCode.toLowerCase().includes(search);
        if (!matches) return false;
      }
      return true;
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * limit;
    const items = filtered.slice(offset, offset + limit);

    return {
      departmentId: department.id,
      departmentName: department.name,
      tenantId: targetTenant.tenantId,
      items,
      total,
      page: safePage,
      limit,
      totalPages,
    };
  }

  updatePolicies(policies: OrganizationPolicies): void {
    this.atualizarOrganizacaoAtiva((prev) => ({
      ...prev,
      policies,
    }));
  }

  toggleIntegration(id: string): void {
    this.integrations.update((items) =>
      items.map((item) =>
        item.id === id
          ? {
              ...item,
              connected: !item.connected,
              lastSync: !item.connected ? 'Sincronizado agora' : null,
            }
          : item,
      ),
    );
  }

  createApiKey(name: string, environment: 'production' | 'sandbox'): ApiKeyItem {
    const randomHex = Math.random().toString(16).substring(2, 6);
    const created: ApiKeyItem = {
      id: `key-${Date.now()}`,
      name,
      prefix: `alc_${environment === 'production' ? 'live' : 'test'}_${randomHex}...9a2f`,
      environment,
      createdAt: 'Hoje',
      lastUsedAt: 'Nunca utilizada',
      scopes: ['requests:read', 'approvals:write'],
    };
    this.apiKeys.update((prev) => [created, ...prev]);
    return created;
  }

  revokeApiKey(id: string): void {
    this.apiKeys.update((prev) => prev.filter((k) => k.id !== id));
  }

  /**
   * Troca a senha de uma conta (cliente ou colaborador) pelo e-mail, em qualquer empresa.
   * Usado pela recuperação de senha fictícia. Devolve false se o e-mail não existir.
   */
  redefinirSenhaPorEmail(email: string, novaSenha: string): boolean {
    const conta = this.findAccountByEmail(email);
    if (!conta) return false;

    const { tenantId } = conta.tenant;
    const funcionarioId = conta.employee.id;
    this.tenants.update((lista) => {
      const atualizada = lista.map((t) =>
        t.tenantId !== tenantId
          ? t
          : {
              ...t,
              organization: {
                ...t.organization,
                employees: t.organization.employees.map((e) =>
                  e.id === funcionarioId ? { ...e, password: novaSenha } : e,
                ),
              },
            },
      );
      salvarTenantsNoStorage(atualizada);
      const atualizado = atualizada.find((t) => t.tenantId === tenantId);
      if (atualizado) {
        this.persistirTenantNoBackend(atualizado);
      }
      return atualizada;
    });
    return true;
  }

  /**
   * Troca a senha da conta logada (Configurações > Segurança), conferindo a senha atual.
   * Lança erro com mensagem amigável quando não for possível.
   */
  alterarSenhaDaContaLogada(senhaAtual: string, novaSenha: string): void {
    const conta = this.findAccountByEmail(this.activeUserEmail());
    if (!conta) {
      throw new Error('A troca de senha não está disponível para esta conta.');
    }
    if ((conta.employee.password || '123456') !== senhaAtual) {
      throw new Error('Senha atual incorreta.');
    }
    if (senhaAtual === novaSenha) {
      throw new Error('A nova senha precisa ser diferente da atual.');
    }
    this.redefinirSenhaPorEmail(conta.employee.email, novaSenha);
  }

  private atualizarTenantAtivo(
    updater: (tenant: SaasClientTenant) => SaasClientTenant,
  ): void {
    const activeId = this.activeTenant().tenantId;
    this.tenants.update((lista) => {
      const atualizada = lista.map((t) => (t.tenantId === activeId ? updater(t) : t));
      salvarTenantsNoStorage(atualizada);
      const atualizado = atualizada.find((t) => t.tenantId === activeId);
      if (atualizado) {
        this.persistirTenantNoBackend(atualizado);
      }
      return atualizada;
    });
  }

  private atualizarOrganizacaoAtiva(
    updater: (org: OrganizationData) => OrganizationData,
  ): void {
    this.atualizarTenantAtivo((t) => ({
      ...t,
      organization: updater(t.organization),
    }));
  }

  private sincronizarPerfilComColaboradorLogado(
    email: string,
    tenantId: string,
    name?: string,
    role?: string,
    jobTitle?: string,
    departmentName?: string,
    approvalLimit?: number,
  ): void {
    const emailLimpo = email.trim().toLowerCase();
    if (emailLimpo === 'dev@alcadas.com' || role === 'SUPER_USER') {
      const tenant = this.activeTenant();
      this.userProfile.update((prev) => ({
        ...prev,
        fullName: 'Desenvolvedor',
        displayName: 'Desenvolvedor',
        email: 'dev@alcadas.com',
        additionalEmails: [{ email: 'dev@alcadas.com', isPrimary: true, verified: true }],
        company: tenant.organization.legalName,
        cnpj: tenant.organization.cnpj,
        jobTitle: 'Desenvolvedor (Super Admin)',
        department: 'Engenharia de Plataforma',
        employeeId: 'DEV-0001',
        roles: ['SUPER_USER', 'Desenvolvedor', 'Admin Geral'],
        approvalLimit: 9999999,
        costCenters: tenant.organization.departments.map((d) => `${d.costCenter} · ${d.name}`),
        recentApprovals: [],
      }));
      return;
    }

    const match = this.findAccountByEmail(emailLimpo);
    if (match) {
      const { tenant, employee, profissao } = match;
      if (tenant.tenantId !== tenantId) {
        this.activeTenantId.set(tenant.tenantId);
      }
      this.userProfile.update((prev) => ({
        ...prev,
        fullName: employee.fullName,
        displayName: employee.fullName.split(' ').slice(0, 2).join(' '),
        email: employee.email,
        additionalEmails: [{ email: employee.email, isPrimary: true, verified: true }],
        phone: employee.phone || prev.phone,
        company: tenant.organization.legalName,
        cnpj: tenant.organization.cnpj,
        jobTitle: employee.jobTitle,
        department: employee.departmentName,
        employeeId: employee.employeeCode,
        roles: [profissao.nome, employee.role],
        approvalLimit: employee.approvalLimit,
        costCenters: [employee.departmentName],
        recentApprovals: [],
      }));
      return;
    }

    const tenant = this.activeTenant();
    const nomeExibicao = name || email.split('@')[0] || 'Usuário';
    const cargo = jobTitle || mapearRoleParaCargoPadrao(role);
    const limite = approvalLimit !== undefined ? approvalLimit : mapearRoleParaLimitePadrao(role);
    const depto = departmentName || 'Operações & Logística';
    this.userProfile.update((prev) => ({
      ...prev,
      fullName: nomeExibicao,
      displayName: nomeExibicao,
      email,
      additionalEmails: [{ email, isPrimary: true, verified: true }],
      company: tenant.organization.legalName,
      cnpj: tenant.organization.cnpj,
      jobTitle: cargo,
      department: depto,
      employeeId: 'EMP-0001',
      roles: [role || 'SOLICITANTE'],
      approvalLimit: limite,
      costCenters: [depto],
      recentApprovals: [],
    }));
  }
}
