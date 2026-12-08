import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { FilterBarComponent } from '../../../../shared/components/filter-bar/filter-bar.component';
import { CommonModule } from '@angular/common';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge.component';
import { rotuloDoPapel } from '../../../../core/auth/roles';
import { ActivatedRoute, Router } from '@angular/router';
import {
  FormBuilder,
  FormsModule,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { SettingsService } from '../../services/settings.service';
import {
  cnpjValidator,
  formatCep,
  formatCnpj,
} from '../../validators/cnpj.validator';
import { formatPhone, phoneValidator } from '../../validators/phone.validator';
import {
  DepartmentMemberView,
  EmployeeRoleType,
  EmployeeStatusType,
  OrganizationDepartment,
  OrganizationEmployee,
  PaginatedDepartmentMembers,
} from '../../models/organization.model';

export type OrganizationTabType =
  | 'company'
  | 'departments'
  | 'employees'
  | 'policies';

/** Título e descrição do cabeçalho de cada tela de Gestão corporativa (#116). */
const SECTION_HEADERS: Record<OrganizationTabType, { title: string; description: string; icon: string }> = {
  company: {
    title: 'Empresa',
    description: 'Dados cadastrais, fiscais e de contato da empresa.',
    icon: 'domain',
  },
  departments: {
    title: 'Departamentos',
    description: 'Departamentos, centros de custo e as pessoas de cada um.',
    icon: 'account_tree',
  },
  employees: {
    title: 'Funcionários',
    description: 'Cadastre funcionários e defina departamento, cargo e limite de aprovação.',
    icon: 'badge',
  },
  policies: {
    title: 'Políticas de alçada',
    description: 'Regras gerais de aprovação e compliance que valem para toda a empresa.',
    icon: 'policy',
  },
};

@Component({
  selector: 'app-organization',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, FormsModule, StatusBadgeComponent, FilterBarComponent],
  templateUrl: './organization.component.html',
  styleUrl: './organization.component.scss',
})
export class OrganizationComponent {
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly settingsService = inject(SettingsService);

  /** Cada rota (empresa, departamentos, funcionários, políticas) exibe uma única seção. */
  readonly activeTab = signal<OrganizationTabType>(
    (this.route.snapshot.data['sections'] as OrganizationTabType[] | undefined)?.[0] ?? 'company',
  );
  readonly header = computed(() => SECTION_HEADERS[this.activeTab()]);
  readonly savedMessage = signal<string | null>(null);
  readonly employeePassword = signal('123456');

  // Estado de Departamentos
  readonly isAddingDepartment = signal(false);
  readonly editingDepartmentId = signal<string | null>(null);
  readonly expandedDepartmentId = signal<string | null>(null);
  readonly deptError = signal('');
  readonly deptMemberSearch = signal('');
  readonly deptMemberUnitFilter = signal('TODAS');
  readonly deptMemberRoleFilter = signal('TODOS');
  readonly deptMemberPage = signal(1);
  readonly deptMemberLimit = signal(6);

  readonly deptColors = [
    '#644ef3',
    '#10b981',
    '#f59e0b',
    '#ec4899',
    '#0284c7',
    '#0f172a',
  ];

  readonly deptForm = this.fb.nonNullable.group({
    code: ['', [Validators.required, Validators.maxLength(5)]],
    name: ['', Validators.required],
    costCenter: ['', Validators.required],
    monthlyBudget: [100000, [Validators.required, Validators.min(0)]],
    managerName: ['', Validators.required],
    color: ['#644ef3'],
  });

  // Estado de Funcionários
  readonly employeeSearch = signal('');
  readonly employeeDeptFilter = signal('TODOS');
  readonly isEmployeeFormOpen = signal(false);
  readonly editingEmployeeId = signal<string | null>(null);
  readonly employeeError = signal('');

  readonly employeeRoles: { value: EmployeeRoleType; label: string }[] = [
    { value: 'SOLICITANTE', label: 'Solicitante' },
    { value: 'ANALISTA', label: 'Analista Validador' },
    { value: 'GERENTE', label: 'Gerente Aprovador' },
    { value: 'DIRETOR', label: 'Diretor Executivo' },
    { value: 'CFO', label: 'CFO / Comitê Financeiro' },
    { value: 'ADMINISTRADOR', label: 'Administrador Geral' },
    { value: 'AUDITOR', label: 'Auditor & Compliance' },
  ];

