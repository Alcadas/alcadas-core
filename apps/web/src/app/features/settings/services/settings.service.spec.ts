import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { APP_CONFIG } from '../../../core/config/app-config';
import { CONFIG_DE_TESTE } from '../../../core/testing/test-config';
import {
  SettingsService,
  criarProfissoesPadrao,
  mapearRoleParaCargoPadrao,
  mapearRoleParaLimitePadrao,
  mapearRoleParaProfissaoId,
  obterFuncionalidadesPadraoPorRole,
  reconciliarCargoUnicoFuncionario,
  validarConflitoPapelDelegacao,
  validarConflitoSodProfissao,
  LIMITE_DELIBERACOES_NO_HISTORICO,
} from './settings.service';

describe('SettingsService - RBAC & SoD (RN03 / RF01 / ADR-007)', () => {
  let service: SettingsService;

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: APP_CONFIG, useValue: CONFIG_DE_TESTE },
      ],
    });
    service = TestBed.inject(SettingsService);
  });

  afterEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  describe('edições de "Meus dados"', () => {
    const sessao = { tenantId: 'startop', email: 'aninha@startop.com.br', role: 'DIRETOR', name: 'Aninha' };

    it('mantém nome e cor do avatar salvos depois de sincronizar o login de novo', () => {
      service.syncSessionContext(sessao);
      service.updateUserProfile({ displayName: 'Ana C.', fullName: 'Ana Clara', avatarColor: '#e11d48' });

      // Simula recarregar a página: o login sobrescreve o perfil e as edições são reaplicadas.
      service.syncSessionContext(sessao);

      expect(service.userProfile().displayName).toBe('Ana C.');
      expect(service.userProfile().fullName).toBe('Ana Clara');
      expect(service.userProfile().avatarColor).toBe('#e11d48');
    });

    it('não aplica as edições de uma conta em outra', () => {
      service.syncSessionContext(sessao);
      service.updateUserProfile({ displayName: 'Ana C.' });

      service.syncSessionContext({ ...sessao, email: 'outra@startop.com.br', name: 'Outra Pessoa' });

      expect(service.userProfile().displayName).not.toBe('Ana C.');
    });
  });

  describe('"Últimas Deliberações Assinadas" em Minha alçada', () => {
    const sessao = { tenantId: 'startop', email: 'aninha@startop.com.br', role: 'DIRETOR', name: 'Aninha' };
    const deliberacao = (code: string) => ({
      code,
      title: 'Compra de notebooks',
      department: 'TI',
      amount: 12000,
      action: 'APROVADA' as const,
      date: '01/12/2026, 15:00:00',
      hash: 'abc...def',
    });

    it('mostra a deliberação mais recente primeiro e mantém depois de sincronizar o login de novo', () => {
      service.syncSessionContext(sessao);
      service.registrarDeliberacaoAssinada(deliberacao('#SOL-1'));
      service.registrarDeliberacaoAssinada(deliberacao('#SOL-2'));

      service.syncSessionContext(sessao);

      expect(service.userProfile().recentApprovals.map((d) => d.code)).toEqual(['#SOL-2', '#SOL-1']);
    });

    it('guarda no máximo o limite de deliberações', () => {
      service.syncSessionContext(sessao);
      for (let i = 0; i < LIMITE_DELIBERACOES_NO_HISTORICO + 5; i++) {
        service.registrarDeliberacaoAssinada(deliberacao(`#SOL-${i}`));
      }
      expect(service.userProfile().recentApprovals).toHaveLength(LIMITE_DELIBERACOES_NO_HISTORICO);
    });

    it('não mostra as deliberações de uma conta em outra', () => {
      service.syncSessionContext(sessao);
      service.registrarDeliberacaoAssinada(deliberacao('#SOL-1'));

      service.syncSessionContext({ ...sessao, email: 'outra@startop.com.br', name: 'Outra Pessoa' });

      expect(service.userProfile().recentApprovals).toEqual([]);
    });
  });

  describe('obterFuncionalidadesPadraoPorRole', () => {
    it('SOLICITANTE deve ter apenas dashboard e solicitacoes', () => {
      const features = obterFuncionalidadesPadraoPorRole('SOLICITANTE');
      expect(features).toEqual(['dashboard', 'solicitacoes']);
      expect(features).not.toContain('minhas_aprovacoes');
      expect(features).not.toContain('meus_fluxos');
      expect(features).not.toContain('minhas_regras');
      expect(features).not.toContain('organizacao');
      expect(features).not.toContain('delegacoes');
    });

    it('APROVADOR_N2 (Gerente) deve ter dashboard, minhas_aprovacoes e meus_fluxos, sem emissão de solicitações (SoD)', () => {
      const features = obterFuncionalidadesPadraoPorRole('APROVADOR_N2');
      expect(features).toEqual(['dashboard', 'minhas_aprovacoes', 'meus_fluxos']);
      expect(features).not.toContain('solicitacoes');
      expect(features).not.toContain('minhas_regras');
      expect(features).not.toContain('organizacao');
    });

    it('GERENTE deve mapear para as mesmas permissões de APROVADOR_N2', () => {
      const features = obterFuncionalidadesPadraoPorRole('GERENTE');
      expect(features).toEqual(['dashboard', 'minhas_aprovacoes', 'meus_fluxos']);
    });

    it('DIRETOR_CFO deve ter aprovação, fluxos, regras, auditoria e gestão corporativa, sem emitir solicitações (SoD)', () => {
      const features = obterFuncionalidadesPadraoPorRole('DIRETOR_CFO');
      expect(features).toContain('dashboard');
      expect(features).toContain('minhas_aprovacoes');
      expect(features).toContain('meus_fluxos');
      expect(features).toContain('minhas_regras');
      expect(features).toContain('trilha');
      expect(features).toContain('motor_riscos');
      expect(features).toContain('delegacoes');
      expect(features).toContain('organizacao');
      expect(features).not.toContain('solicitacoes');
    });

    it('AUDITOR deve ter apenas dashboard, trilha e motor_riscos', () => {
      const features = obterFuncionalidadesPadraoPorRole('AUDITOR');
      expect(features).toEqual(['dashboard', 'trilha', 'motor_riscos']);
      expect(features).not.toContain('solicitacoes');
      expect(features).not.toContain('minhas_aprovacoes');
    });

    it('SUPER_USER deve ter todas as funcionalidades mais clientes', () => {
      const features = obterFuncionalidadesPadraoPorRole('SUPER_USER');
      expect(features).toContain('clientes');
      expect(features).toContain('organizacao');
      expect(features).toContain('minhas_regras');
    });

    it('Papel desconhecido deve cair no princípio do menor privilégio (apenas dashboard e solicitacoes)', () => {
      const features = obterFuncionalidadesPadraoPorRole('PAPEL_INEXISTENTE');
      expect(features).toEqual(['dashboard', 'solicitacoes']);
    });
  });

  describe('mapearRoleParaCargoPadrao e mapearRoleParaLimitePadrao', () => {
    it('mapeia corretamente papéis para cargos amigáveis', () => {
      expect(mapearRoleParaCargoPadrao('SOLICITANTE')).toBe('Analista de Operações');
      expect(mapearRoleParaCargoPadrao('APROVADOR_N2')).toBe('Gerente Departamental');
      expect(mapearRoleParaCargoPadrao('GERENTE')).toBe('Gerente Departamental');
      expect(mapearRoleParaCargoPadrao('DIRETOR_CFO')).toBe('Diretor de Operações');
      expect(mapearRoleParaCargoPadrao('CFO')).toBe('Diretor Financeiro (CFO)');
      expect(mapearRoleParaCargoPadrao('SUPER_USER')).toBe('Desenvolvedor (Super Admin)');
      expect(mapearRoleParaCargoPadrao(undefined)).toBe('Analista de Operações');
    });

    it('mapeia limites padrão por papel', () => {
      expect(mapearRoleParaLimitePadrao('SOLICITANTE')).toBe(0);
      expect(mapearRoleParaLimitePadrao('APROVADOR_N1')).toBe(15000);
      expect(mapearRoleParaLimitePadrao('APROVADOR_N2')).toBe(75000);
      expect(mapearRoleParaLimitePadrao('DIRETOR_CFO')).toBe(200000);
      expect(mapearRoleParaLimitePadrao('CFO')).toBe(1000000);
    });
  });

  describe('#163: carga de tenants só para o SUPER_USER (ADR-007)', () => {
    let http: HttpTestingController;

    beforeEach(() => {
      http = TestBed.inject(HttpTestingController);
    });

    afterEach(() => {
      http.verify();
    });

    it.each(['SOLICITANTE', 'APROVADOR_N2', 'AUDITOR', 'ADMIN'])(
      '%s não chama GET /saas/tenants (evita 403 a cada carregamento)',
      (role) => {
        service.syncSessionContext({
          email: `${role.toLowerCase()}@startop.test`,
          tenantId: 'startop',
          name: role,
          role,
        });

        service.carregarOuSincronizarTenantsComBackend();

        http.expectNone((req) => req.url.endsWith('/saas/tenants'));
      },
    );

    it('SUPER_USER carrega os tenants da API', () => {
      service.syncSessionContext({
        email: 'super@alcadas.test',
        tenantId: 'startop',
        name: 'Super',
        role: 'SUPER_USER',
      });

      service.carregarOuSincronizarTenantsComBackend();

      const req = http.expectOne((r) => r.url.endsWith('/saas/tenants'));
      expect(req.request.method).toBe('GET');
      req.flush({ items: [] });
      http.expectOne((r) => r.url.endsWith('/saas/tenants/sync')).flush({});
    });
  });

  describe('Sessão e Permissões do Usuário (SettingsService)', () => {
    it('usuário seed solicitante@startop.com.br não deve ter acesso a aprovações ou regras', () => {
      service.syncSessionContext({
        email: 'solicitante@startop.com.br',
        tenantId: 'startop',
        name: 'Solicitante Startop',
        role: 'SOLICITANTE',
      });

      const allowed = service.currentUserAllowedFeatures();
      expect(allowed).toContain('solicitacoes');
      expect(allowed).not.toContain('minhas_aprovacoes');
      expect(allowed).not.toContain('meus_fluxos');
      expect(allowed).not.toContain('minhas_regras');
      expect(allowed).not.toContain('organizacao');
      expect(allowed).not.toContain('delegacoes');

      expect(service.canCurrentUserAccessUrl('/solicitacoes')).toBe(true);
      expect(service.canCurrentUserAccessUrl('/aprovacoes')).toBe(false);
      expect(service.canCurrentUserAccessUrl('/alcadas/regras')).toBe(false);
      expect(service.canCurrentUserAccessUrl('/configuracoes/organizacao')).toBe(false);
      expect(service.canCurrentUserAccessUrl('/configuracoes/delegacoes')).toBe(false);
    });

    it('usuário seed solicitante deve ter perfil com cargo correto e nunca Desenvolvedor', () => {
      service.syncSessionContext({
        email: 'solicitante@startop.com.br',
        tenantId: 'startop',
        name: 'Solicitante Startop',
        role: 'SOLICITANTE',
      });

      const profile = service.userProfile();
      expect(profile.jobTitle).not.toBe('Desenvolvedor (Super Admin)');
      expect(profile.jobTitle).toBe('Analista de Operações');
      expect(profile.approvalLimit).toBe(0);
    });

    it('usuário seed gerente@startop.com.br deve ter acesso a aprovações e fluxos, sem regras corporativas ou solicitação (SoD)', () => {
      service.syncSessionContext({
        email: 'gerente@startop.com.br',
        tenantId: 'startop',
        name: 'Gerente Startop',
        role: 'APROVADOR_N2',
      });

      const allowed = service.currentUserAllowedFeatures();
      expect(allowed).toContain('dashboard');
      expect(allowed).toContain('minhas_aprovacoes');
      expect(allowed).toContain('meus_fluxos');
      expect(allowed).not.toContain('solicitacoes');
      expect(allowed).not.toContain('minhas_regras');
      expect(allowed).not.toContain('organizacao');

      expect(service.canCurrentUserAccessUrl('/aprovacoes')).toBe(true);
      expect(service.canCurrentUserAccessUrl('/alcadas/minhas-alcadas')).toBe(true);
      expect(service.canCurrentUserAccessUrl('/solicitacoes')).toBe(false);
      expect(service.canCurrentUserAccessUrl('/alcadas/regras')).toBe(false);
      expect(service.canCurrentUserAccessUrl('/configuracoes/organizacao')).toBe(false);

      const profile = service.userProfile();
      expect(profile.jobTitle).toBe('Gerente Departamental');
      expect(profile.approvalLimit).toBe(75000);
    });

    it('usuário não cadastrado com role SOLICITANTE deve receber fallback seguro', () => {
      service.syncSessionContext({
        email: 'novo.usuario@startop.com.br',
        tenantId: 'startop',
        name: 'Novo Usuário',
        role: 'SOLICITANTE',
      });

      const allowed = service.currentUserAllowedFeatures();
      expect(allowed).toEqual(['dashboard', 'solicitacoes']);

      const profile = service.userProfile();
      expect(profile.jobTitle).toBe('Analista de Operações');
      expect(profile.approvalLimit).toBe(0);
    });
  });

  describe('#114: Fonte única de cargo/papel e reconciliação de dados (RF01, RF04, RN12)', () => {
    it('reconciliarCargoUnicoFuncionario faz prevalecer o role da área de Funcionários quando há divergência com profissaoId legado', () => {
      const profissoes = criarProfissoesPadrao();
      const empDivergente = {
        id: 'emp-div-1',
        employeeCode: 'STP-0900',
        fullName: 'Colaborador Divergente',
        email: 'divergente@startop.com.br',
        phone: '',
        jobTitle: 'Gerente de Operações',
        role: 'GERENTE' as const,
        departmentId: 'dep-op',
        departmentName: 'Operações & Logística',
        approvalLimit: 50000,
        status: 'ATIVO' as const,
        joinedAt: '01/01/2026',
        // profissaoId legado 2 (Engenheiro / Solicitante) diverge de role: GERENTE (5)
        profissaoId: 2,
      };

      const reconciliado = reconciliarCargoUnicoFuncionario(empDivergente, profissoes);
      expect(reconciliado.role).toBe('GERENTE');
      expect(reconciliado.profissaoId).toBe(mapearRoleParaProfissaoId('GERENTE', profissoes));
      expect(reconciliado.profissaoId).toBe(5);
    });

    it('updateEmployee ignora profissaoId divergente e mantém sincronizado com o role de Funcionários', () => {
      const emp = service.organization().employees.find((e) => e.role === 'SOLICITANTE');
      expect(emp).toBeDefined();
      if (!emp) return;
      service.updateEmployee(emp.id, {
        role: 'DIRETOR',
        profissaoId: 2, // tentativa de injetar profissaoId divergente
      });

      const atualizado = service.organization().employees.find((e) => e.id === emp.id);
      expect(atualizado?.role).toBe('DIRETOR');
      expect(atualizado?.profissaoId).toBe(1); // Diretor prevalece sobre profissaoId 2
    });

    it('validarConflitoSodProfissao e validarConflitoPapelDelegacao aplicam SoD com base no papel único', () => {
      expect(
        validarConflitoSodProfissao(['dashboard', 'solicitacoes', 'minhas_aprovacoes'], 'GERENTE'),
      ).toContain('Conflito de Segregação de Funções (SoD)');

      expect(
        validarConflitoSodProfissao(['dashboard', 'minhas_aprovacoes'], 'SOLICITANTE'),
      ).toContain('Solicitante');

      expect(
        validarConflitoSodProfissao(['dashboard', 'solicitacoes'], 'AUDITOR'),
      ).toContain('Auditor');

      expect(
        validarConflitoSodProfissao(['dashboard', 'minhas_aprovacoes', 'meus_fluxos'], 'GERENTE'),
      ).toBeNull();

      const resInvalido = validarConflitoPapelDelegacao(
        { id: '1', email: 'dir@startop.com.br', role: 'DIRETOR' },
        { id: '2', email: 'sol@startop.com.br', role: 'SOLICITANTE' },
      );
      expect(resInvalido.valido).toBe(false);

      const resValido = validarConflitoPapelDelegacao(
        { id: '1', email: 'dir@startop.com.br', role: 'DIRETOR' },
        { id: '3', email: 'ger@startop.com.br', role: 'GERENTE' },
      );
      expect(resValido.valido).toBe(true);
    });
  });

  describe('#116: getDepartmentMembers com filtro, paginação e isolamento RNF07', () => {
    it('retorna membros do departamento com nome, cargo, papel e unidade', () => {
      const res = service.getDepartmentMembers('dep-op', { page: 1, limit: 2 });
      expect(res.tenantId).toBe('startop');
      expect(res.departmentId).toBe('dep-op');
      expect(res.total).toBeGreaterThanOrEqual(3);
      expect(res.items).toHaveLength(2);
      expect(res.items[0].fullName).toBeTruthy();
      expect(res.items[0].jobTitle).toBeTruthy();
      expect(res.items[0].role).toBeTruthy();
      expect(res.items[0].unit).toBeTruthy();
    });

    it('bloqueia consulta de membros de outra organização (RNF07)', () => {
      service.syncSessionContext({
        email: 'mariana.alves@startop.com.br',
        tenantId: 'startop',
        role: 'DIRETOR_CFO',
      });
      expect(() =>
        service.getDepartmentMembers('nag-dep-dir', { tenantId: 'nagoya-corp' }),
      ).toThrow(/RNF07/);
    });
  });
});
