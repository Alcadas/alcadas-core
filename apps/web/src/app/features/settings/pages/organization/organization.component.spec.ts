import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { OrganizationComponent } from './organization.component';
import { SettingsService } from '../../services/settings.service';

describe('OrganizationComponent', () => {
  it('CA-46.1: apresenta o papel de Auditoria no cartão do departamento', async () => {
    const tenant = settingsService.activeTenant();
    const employee = { ...tenant.organization.employees[0], departmentId: 'dep-op', role: 'AUDITOR' as const };
    settingsService.tenants.set([{ ...tenant, organization: { ...tenant.organization, employees: [employee] } }]);
    component.activeTab.set('departments');
    component.toggleDepartmentExpansion('dep-op');
    await fixture.whenStable();

    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('[data-testid="member-role"]')?.textContent?.trim())
      .toBe('Auditoria');
  });
  it('CA-46.1: apresenta o papel de Auditoria na lista de funcionários', async () => {
    component.activeTab.set('employees');
    const tenant = settingsService.activeTenant();
    const employee = { ...tenant.organization.employees[0], role: 'AUDITOR' as const };
    settingsService.tenants.set([{ ...tenant, organization: { ...tenant.organization, employees: [employee] } }]);
    await fixture.whenStable();

    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('.employee-row .budget-caption')?.textContent?.trim())
      .toBe('Papel: Auditoria');
  });

  it.each([
    ['ATIVO', 'Ativo'],
    ['FERIAS', 'Férias'],
    ['INATIVO', 'Inativo'],
  ] as const)('CA-46.2: apresenta o status %s do funcionário como %s', async (status, rotulo) => {
    component.activeTab.set('employees');
    const tenant = settingsService.activeTenant();
    const employee = { ...tenant.organization.employees[0], status };
    settingsService.tenants.set([{ ...tenant, organization: { ...tenant.organization, employees: [employee] } }]);
    await fixture.whenStable();

    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('.employee-row [data-testid="status-badge"]')?.textContent?.trim())
      .toBe(rotulo);
  });

  it('CA-49.3: apresenta a mensagem de falha com a ação Tentar novamente', async () => {
    settingsService.erroCarregarTenants.set('Falha simulada de carregamento.');
    await fixture.whenStable();

    const element: HTMLElement = fixture.nativeElement;
    const retry = element.querySelector('button.tentar-novamente');
    expect(retry?.closest('[role="alert"]')?.textContent).toContain('Falha simulada de carregamento.');
    expect(retry?.textContent?.trim()).toBe('Tentar novamente');
  });

  it('CA-49.4: solicita nova carga ao clicar em Tentar novamente', async () => {
    const recarregar = jest.spyOn(settingsService, 'carregarOuSincronizarTenantsComBackend')
      .mockImplementation(() => settingsService.erroCarregarTenants.set(null));
    try {
      settingsService.erroCarregarTenants.set('Falha simulada de carregamento.');
      await fixture.whenStable();

      const element: HTMLElement = fixture.nativeElement;
      element.querySelector<HTMLButtonElement>('button.tentar-novamente')?.click();
      await fixture.whenStable();

      expect(recarregar).toHaveBeenCalledTimes(1);
      expect(element.querySelector('button.tentar-novamente')).toBeNull();
    } finally {
      recarregar.mockRestore();
    }
  });
  let component: OrganizationComponent;
  let fixture: ComponentFixture<OrganizationComponent>;
  let settingsService: SettingsService;

  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    await TestBed.configureTestingModule({
      imports: [OrganizationComponent],
      providers: [SettingsService, provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(OrganizationComponent);
    component = fixture.componentInstance;
    settingsService = TestBed.inject(SettingsService);
    fixture.detectChanges();
  });

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('deve criar o componente de organização', () => {
    expect(component).toBeTruthy();
  });

  it('sem seção definida na rota, abre a tela de Empresa', () => {
    expect(component.activeTab()).toBe('company');
    expect(component.header().title).toBe('Empresa');
  });

  it('não exibe mais barra de abas dentro da página', () => {
    expect((fixture.nativeElement as HTMLElement).querySelector('.settings-tabs-nav')).toBeNull();
  });

  it('ao editar um membro em Departamentos, navega para Funcionários com o id', () => {
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    component.editMemberById('emp-1');
    expect(navigate).toHaveBeenCalledWith(['/configuracoes/funcionarios'], {
      queryParams: { editar: 'emp-1' },
    });
  });

  it('ao adicionar colaborador num departamento, navega para Funcionários com o departamento', () => {
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    component.addEmployeeToDepartment('dep-fin');
    expect(navigate).toHaveBeenCalledWith(['/configuracoes/funcionarios'], {
      queryParams: { departamento: 'dep-fin' },
    });
  });

  describe('#116: cada rota exibe uma única seção', () => {
    function criarComRota(sections: string[], queryParams: Record<string, string> = {}) {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [OrganizationComponent],
        providers: [
          SettingsService,
          provideRouter([]),
          {
            provide: ActivatedRoute,
            useValue: { snapshot: { data: { sections }, queryParamMap: convertToParamMap(queryParams) } },
          },
        ],
      });
      const f = TestBed.createComponent(OrganizationComponent);
      f.detectChanges();
      return f;
    }

    it.each([
      ['company', 'Empresa'],
      ['departments', 'Departamentos'],
      ['employees', 'Funcionários'],
      ['policies', 'Políticas de alçada'],
    ])('rota com seção %s mostra o título %s', (section, titulo) => {
      const f = criarComRota([section]);
      expect(f.componentInstance.activeTab()).toBe(section);
      expect((f.nativeElement as HTMLElement).querySelector('h1')?.textContent).toContain(titulo);
    });

    it('Funcionários com ?editar=<id> já abre a edição desse funcionário', () => {
      const emp = TestBed.inject(SettingsService).organization().employees[0];
      const f = criarComRota(['employees'], { editar: emp.id });
      expect(f.componentInstance.isEmployeeFormOpen()).toBe(true);
      expect(f.componentInstance.editingEmployeeId()).toBe(emp.id);
    });

    it('Funcionários com ?departamento=<id> abre o cadastro já no departamento', () => {
      const f = criarComRota(['employees'], { departamento: 'dep-fin' });
      expect(f.componentInstance.isEmployeeFormOpen()).toBe(true);
      expect(f.componentInstance.editingEmployeeId()).toBeNull();
      expect(f.componentInstance.employeeForm.controls.departmentId.value).toBe('dep-fin');
    });
  });

  it('deve registrar um novo departamento', () => {
    const initialCount = settingsService.organization().departments.length;
    component.openNewDepartmentForm();
    component.deptForm.setValue({
      code: 'MKT',
      name: 'Marketing & Growth',
      costCenter: 'CC-701',
      monthlyBudget: 120000,
      managerName: 'Camila Borges',
      color: '#ec4899',
    });
    component.saveDepartment();

    expect(settingsService.organization().departments.length).toBe(
      initialCount + 1,
    );
    expect(component.isAddingDepartment()).toBe(false);
  });

  it('deve registrar um novo funcionário na organização', () => {
    const initialCount = settingsService.organization().employees.length;
    component.openNewEmployeeForm();
    component.employeeForm.setValue({
      employeeCode: 'STP-0999',
      fullName: 'Bruno Martins',
      email: 'bruno.martins@startop.com.br',
      phone: '+55 (11) 99999-1111',
      jobTitle: 'Coordenador de Compras',
      role: 'GERENTE',
      departmentId: 'dep-fin',
      approvalLimit: 40000,
      status: 'ATIVO',
    });
    component.saveEmployee();

    expect(settingsService.organization().employees.length).toBe(
      initialCount + 1,
    );
    expect(component.isEmployeeFormOpen()).toBe(false);
  });

  describe('#114: sem expor senha nem acesso à conta de terceiros', () => {
    const elemento = () => fixture.nativeElement as HTMLElement;

    it('a área de funcionários não repete o atalho para Delegações, que já está no menu', () => {
      component.activeTab.set('employees');
      fixture.detectChanges();

      expect(elemento().querySelector('a[href="/configuracoes/delegacoes"]')).toBeNull();
    });

    it('não preenche a senha atual ao editar e mostra o campo mascarado', () => {
      const emp = settingsService.organization().employees[0];
      settingsService.updateEmployee(emp.id, { password: 'senha-secreta-1' });
      component.activeTab.set('employees');
      component.editEmployee(settingsService.organization().employees[0]);
      fixture.detectChanges();

      expect(component.employeePassword()).toBe('');
      const campo = elemento().querySelector<HTMLInputElement>('#empPass');
      expect(campo?.type).toBe('password');
      expect(elemento().innerHTML).not.toContain('senha-secreta-1');
    });

    it('mantém a senha atual quando o campo fica em branco na edição', () => {
      const emp = settingsService.organization().employees[0];
      settingsService.updateEmployee(emp.id, { password: 'senha-secreta-1' });
      component.editEmployee(settingsService.organization().employees[0]);
      component.saveEmployee();

      const salvo = settingsService.organization().employees.find((e) => e.id === emp.id);
      expect(salvo?.password).toBe('senha-secreta-1');
    });

    it('troca a senha quando uma nova é informada na edição', () => {
      const emp = settingsService.organization().employees[0];
      component.editEmployee(emp);
      component.employeePassword.set('nova-senha-2');
      component.saveEmployee();

      const salvo = settingsService.organization().employees.find((e) => e.id === emp.id);
      expect(salvo?.password).toBe('nova-senha-2');
    });
  });

  it('deve atualizar as políticas de governança do projeto', () => {
    component.policiesForm.patchValue({
      autoApproveBelow: 1000,
      defaultSlaHours: 12,
    });
    component.savePolicies();

    expect(settingsService.organization().policies.autoApproveBelow).toBe(1000);
    expect(settingsService.organization().policies.defaultSlaHours).toBe(12);
  });

  describe('#116: membros do departamento (nome, cargo/papel, unidade), estado vazio e isolamento RNF07', () => {
    const elemento = () => fixture.nativeElement as HTMLElement;

    it('ao abrir um departamento com colaboradores, exibe nome, cargo/papel e unidade de cada membro', () => {
      component.activeTab.set('departments');
      component.toggleDepartmentExpansion('dep-op');
      fixture.detectChanges();

      const cards = elemento().querySelectorAll('[data-testid="dept-member-card"]');
      expect(cards.length).toBeGreaterThan(0);

      const primeiroNome = cards[0].querySelector('[data-testid="member-name"]')?.textContent?.trim();
      const primeiroCargo = cards[0].querySelector('[data-testid="member-job"]')?.textContent?.trim();
      const primeiroPapel = cards[0].querySelector('[data-testid="member-role"]')?.textContent?.trim();
      const primeiraUnidade = cards[0].querySelector('[data-testid="member-unit"]')?.textContent?.trim();

      expect(primeiroNome).toBeTruthy();
      expect(primeiroCargo).toBeTruthy();
      expect(primeiroPapel).toBeTruthy();
      expect(primeiraUnidade).toContain('Matriz Corporativa SP');
    });

    it('filtra e pagina membros dentro do departamento aberto', () => {
      component.activeTab.set('departments');
      component.toggleDepartmentExpansion('dep-op');
      component.setDeptMemberUnitFilter('Filial Curitiba');
      fixture.detectChanges();

      const cards = elemento().querySelectorAll('[data-testid="dept-member-card"]');
      expect(cards.length).toBe(1);
      expect(cards[0].textContent).toContain('Ana Clara Souza');
      expect(cards[0].textContent).toContain('Filial Curitiba');
    });

    it('exibe estado vazio claro quando o departamento não possui membros', () => {
      component.activeTab.set('departments');
      // dep-rh (Recursos Humanos) não possui membros alocados por padrão
      component.toggleDepartmentExpansion('dep-rh');
      fixture.detectChanges();

      const emptyBox = elemento().querySelector('[data-testid="dept-empty-members"]');
      expect(emptyBox).not.toBeNull();
      expect(emptyBox?.textContent).toContain(
        'Nenhum colaborador alocado neste departamento ainda.',
      );
    });

    it('respeita o isolamento por organização (RNF07) ao listar membros de departamento', () => {
      // Membros da Nagoya Corp (nag-dep-dir) não aparecem no tenant ativo startop
      const resultadoCruzado = settingsService.getDepartmentMembers('nag-dep-dir');
      expect(resultadoCruzado.items).toEqual([]);
      expect(resultadoCruzado.total).toBe(0);

      expect(() =>
        settingsService.getDepartmentMembers('nag-dep-dir', { tenantId: 'nagoya-corp' }),
      ).toThrow(/RNF07/);
    });
  });

  describe('#116: confirmação antes de remover', () => {
    const elemento = () => fixture.nativeElement as HTMLElement;

    it('não remove o departamento ao clicar em Remover, só abre a confirmação', () => {
      const dept = settingsService.organization().departments[0];
      const total = settingsService.organization().departments.length;
      component.activeTab.set('departments');
      component.askDeleteDepartment(dept);
      fixture.detectChanges();

      expect(settingsService.organization().departments.length).toBe(total);
      expect(elemento().querySelector('[role="alertdialog"]')?.textContent).toContain(dept.name);
    });

    it('remove o departamento só depois de confirmar', () => {
      const dept = settingsService.organization().departments[0];
      component.askDeleteDepartment(dept);
      component.confirmRemoval();

      expect(settingsService.organization().departments.some((d) => d.id === dept.id)).toBe(false);
      expect(component.pendingRemoval()).toBeNull();
    });

    it('cancelar mantém o departamento', () => {
      const dept = settingsService.organization().departments[0];
      component.askDeleteDepartment(dept);
      component.cancelRemoval();

      expect(settingsService.organization().departments.some((d) => d.id === dept.id)).toBe(true);
    });

    it('avisa quantos colaboradores ficam sem departamento', () => {
      const dept = settingsService.organization().departments.find((d) => d.id === 'dep-op');
      if (!dept) throw new Error('departamento dep-op ausente nos dados iniciais');
      component.askDeleteDepartment(dept);
      fixture.detectChanges();

      expect(elemento().querySelector('[data-testid="confirm-linked-warning"]')?.textContent).toContain('ficarão sem departamento');
    });

    it('também pede confirmação para remover funcionário', () => {
      const emp = settingsService.organization().employees[0];
      component.askDeleteEmployee(emp);
      expect(settingsService.organization().employees.some((e) => e.id === emp.id)).toBe(true);

      component.confirmRemoval();
      expect(settingsService.organization().employees.some((e) => e.id === emp.id)).toBe(false);
    });
  });

  describe('#116: cadastro de funcionário em pop-up', () => {
    const elemento = () => fixture.nativeElement as HTMLElement;

    it('ao clicar em Editar, abre o formulário como pop-up com os dados do funcionário', () => {
      const emp = settingsService.organization().employees[0];
      component.activeTab.set('employees');
      component.editEmployee(emp);
      fixture.detectChanges();

      const dialog = elemento().querySelector<HTMLFormElement>('form[role="dialog"]');
      expect(dialog).not.toBeNull();
      expect(dialog?.textContent).toContain('Editar Cadastro do Funcionário');
      expect(dialog?.querySelector<HTMLInputElement>('#empName')?.value).toBe(emp.fullName);
    });

    it('fechar o pop-up cancela a edição', () => {
      component.activeTab.set('employees');
      component.editEmployee(settingsService.organization().employees[0]);
      fixture.detectChanges();

      elemento().querySelector<HTMLButtonElement>('form[role="dialog"] button[aria-label="Fechar"]')?.click();
      fixture.detectChanges();

      expect(component.isEmployeeFormOpen()).toBe(false);
      expect(elemento().querySelector('form[role="dialog"]')).toBeNull();
    });
  });

  describe('#116: cadastro de departamento em pop-up', () => {
    const elemento = () => fixture.nativeElement as HTMLElement;

    it('ao clicar em Editar, abre o formulário como pop-up com os dados do departamento', () => {
      const dept = settingsService.organization().departments[0];
      component.activeTab.set('departments');
      component.editDepartment(dept);
      fixture.detectChanges();

      const dialog = elemento().querySelector<HTMLFormElement>('form[role="dialog"]');
      expect(dialog?.textContent).toContain('Editar Departamento');
      expect(dialog?.querySelector<HTMLInputElement>('#deptCode')?.value).toBe(dept.code);
    });

    it('fechar o pop-up cancela a edição sem alterar o departamento', () => {
      const dept = settingsService.organization().departments[0];
      component.activeTab.set('departments');
      component.editDepartment(dept);
      component.deptForm.controls.name.setValue('Nome alterado');
      fixture.detectChanges();

      elemento().querySelector<HTMLButtonElement>('form[role="dialog"] button[aria-label="Fechar"]')?.click();
      fixture.detectChanges();

      expect(component.isAddingDepartment()).toBe(false);
      expect(elemento().querySelector('form[role="dialog"]')).toBeNull();
      expect(settingsService.organization().departments[0].name).toBe(dept.name);
    });
  });
});