  readonly employeeForm = this.fb.nonNullable.group({
    employeeCode: ['STP-0210', Validators.required],
    fullName: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    phone: ['', phoneValidator],
    jobTitle: ['', Validators.required],
    role: ['GERENTE' as EmployeeRoleType, Validators.required],
    departmentId: ['dep-fin', Validators.required],
    approvalLimit: [25000, [Validators.required, Validators.min(0)]],
    status: ['ATIVO' as EmployeeStatusType, Validators.required],
  });

  readonly org = this.settingsService.organization;

  readonly filteredEmployees = computed(() => {
    const q = this.employeeSearch().trim().toLowerCase();
    const dept = this.employeeDeptFilter();
    return this.org().employees.filter((emp) => {
      const matchesDept = dept === 'TODOS' || emp.departmentId === dept;
      const matchesQuery =
        !q ||
        emp.fullName.toLowerCase().includes(q) ||
        emp.email.toLowerCase().includes(q) ||
        emp.employeeCode.toLowerCase().includes(q) ||
        emp.jobTitle.toLowerCase().includes(q);
      return matchesDept && matchesQuery;
    });
  });

  // Formulário 1: Dados da Empresa
  readonly companyForm = this.fb.nonNullable.group({
    tradeName: [this.org().tradeName, Validators.required],
    legalName: [this.org().legalName, Validators.required],
    cnpj: [this.org().cnpj, [Validators.required, cnpjValidator]],
    stateRegistration: [this.org().stateRegistration],
    taxRegime: [this.org().taxRegime],
    corporateEmail: [
      this.org().corporateEmail,
      [Validators.required, Validators.email],
    ],
    corporatePhone: [this.org().corporatePhone, phoneValidator],
    website: [this.org().website],
    address: this.fb.nonNullable.group({
      zip: [
        this.org().address.zip,
        [Validators.required, Validators.pattern(/^\d{5}-\d{3}$/)],
      ],
      street: [this.org().address.street, Validators.required],
      number: [this.org().address.number, Validators.required],
      complement: [this.org().address.complement],
      district: [this.org().address.district],
      city: [this.org().address.city, Validators.required],
      state: [
        this.org().address.state,
        [Validators.required, Validators.pattern(/^[A-Za-z]{2}$/)],
      ],
    }),
  });

  // Formulário 4: Políticas do Projeto
  readonly policiesForm = this.fb.nonNullable.group({
    defaultCurrency: [this.org().policies.defaultCurrency],
    autoApproveBelow: [
      this.org().policies.autoApproveBelow,
      [Validators.required, Validators.min(0)],
    ],
    defaultSlaHours: [
      this.org().policies.defaultSlaHours,
      [Validators.required, Validators.min(1)],
    ],
    autoEscalateOnSla: [this.org().policies.autoEscalateOnSla],
    strictSod: [this.org().policies.strictSod],
    requireCryptographicSignature: [
      this.org().policies.requireCryptographicSignature,
    ],
    dualApprovalThreshold: [
      this.org().policies.dualApprovalThreshold,
      [Validators.required, Validators.min(0)],
    ],
    minQuotesCount: [
      this.org().policies.minQuotesCount,
      [Validators.required, Validators.min(1)],
    ],
    minQuotesThreshold: [
      this.org().policies.minQuotesThreshold,
      [Validators.required, Validators.min(0)],
    ],
    requireCostCenterOnRequests: [
      this.org().policies.requireCostCenterOnRequests,
    ],
    auditRetentionYears: [
      this.org().policies.auditRetentionYears,
      [Validators.required, Validators.min(1)],
    ],
  });

  constructor() {
    effect(() => {
      const current = this.org();
      this.companyForm.patchValue(
        {
          tradeName: current.tradeName,
          legalName: current.legalName,
          cnpj: current.cnpj,
          stateRegistration: current.stateRegistration,
          taxRegime: current.taxRegime,
          corporateEmail: current.corporateEmail,
          corporatePhone: current.corporatePhone,
          website: current.website,
          address: current.address,
        },
        { emitEvent: false },
      );
      this.policiesForm.patchValue(current.policies, { emitEvent: false });
    });

    if (this.activeTab() === 'employees') {
      this.applyEmployeeQueryParams();
    }

    // Leva o foco para o modal de confirmação assim que ele abre (Esc e Tab funcionam direto).
    effect(() => this.confirmDialog()?.nativeElement.focus());
    effect(() => this.employeeDialog()?.nativeElement.focus());
    effect(() => this.departmentDialog()?.nativeElement.focus());
  }

