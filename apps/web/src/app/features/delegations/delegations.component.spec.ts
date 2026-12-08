import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SettingsService } from '../settings/services/settings.service';
import { DelegationsComponent } from './delegations.component';

describe('DelegationsComponent', () => {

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
  let component: DelegationsComponent;
  let fixture: ComponentFixture<DelegationsComponent>;
  let settingsService: SettingsService;

  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    await TestBed.configureTestingModule({
      imports: [DelegationsComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(DelegationsComponent);
    component = fixture.componentInstance;
    settingsService = TestBed.inject(SettingsService);
    fixture.detectChanges();
  });

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('deve criar o componente de delegações', () => {
    expect(component).toBeTruthy();
  });

  it('deve inicializar com profissoes e perfis mockados', () => {
    expect(component.profissoes.length).toBeGreaterThan(0);
    expect(component.perfis.length).toBeGreaterThan(0);
  });

  it('deve paginar os perfis corretamente', () => {
    const totalPaginas = component.totalPaginas;
    expect(totalPaginas).toBeGreaterThanOrEqual(1);

    if (totalPaginas > 1) {
      component.mudarPagina(2);
      expect(component.pagina).toBe(2);
    }
  });

  it('deve abrir modal de nova profissao e fechar', () => {
    component.abrirNovaProfissao();
    expect(component.modalProfissaoAberto).toBe(true);
    expect(component.editandoProfissaoId).toBeNull();

    component.fecharModais();
    expect(component.modalProfissaoAberto).toBe(false);
  });

  it('deve abrir modal de novo perfil e fechar', () => {
    component.abrirNovoPerfil();
    expect(component.modalPerfilAberto).toBe(true);
    expect(component.editandoPerfilId).toBeNull();

    component.fecharModais();
    expect(component.modalPerfilAberto).toBe(false);
  });

  it('deve visualizar perfil e permissões', () => {
    const perfil = component.perfis[0];
    component.abrirVisualizacao(perfil);
    expect(component.perfilVisualizado).toBe(perfil);

    const permissoes = component.funcionalidadesDaProfissao(perfil.profissaoId);
    expect(Array.isArray(permissoes)).toBe(true);
  });

  it('deve alternar permissão de uma profissão', () => {
    const prof = component.profissoes[0];
    const initialChecked = component.temFuncionalidade(prof, 'trilha');
    component.alternarFuncionalidade(prof, 'trilha');
    const updatedProf = component.profissoes.find((p) => p.id === prof.id);
    expect(updatedProf).toBeDefined();
    if (updatedProf) {
      expect(component.temFuncionalidade(updatedProf, 'trilha')).toBe(!initialChecked);
    }
  });

  describe('#114: sem acesso à conta de terceiros', () => {
    const elemento = () => fixture.nativeElement as HTMLElement;

    it('não mostra o botão de entrar como outro funcionário', () => {
      expect(elemento().querySelector('[title*="Entrar como"]')).toBeNull();
      const icones = Array.from(elemento().querySelectorAll('.material-symbols-rounded')).map((i) => i.textContent?.trim());
      expect(icones).not.toContain('login');
    });

    it('não mostra a coluna nem o valor da senha dos funcionários', () => {
      const cabecalhos = Array.from(elemento().querySelectorAll('th')).map((th) => th.textContent?.trim());
      expect(cabecalhos).not.toContain('Senha');

      // Nenhuma célula da tabela pode conter exatamente a senha de um funcionário.
      const senhas = component.perfis.map((p) => p.senha).filter((s): s is string => !!s);
      expect(senhas.length).toBeGreaterThan(0);
      const celulas = Array.from(elemento().querySelectorAll('td')).map((td) => td.textContent?.trim());
      for (const senha of senhas) {
        expect(celulas).not.toContain(senha);
      }
    });

    it('mantém as ações de ver permissões, editar e excluir', () => {
      const titulos = Array.from(elemento().querySelectorAll('.col-acoes [title]')).map((b) => b.getAttribute('title'));
      expect(titulos).toEqual(expect.arrayContaining(['Ver permissões', 'Editar funcionário', 'Excluir']));
    });
  });

  it('deve gerar iniciais do nome corretamente', () => {
    expect(component.iniciais('Ana Souza')).toBe('AS');
    expect(component.iniciais('Carlos Lima')).toBe('CL');
    expect(component.iniciais('Carlos')).toBe('C');
  });

  it('deve permitir cadastrar novo perfil escolhendo o departamento de RH', () => {
    component.abrirNovoPerfil();
    component.nome = 'Juliana RH';
    component.email = 'juliana.rh@startop.com.br';
    component.cargoPerfil = 'Analista de RH';
    component.profissaoId = component.profissoes[0].id;

    const deptRh = component.departamentos.find((d) => d.id === 'dep-rh') || component.departamentos[0];
    component.departamentoId = deptRh.id;

    component.salvarPerfil();

    expect(component.erro).toBe('');
    const criado = component.perfis.find((p) => p.email === 'juliana.rh@startop.com.br');
    expect(criado).toBeDefined();
    expect(criado?.departamento).toBe(deptRh.name);
    expect(criado?.departamentoId).toBe(deptRh.id);
  });

  it('deve recusar salvar perfil sem departamento selecionado', () => {
    component.abrirNovoPerfil();
    component.nome = 'Sem Depto';
    component.email = 'sem.depto@startop.com.br';
    component.profissaoId = component.profissoes[0].id;
    component.departamentoId = null;

    component.salvarPerfil();

    expect(component.erro).toBe('Selecione um departamento.');
  });

  it('deve permitir editar perfil e alterar seu departamento', () => {
    const perfil = component.perfis[0];
    component.abrirEdicaoPerfil(perfil);

    const novoDept = component.departamentos.find((d) => d.id !== perfil.departamentoId) ?? component.departamentos[0];
    component.departamentoId = novoDept.id;

    component.salvarPerfil();

    const atualizado = component.perfis.find((p) => p.id === perfil.id);
    expect(atualizado?.departamentoId).toBe(novoDept.id);
    expect(atualizado?.departamento).toBe(novoDept.name);
  });

  describe('#114: cargo/papel único na área de funcionários e validação SoD (RF01, RF04, RN12)', () => {
    const elemento = () => fixture.nativeElement as HTMLElement;

    it('não renderiza seletor inline de cargo/profissão na tabela de delegações (apenas exibe o papel definido em Funcionários)', () => {
      expect(elemento().querySelector('select.select-profissao-inline')).toBeNull();
      const badges = elemento().querySelectorAll('[data-testid="badge-papel-funcionario"]');
      expect(badges.length).toBeGreaterThan(0);
      expect(badges[0].textContent?.trim()).toBe(
        component.nomeDaProfissao(component.perfisDaPagina[0].profissaoId),
      );
    });

    it('bloqueia tentativa de alterar cargo/papel diretamente pela tela de delegação', () => {
      const perfil = component.perfis[0];
      const profissaoOriginal = perfil.profissaoId;
      const empOriginal = settingsService
        .organization()
        .employees.find((e) => e.id === perfil.employeeId);

      component.trocarProfissaoDireto(perfil, 2);

      expect(component.erro).toContain('editável apenas na área de Funcionários');
      expect(component.perfis[0].profissaoId).toBe(profissaoOriginal);
      const empDepois = settingsService
        .organization()
        .employees.find((e) => e.id === perfil.employeeId);
      expect(empDepois?.role).toBe(empOriginal?.role);
    });

    it('reflete automaticamente em Delegações a alteração de papel feita na área de Funcionários (fonte única)', () => {
      const emp = settingsService.organization().employees.find((e) => e.role === 'SOLICITANTE');
      expect(emp).toBeDefined();
      if (!emp) return;

      settingsService.updateEmployee(emp.id, { role: 'GERENTE' });
      fixture.detectChanges();

      const perfilAtualizado = component.perfis.find((p) => p.employeeId === emp.id);
      expect(perfilAtualizado).toBeDefined();
      if (!perfilAtualizado) return;
      expect(component.nomeDaProfissao(perfilAtualizado.profissaoId)).toBe('Gerente Aprovador');
    });

    it('bloqueia conflito de papéis (SoD) ao tentar acumular emissão de solicitações e aprovação em profissão não-admin', () => {
      const profGerente = component.profissoes.find((p) => p.nome === 'Gerente Aprovador');
      expect(profGerente).toBeDefined();
      if (!profGerente) return;

      component.alternarFuncionalidade(profGerente, 'solicitacoes');

      expect(component.erro).toContain('Conflito de Segregação de Funções (SoD)');
      const aposTentativa = component.profissoes.find((p) => p.id === profGerente.id);
      expect(aposTentativa?.funcionalidades).not.toContain('solicitacoes');
    });

    it('bloqueia salvar profissão no modal com conflito de papéis (SoD)', () => {
      const profSolicitante = component.profissoes.find((p) => p.nome === 'Engenheiro');
      expect(profSolicitante).toBeDefined();
      if (!profSolicitante) return;

      component.abrirEdicaoProfissao(profSolicitante);
      component.alternarNoForm('minhas_aprovacoes');
      component.salvarProfissao();

      expect(component.erro).toContain('Conflito de Segregação de Funções (SoD)');
      expect(component.modalProfissaoAberto).toBe(true);
    });

    it('valida conflito de papéis (SoD) em delegação entre funcionários usando a fonte única de Funcionários', () => {
      const gerente = settingsService.organization().employees.find((e) => e.role === 'GERENTE');
      const diretor = settingsService.organization().employees.find((e) => e.role === 'DIRETOR');
      const solicitante = settingsService
        .organization()
        .employees.find((e) => e.role === 'SOLICITANTE');
      const auditor = settingsService.organization().employees.find((e) => e.role === 'AUDITOR');
      expect(gerente && diretor && solicitante && auditor).toBeTruthy();
      if (!gerente || !diretor || !solicitante || !auditor) return;

      // Delegação para si mesmo -> bloqueada por SoD
      const autoDelegacao = component.validarDelegacaoEntreFuncionarios(gerente.id, gerente.id);
      expect(autoDelegacao.valido).toBe(false);
      expect(autoDelegacao.motivo).toContain('si mesmo');

      // Delegação de aprovador para solicitante -> bloqueada por conflito de papéis (SoD)
      const paraSolicitante = component.validarDelegacaoEntreFuncionarios(
        diretor.id,
        solicitante.id,
      );
      expect(paraSolicitante.valido).toBe(false);
      expect(paraSolicitante.motivo).toContain('Solicitante');

      // Delegação para auditor -> bloqueada por conflito de papéis (SoD)
      const paraAuditor = component.validarDelegacaoEntreFuncionarios(diretor.id, auditor.id);
      expect(paraAuditor.valido).toBe(false);
      expect(paraAuditor.motivo).toContain('Auditor');

      // Delegação entre papéis aprovadores compatíveis -> permitida
      const entreAprovadores = component.validarDelegacaoEntreFuncionarios(diretor.id, gerente.id);
      expect(entreAprovadores.valido).toBe(true);
      expect(component.erro).toBe('');
    });
  });
});
