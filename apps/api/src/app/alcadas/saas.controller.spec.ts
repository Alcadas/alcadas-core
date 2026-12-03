import {
  BadRequestException,
  ConflictException,
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthenticatedUser, MODELOS_REGRAS_ALCADA, UserRole } from '@alcadas-core/models';
import { RolesGuard } from '../auth/roles.guard';
import { FirestoreService } from '../database/firestore.service';
import { AlcadasService } from './alcadas.service';
import { ProvisionamentoColaboradoresService } from './provisionamento-colaboradores.service';
import { PAPEIS_GESTAO_FLUXOS, SaasController } from './saas.controller';

describe('SaasController — PUT /organizacao/fluxos (#69)', () => {
  const user = { tenantId: 'tenant-a', role: 'ADMIN' } as AuthenticatedUser;
  let setTenantDocument: jest.Mock;
  let listTenantCollection: jest.Mock;
  let deleteTenantDocument: jest.Mock;
  let getTenantDocument: jest.Mock;
  let controller: SaasController;

  beforeEach(() => {
    setTenantDocument = jest.fn().mockResolvedValue(undefined);
    listTenantCollection = jest.fn().mockResolvedValue([]);
    deleteTenantDocument = jest.fn().mockResolvedValue(true);
    getTenantDocument = jest.fn().mockResolvedValue(null);
    const firestore = {
      setTenantDocument,
      listTenantCollection,
      deleteTenantDocument,
      getTenantDocument,
    } as unknown as FirestoreService;
    controller = new SaasController(
      firestore,
      {} as AlcadasService,
      {} as ProvisionamentoColaboradoresService,
    );
  });

  const regraDoModelo = () => {
    const modelo = MODELOS_REGRAS_ALCADA[0];
    return {
      id: 'rule-tpl-1',
      name: modelo.nome,
      modeloId: modelo.id,
      faixas: modelo.faixas.map((f) => ({ ...f })),
    };
  };

  it('persiste no Firestore uma regra criada a partir de modelo', async () => {
    const regra = regraDoModelo();
    const res = await controller.saveTenantWorkflowsAndRules(user, { rulesCatalog: [regra] });

    expect(res).toEqual({ savedWorkflows: 0, savedRules: 1 });
    expect(setTenantDocument).toHaveBeenCalledWith('tenant-a', 'rules_catalog', 'rule-tpl-1', regra);
  });

  it('recusa com 400 faixas com mínimo >= máximo e não grava nada', async () => {
    const valida = regraDoModelo();
    const invalida = {
      ...regraDoModelo(),
      id: 'rule-bad',
      faixas: [{ id: 'f1', valorMinimo: 1000, valorMaximo: 500, papelAprovador: 'GERENTE' }],
    };

    await expect(
      controller.saveTenantWorkflowsAndRules(user, { rulesCatalog: [valida, invalida] }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(setTenantDocument).not.toHaveBeenCalled();
  });

  it('recusa regra com faixas mas sem nome', async () => {
    await expect(
      controller.saveTenantWorkflowsAndRules(user, {
        rulesCatalog: [{ ...regraDoModelo(), name: '  ' }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('continua aceitando regras legadas sem faixas', async () => {
    const res = await controller.saveTenantWorkflowsAndRules(user, {
      rulesCatalog: [{ id: 'rule-legacy', name: 'Legada', ceilingAmount: 5000 }],
    });
    expect(res.savedRules).toBe(1);
  });

  it('reconcilia e deleta fluxos removidos da lista salva', async () => {
    listTenantCollection.mockResolvedValue([
      { id: 'wf-1', title: 'Fluxo 1' },
      { id: 'wf-2', title: 'Fluxo 2' },
      { id: 'wf-deleted', title: 'Fluxo Removido' },
    ]);

    const res = await controller.saveTenantWorkflowsAndRules(user, {
      workflows: [
        { id: 'wf-1', title: 'Fluxo 1' },
        { id: 'wf-2', title: 'Fluxo 2' },
      ],
    });

    expect(res.savedWorkflows).toBe(2);
    expect(deleteTenantDocument).toHaveBeenCalledWith('tenant-a', 'workflows', 'wf-deleted');
  });

  it('deleteTenantWorkflow remove o fluxo especificado do tenant', async () => {
    const res = await controller.deleteTenantWorkflow(user, 'wf-remove-target');
    expect(res).toEqual({ success: true, deletedId: 'wf-remove-target' });
    expect(deleteTenantDocument).toHaveBeenCalledWith('tenant-a', 'workflows', 'wf-remove-target');
  });

  it('recusa com 400 fluxo ACTIVE sem categoria válida ou sem departamento', async () => {
    await expect(
      controller.saveTenantWorkflowsAndRules(user, {
        workflows: [{ id: 'wf-no-cat', title: 'Sem categoria', status: 'ACTIVE', department: 'TI' }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      controller.saveTenantWorkflowsAndRules(user, {
        workflows: [{ id: 'wf-no-dep', title: 'Sem depto', status: 'ACTIVE', category: 'EQUIPAMENTOS' }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(setTenantDocument).not.toHaveBeenCalled();
  });

  it('recusa com 409 dois fluxos ACTIVE para a mesma categoria e departamento', async () => {
    await expect(
      controller.saveTenantWorkflowsAndRules(user, {
        workflows: [
          {
            id: 'wf-1',
            title: 'Equipamentos TI A',
            status: 'ACTIVE',
            category: 'EQUIPAMENTOS',
            department: 'Tecnologia & Infraestrutura',
          },
          {
            id: 'wf-2',
            title: 'Equipamentos TI B',
            status: 'ACTIVE',
            category: 'Equipamentos',
            department: 'tecnologia & infraestrutura',
          },
        ],
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(setTenantDocument).not.toHaveBeenCalled();
  });

  it('permite um fluxo ACTIVE para departamento específico e outro para TODOS na mesma categoria', async () => {
    const res = await controller.saveTenantWorkflowsAndRules(user, {
      workflows: [
        {
          id: 'wf-ti',
          title: 'Equipamentos TI',
          status: 'ACTIVE',
          category: 'EQUIPAMENTOS',
          department: 'Tecnologia & Infraestrutura',
        },
        {
          id: 'wf-todos',
          title: 'Equipamentos Geral',
          status: 'ACTIVE',
          category: 'EQUIPAMENTOS',
          department: 'TODOS',
        },
      ],
    });
    expect(res.savedWorkflows).toBe(2);
  });

  describe('GET /organizacao/departamentos/:departmentId/membros (#116 / RNF07)', () => {
    const mockTenantDoc = {
      tenantId: 'tenant-a',
      organization: {
        departments: [
          {
            id: 'dep-op',
            code: 'OPE',
            name: 'Operações & Logística',
            costCenter: 'CC-402',
            monthlyBudget: 290000,
            managerName: 'Mariana Alves',
            color: '#ec4899',
            units: ['Matriz Corporativa SP', 'Filial Curitiba'],
          },
          {
            id: 'dep-rh',
            code: 'RH',
            name: 'Recursos Humanos',
            costCenter: 'CC-103',
            monthlyBudget: 220000,
            managerName: 'Ana Paula',
            color: '#8b5cf6',
            units: ['Matriz Corporativa SP'],
          },
        ],
        employees: [
          {
            id: 'emp-1',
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
            password: 'senha-secreta-nao-expor',
          },
          {
            id: 'emp-2',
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
          },
          {
            id: 'emp-3',
            employeeCode: 'STP-0002',
            fullName: 'Gerente Operacional',
            email: 'gerente@startop.com.br',
            phone: '+55 (61) 99100-0002',
            jobTitle: 'Gerente Departamental',
            role: 'GERENTE',
            departmentId: 'dep-op',
            departmentName: 'Operações & Logística',
            approvalLimit: 75000,
            status: 'ATIVO',
            joinedAt: '01/01/2026',
          },
        ],
      },
    };

    beforeEach(() => {
      getTenantDocument.mockImplementation((tenantId: string) =>
        Promise.resolve(tenantId === 'tenant-a' ? mockTenantDoc : null),
      );
    });

    it('lista membros do departamento com nome, cargo/papel e unidade, sem expor senha (RNF09)', async () => {
      const res = await controller.getDepartmentMembers(user, 'dep-op', {});

      expect(res.tenantId).toBe('tenant-a');
      expect(res.departmentId).toBe('dep-op');
      expect(res.departmentName).toBe('Operações & Logística');
      expect(res.total).toBe(3);
      expect(res.items).toHaveLength(3);
      expect(res.items[0]).toEqual(
        expect.objectContaining({
          fullName: 'Mariana Alves Rocha',
          jobTitle: 'Diretora de Operações (COO)',
          role: 'DIRETOR',
          unit: 'Matriz Corporativa SP',
        }),
      );
      expect((res.items[0] as unknown as Record<string, unknown>)['password']).toBeUndefined();
      // Fallback para a unidade principal do departamento quando o funcionário não tem unit explícito
      expect(res.items[2].unit).toBe('Matriz Corporativa SP');
    });

    it('aplica paginação e filtros por busca, papel e unidade', async () => {
      const pagina1 = await controller.getDepartmentMembers(user, 'dep-op', {
        page: 1,
        limit: 2,
      });
      expect(pagina1.items).toHaveLength(2);
      expect(pagina1.total).toBe(3);
      expect(pagina1.totalPages).toBe(2);

      const filtradoUnidade = await controller.getDepartmentMembers(user, 'dep-op', {
        unit: 'Filial Curitiba',
      });
      expect(filtradoUnidade.total).toBe(1);
      expect(filtradoUnidade.items[0].fullName).toBe('Ana Clara Souza');

      const filtradoRole = await controller.getDepartmentMembers(user, 'dep-op', {
        role: 'GERENTE',
      });
      expect(filtradoRole.total).toBe(1);
      expect(filtradoRole.items[0].fullName).toBe('Gerente Operacional');

      const filtradoBusca = await controller.getDepartmentMembers(user, 'dep-op', {
        search: 'Suprimentos',
      });
      expect(filtradoBusca.total).toBe(1);
      expect(filtradoBusca.items[0].id).toBe('emp-2');
    });

    it('retorna lista vazia para departamento sem membros', async () => {
      const res = await controller.getDepartmentMembers(user, 'dep-rh', {});
      expect(res.departmentId).toBe('dep-rh');
      expect(res.total).toBe(0);
      expect(res.items).toEqual([]);
      expect(res.totalPages).toBe(1);
    });

    it('bloqueia acesso a departamento de outra organização (isolamento multi-tenant RNF07)', async () => {
      await expect(
        controller.getDepartmentMembers(user, 'dep-op', { tenantId: 'tenant-b' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('retorna 404 para departamento inexistente na organização do usuário', async () => {
      await expect(
        controller.getDepartmentMembers(user, 'dep-inexistente', {}),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('Proteção de integridade em exclusão de regra e renomeação de departamento', () => {
    it('retorna 409 Conflict ao tentar excluir regra vinculada a um fluxo', async () => {
      listTenantCollection.mockResolvedValue([
        {
          id: 'FLX-TI-01',
          title: 'Aquisição de TI',
          nodes: [{ id: 'n1', type: 'CONDITION_VALUE', config: { regraCatalogoId: 'REG-TI-FAIXAS' } }],
        },
      ]);

      await expect(
        controller.deleteTenantRuleCatalogItem(user, 'REG-TI-FAIXAS'),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(deleteTenantDocument).not.toHaveBeenCalled();
    });

    it('exclui a regra quando não há nenhum fluxo vinculado a ela', async () => {
      listTenantCollection.mockResolvedValue([]);

      const res = await controller.deleteTenantRuleCatalogItem(user, 'REG-SOLTA');

      expect(res).toEqual({ success: true, deletedId: 'REG-SOLTA' });
      expect(deleteTenantDocument).toHaveBeenCalledWith('tenant-a', 'rules_catalog', 'REG-SOLTA');
    });

    it('propaga renomeação de departamento em Configurações para os fluxos vinculados', async () => {
      const alcadasMock = {
        getApprovalTiers: jest.fn().mockResolvedValue([{ level: 'N1' }]),
        upsertApprovalTiers: jest.fn(),
      } as unknown as AlcadasService;
      const provMock = {
        sincronizar: jest.fn(),
      } as unknown as ProvisionamentoColaboradoresService;
      const ctrl = new SaasController(
        {
          setTenantDocument,
          listTenantCollection,
          deleteTenantDocument,
          getTenantDocument,
        } as unknown as FirestoreService,
        alcadasMock,
        provMock,
      );

      getTenantDocument.mockResolvedValue({
        tenantId: 'tenant-a',
        organization: {
          departments: [{ id: 'dep-ti', code: 'CC-305', name: 'TI Antigo' }],
        },
      });
      listTenantCollection.mockResolvedValue([
        {
          id: 'FLX-TI-01',
          title: 'Fluxo TI',
          department: 'TI Antigo',
          nodes: [
            {
              id: 'n1',
              type: 'TRIGGER',
              subtitle: 'Categoria Equipamentos · TI Antigo',
              config: { category: 'EQUIPAMENTOS', costCenter: 'TI Antigo' },
            },
          ],
        },
      ]);

      const superUser = { tenantId: 'tenant-a', role: 'SUPER_USER' } as AuthenticatedUser;
      await ctrl.upsertSaasTenant(superUser, 'tenant-a', {
        tenantId: 'tenant-a',
        organization: {
          departments: [{ id: 'dep-ti', code: 'CC-305', name: 'Engenharia & Cloud' }],
        },
      } as never);

      expect(setTenantDocument).toHaveBeenCalledWith(
        'tenant-a',
        'workflows',
        'FLX-TI-01',
        expect.objectContaining({
          department: 'Engenharia & Cloud',
          nodes: [
            expect.objectContaining({
              subtitle: 'Categoria Equipamentos · Engenharia & Cloud',
              config: expect.objectContaining({ costCenter: 'Engenharia & Cloud' }),
            }),
          ],
        }),
      );
    });
  });
});

describe('SaasController — RBAC dos fluxos da organização (ADR-007, #152)', () => {
  const guard = new RolesGuard(new Reflector());

  function contextoPara(handler: keyof SaasController, role: UserRole): ExecutionContext {
    const user: AuthenticatedUser = { userId: 'u1', tenantId: 'startop', role };
    return {
      getHandler: () => SaasController.prototype[handler],
      getClass: () => SaasController,
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    } as unknown as ExecutionContext;
  }

  it.each<UserRole>(['SOLICITANTE', 'AUDITOR', 'APROVADOR_N1', 'APROVADOR_N2', 'USER_NORMAL'])(
    '%s não altera nem exclui fluxos (403)',
    (role) => {
      expect(() => guard.canActivate(contextoPara('saveTenantWorkflowsAndRules', role))).toThrow(
        ForbiddenException,
      );
      expect(() => guard.canActivate(contextoPara('deleteTenantWorkflow', role))).toThrow(
        ForbiddenException,
      );
      expect(() => guard.canActivate(contextoPara('deleteTenantRuleCatalogItem', role))).toThrow(
        ForbiddenException,
      );
    },
  );

  it.each(PAPEIS_GESTAO_FLUXOS)('%s altera e exclui fluxos', (role) => {
    expect(guard.canActivate(contextoPara('saveTenantWorkflowsAndRules', role))).toBe(true);
    expect(guard.canActivate(contextoPara('deleteTenantWorkflow', role))).toBe(true);
    expect(guard.canActivate(contextoPara('deleteTenantRuleCatalogItem', role))).toBe(true);
  });

  it.each<UserRole>(['SOLICITANTE', 'AUDITOR', 'APROVADOR_N2'])('%s ainda lê os fluxos', (role) => {
    expect(guard.canActivate(contextoPara('getTenantWorkflowsAndRules', role))).toBe(true);
  });
});
