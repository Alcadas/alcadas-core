export interface CompanyAddress {
  zip: string;
  street: string;
  number: string;
  complement: string;
  district: string;
  city: string;
  state: string;
}

export interface OrganizationDepartment {
  id: string;
  code: string;
  name: string;
  costCenter: string;
  monthlyBudget: number;
  managerName: string;
  color: string;
  employeeCount?: number;
  /** Unidades/filiais às quais este departamento está associado (modelagem N:N — #110). */
  units?: string[];
}

export type EmployeeRoleType =
  | 'SOLICITANTE'
  | 'ANALISTA'
  | 'GERENTE'
  | 'DIRETOR'
  | 'CFO'
  | 'ADMINISTRADOR'
  | 'AUDITOR';

export type EmployeeStatusType = 'ATIVO' | 'FERIAS' | 'INATIVO';

export interface OrganizationEmployee {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  phone: string;
  jobTitle: string;
  role: EmployeeRoleType;
  departmentId: string;
  departmentName: string;
  approvalLimit: number;
  status: EmployeeStatusType;
  joinedAt: string;
  /** Unidade/filial de lotação do funcionário (#116 / #110). */
  unit?: string;
  /** Senha de acesso ao sistema definida pelo Admin/Diretor da empresa */
  password?: string;
  /** Vínculo com a Profissão/Perfil de permissões da tela de Delegações (/delegacoes) */
  profissaoId?: number;
  /** Indica se é a conta titular/cliente proprietária da empresa no SaaS */
  isCompanyAdmin?: boolean;
}

export interface DepartmentMemberView {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  jobTitle: string;
  role: EmployeeRoleType;
  unit: string;
  departmentId: string;
  departmentName: string;
  status: EmployeeStatusType;
  approvalLimit: number;
}

export interface DepartmentMembersQuery {
  tenantId?: string;
  search?: string;
  role?: string;
  unit?: string;
  page?: number;
  limit?: number;
}

export interface PaginatedDepartmentMembers {
  departmentId: string;
  departmentName: string;
  tenantId: string;
  items: DepartmentMemberView[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface TenantProfession {
  id: number;
  nome: string;
  systemRole?:
    | 'SUPER_USER'
    | 'ADMIN'
    | 'DIRETOR_CFO'
    | 'APROVADOR_N2'
    | 'APROVADOR_N1'
    | 'SOLICITANTE'
    | 'AUDITOR';
  funcionalidades: string[];
}

export type SaasPlanType = 'ENTERPRISE' | 'CORPORATE' | 'GROWTH';
export type SaasTenantStatus = 'ATIVO' | 'TRIAL' | 'SUSPENSO';

export interface SaasClientTenant {
  tenantId: string;
  plan: SaasPlanType;
  status: SaasTenantStatus;
  createdAt: string;
  maxUsers: number;
  ownerName: string;
  ownerEmail: string;
  ownerJobTitle?: string;
  ownerRole: EmployeeRoleType;
  organization: OrganizationData;
  profissoes: TenantProfession[];
}

export interface OrganizationPolicies {
  defaultCurrency: 'BRL' | 'USD' | 'EUR';
  autoApproveBelow: number;
  defaultSlaHours: number;
  autoEscalateOnSla: boolean;
  strictSod: boolean;
  requireCryptographicSignature: boolean;
  dualApprovalThreshold: number;
  minQuotesCount: number;
  minQuotesThreshold: number;
  requireCostCenterOnRequests: boolean;
  auditRetentionYears: number;
}

export interface OrganizationData {
  cnpj: string;
  legalName: string;
  tradeName: string;
  stateRegistration: string;
  taxRegime: string;
  corporateEmail: string;
  corporatePhone: string;
  website: string;
  address: CompanyAddress;
  departments: OrganizationDepartment[];
  employees: OrganizationEmployee[];
  policies: OrganizationPolicies;
}

export interface NotificationChannelItem {
  id: string;
  title: string;
  description: string;
  category: 'APROVACOES' | 'SLA' | 'SEGURANCA' | 'AUDITORIA';
  emailEnabled: boolean;
  pushEnabled: boolean;
  whatsappEnabled: boolean;
}

export interface IntegrationConnector {
  id: string;
  name: string;
  provider: string;
  category: 'ERP' | 'MENSAGERIA' | 'ASSINATURA' | 'SSO';
  description: string;
  icon: string;
  connected: boolean;
  lastSync: string | null;
  endpointUrl?: string;
}

export interface ApiKeyItem {
  id: string;
  name: string;
  prefix: string;
  environment: 'production' | 'sandbox';
  createdAt: string;
  lastUsedAt: string;
  scopes: string[];
}