  /** Abre o formulário vindo de Departamentos: `?editar=<id>` ou `?departamento=<id>`. */
  private applyEmployeeQueryParams(): void {
    const params = this.route.snapshot.queryParamMap;
    const editId = params.get('editar');
    const deptId = params.get('departamento');
    if (editId) {
      const emp = this.org().employees.find((e) => e.id === editId);
      if (emp) this.editEmployee(emp);
    } else if (deptId) {
      this.openNewEmployeeForm();
      this.employeeForm.controls.departmentId.setValue(deptId);
    }
  }

  addEmployeeToDepartment(deptId: string): void {
    void this.router.navigate(['/configuracoes/funcionarios'], {
      queryParams: { departamento: deptId },
    });
  }

  maskEmployeePhone(): void {
    const ctrl = this.employeeForm.controls.phone;
    ctrl.setValue(formatPhone(ctrl.value), { emitEvent: false });
  }

  maskCorporatePhone(): void {
    const ctrl = this.companyForm.controls.corporatePhone;
    ctrl.setValue(formatPhone(ctrl.value), { emitEvent: false });
  }

  maskCnpjInput(): void {
    const ctrl = this.companyForm.controls.cnpj;
    ctrl.setValue(formatCnpj(ctrl.value), { emitEvent: false });
  }

  maskCepInput(): void {
    const ctrl = this.companyForm.controls.address.controls.zip;
    ctrl.setValue(formatCep(ctrl.value), { emitEvent: false });
  }

  saveCompany(): void {
    if (this.companyForm.invalid) {
      this.companyForm.markAllAsTouched();
      return;
    }
    this.settingsService.updateCompanyDetails(this.companyForm.getRawValue());
    this.companyForm.markAsPristine();
    this.showFeedback('Dados corporativos da empresa salvos com sucesso.');
  }

  discardCompany(): void {
    const current = this.org();
    this.companyForm.reset({
      tradeName: current.tradeName,
      legalName: current.legalName,
      cnpj: current.cnpj,
      stateRegistration: current.stateRegistration,
      taxRegime: current.taxRegime,
      corporateEmail: current.corporateEmail,
      corporatePhone: current.corporatePhone,
      website: current.website,
      address: current.address,
    });
    this.savedMessage.set(null);
  }

  // --- Gestão de Departamentos ---
  openNewDepartmentForm(): void {
    this.editingDepartmentId.set(null);
    this.deptForm.reset({
      code: '',
      name: '',
      costCenter: `CC-${Math.floor(100 + Math.random() * 899)}`,
      monthlyBudget: 150000,
      managerName: '',
      color: '#644ef3',
    });
    this.deptError.set('');
    this.isAddingDepartment.set(true);
  }

  editDepartment(dept: OrganizationDepartment): void {
    this.editingDepartmentId.set(dept.id);
    this.deptForm.reset({
      code: dept.code,
      name: dept.name,
      costCenter: dept.costCenter,
      monthlyBudget: dept.monthlyBudget,
      managerName: dept.managerName,
      color: dept.color,
    });
    this.deptError.set('');
    this.isAddingDepartment.set(true);
  }

  cancelDepartmentForm(): void {
    this.isAddingDepartment.set(false);
    this.editingDepartmentId.set(null);
    this.deptError.set('');
  }

  saveDepartment(): void {
    if (this.deptForm.invalid) {
      this.deptForm.markAllAsTouched();
      this.deptError.set('Preencha todos os campos obrigatórios do departamento.');
      return;
    }
    const raw = this.deptForm.getRawValue();
    const editingId = this.editingDepartmentId();
    const duplicate = this.org().departments.some(
      (d) =>
        d.id !== editingId &&
        d.name.trim().toLowerCase() === raw.name.trim().toLowerCase(),
    );
    if (duplicate) {
      this.deptError.set('Já existe um departamento registrado com este nome.');
      return;
    }

    if (editingId) {
      this.settingsService.updateDepartment(editingId, {
        ...raw,
        code: raw.code.toUpperCase(),
      });
      this.showFeedback('Departamento atualizado com sucesso.');
    } else {
      this.settingsService.addDepartment({
        ...raw,
        code: raw.code.toUpperCase(),
      });
      this.showFeedback('Novo departamento registrado na organização.');
    }
    this.cancelDepartmentForm();
  }

  /** Item aguardando confirmação no modal "Tem certeza que deseja remover?". */
  private readonly confirmDialog = viewChild<ElementRef<HTMLElement>>('confirmDialog');
  private readonly employeeDialog = viewChild<ElementRef<HTMLElement>>('employeeDialog');
  private readonly departmentDialog = viewChild<ElementRef<HTMLElement>>('departmentDialog');

  readonly pendingRemoval = signal<{
    kind: 'department' | 'employee';
    id: string;
    name: string;
    linkedEmployees: number;
  } | null>(null);

  askDeleteDepartment(dept: OrganizationDepartment): void {
    this.pendingRemoval.set({
      kind: 'department',
      id: dept.id,
      name: dept.name,
      linkedEmployees: this.employeesCountByDept(dept.id),
    });
  }

  askDeleteEmployee(emp: OrganizationEmployee): void {
    this.pendingRemoval.set({ kind: 'employee', id: emp.id, name: emp.fullName, linkedEmployees: 0 });
  }

  cancelRemoval(): void {
    this.pendingRemoval.set(null);
  }

  confirmRemoval(): void {
    const pending = this.pendingRemoval();
    if (!pending) return;
    if (pending.kind === 'department') {
      this.deleteDepartment(pending.id);
    } else {
      this.deleteEmployee(pending.id);
    }
    this.pendingRemoval.set(null);
  }

  deleteDepartment(id: string): void {
    this.settingsService.removeDepartment(id);
    this.showFeedback('Departamento removido.');
  }

  // --- Gestão de Funcionários ---
  openNewEmployeeForm(): void {
    this.editingEmployeeId.set(null);
    const nextNum = 210 + this.org().employees.length;
    const defaultDept = this.org().departments[0]?.id ?? '';
    this.employeeForm.reset({
      employeeCode: `STP-0${nextNum}`,
      fullName: '',
      email: '',
      phone: '',
      jobTitle: '',
      role: 'SOLICITANTE',
      departmentId: defaultDept,
      approvalLimit: 0,
      status: 'ATIVO',
    });
    this.employeePassword.set('123456');
    this.employeeError.set('');
    this.isEmployeeFormOpen.set(true);
  }

  editEmployee(emp: OrganizationEmployee): void {
    this.editingEmployeeId.set(emp.id);
    this.employeeForm.reset({
      employeeCode: emp.employeeCode,
      fullName: emp.fullName,
      email: emp.email,
      phone: emp.phone,
      jobTitle: emp.jobTitle,
      role: emp.role,
      departmentId: emp.departmentId,
      approvalLimit: emp.approvalLimit,
      status: emp.status,
    });
    // A senha atual nunca volta para a tela: campo vazio na edição mantém a senha existente.
    this.employeePassword.set('');
    this.employeeError.set('');
    this.isEmployeeFormOpen.set(true);
  }

  cancelEmployeeForm(): void {
    this.isEmployeeFormOpen.set(false);
    this.editingEmployeeId.set(null);
    this.employeeError.set('');
  }

  saveEmployee(): void {
    if (this.employeeForm.invalid) {
      this.employeeForm.markAllAsTouched();
      this.employeeError.set('Verifique os campos obrigatórios do funcionário.');
      return;
    }
    const val = this.employeeForm.getRawValue();
    const editingId = this.editingEmployeeId();
    const deptObj = this.org().departments.find((d) => d.id === val.departmentId);
    const departmentName = deptObj ? deptObj.name : 'Geral';
    const novaSenha = this.employeePassword().trim();

    if (editingId) {
      this.settingsService.updateEmployee(editingId, {
        ...val,
        departmentName,
        ...(novaSenha ? { password: novaSenha } : {}),
      });
      this.showFeedback('Cadastro e credenciais do funcionário atualizados.');
    } else {
      this.settingsService.addEmployee({
        ...val,
        departmentName,
        password: novaSenha || '123456',
      });
      this.showFeedback('Funcionário registrado com sucesso e sincronizado com Delegações.');
    }
    this.cancelEmployeeForm();
  }

  deleteEmployee(id: string): void {
    this.settingsService.removeEmployee(id);
    this.showFeedback('Funcionário removido do quadro ativo.');
  }

  // --- Políticas do Projeto ---
  savePolicies(): void {
    if (this.policiesForm.invalid) {
      this.policiesForm.markAllAsTouched();
      return;
    }
    this.settingsService.updatePolicies(this.policiesForm.getRawValue());
    this.policiesForm.markAsPristine();
    this.showFeedback('Políticas de governança do projeto atualizadas.');
  }

  toggleDepartmentExpansion(deptId: string): void {
    this.expandedDepartmentId.update((curr) => {
      const next = curr === deptId ? null : deptId;
      this.deptMemberSearch.set('');
      this.deptMemberUnitFilter.set('TODAS');
      this.deptMemberRoleFilter.set('TODOS');
      this.deptMemberPage.set(1);
      return next;
    });
  }

  getDepartmentEmployees(deptId: string): OrganizationEmployee[] {
    return this.org().employees.filter((emp) => emp.departmentId === deptId);
  }

  getDepartmentMembersPaginated(deptId: string): PaginatedDepartmentMembers {
    return this.settingsService.getDepartmentMembers(deptId, {
      search: this.deptMemberSearch(),
      unit: this.deptMemberUnitFilter() === 'TODAS' ? undefined : this.deptMemberUnitFilter(),
      role: this.deptMemberRoleFilter() === 'TODOS' ? undefined : this.deptMemberRoleFilter(),
      page: this.deptMemberPage(),
      limit: this.deptMemberLimit(),
    });
  }

  getEmployeeUnit(
    emp: Pick<OrganizationEmployee, 'unit' | 'departmentId'> | DepartmentMemberView,
    dept?: OrganizationDepartment,
  ): string {
    if (emp.unit?.trim()) {
      return emp.unit.trim();
    }
    const resolvedDept =
      dept ?? this.org().departments.find((d) => d.id === emp.departmentId);
    if (resolvedDept?.units?.length) {
      return resolvedDept.units[0];
    }
    return 'Matriz Corporativa SP';
  }

  getDepartmentAvailableUnits(dept: OrganizationDepartment): string[] {
    const unitsSet = new Set<string>(dept.units ?? []);
    for (const emp of this.getDepartmentEmployees(dept.id)) {
      unitsSet.add(this.getEmployeeUnit(emp, dept));
    }
    if (unitsSet.size === 0) {
      unitsSet.add('Matriz Corporativa SP');
    }
    return Array.from(unitsSet);
  }

  setDeptMemberSearch(term: string): void {
    this.deptMemberSearch.set(term);
    this.deptMemberPage.set(1);
  }

  setDeptMemberUnitFilter(unit: string): void {
    this.deptMemberUnitFilter.set(unit);
    this.deptMemberPage.set(1);
  }

  setDeptMemberRoleFilter(role: string): void {
    this.deptMemberRoleFilter.set(role);
    this.deptMemberPage.set(1);
  }

  changeDeptMemberPage(nextPage: number, totalPages: number): void {
    if (nextPage >= 1 && nextPage <= totalPages) {
      this.deptMemberPage.set(nextPage);
    }
  }

  editMemberById(memberId: string): void {
    void this.router.navigate(['/configuracoes/funcionarios'], {
      queryParams: { editar: memberId },
    });
  }

  employeesCountByDept(deptId: string): number {
    return this.org().employees.filter((e) => e.departmentId === deptId).length;
  }

  employeeInitials(name: string): string {
    return name
      .split(' ')
      .filter(Boolean)
      .map((p) => p[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
  }

  readonly rotuloDoPapel = rotuloDoPapel;

  invalid(ctrl: { touched: boolean; invalid: boolean }): boolean {
    return ctrl.touched && ctrl.invalid;
  }

  private showFeedback(msg: string): void {
    this.savedMessage.set(msg);
  }
}
