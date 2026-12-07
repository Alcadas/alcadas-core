import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EloAuditoriaDto } from '@alcadas-core/models';
import { WorkflowNode } from '../../../features/limits/limits.models';
import { RequestItem } from '../../../features/requests/requests.models';
import {
  WorkflowActionsPipelineComponent,
  montarEtapasPipelineActions,
} from './workflow-actions-pipeline.component';

describe('WorkflowActionsPipelineComponent (estilo GitHub Actions)', () => {
  const nodes: WorkflowNode[] = [
    {
      id: 'n-trig',
      type: 'TRIGGER',
      title: 'Nova Solicitação de Equipamentos',
      subtitle: 'Tecnologia',
      tag: 'Gatilho',
      tagColor: '#3B82F6',
      icon: 'bolt',
      config: { category: 'EQUIPAMENTOS' },
    },
    {
      id: 'n-risk',
      type: 'RISK_CHECK',
      title: 'Motor de Riscos',
      subtitle: '30d / 7d',
      tag: 'Risco',
      tagColor: '#EC4899',
      icon: 'shield',
      config: {},
    },
    {
      id: 'n-app',
      type: 'APPROVER',
      title: 'Gerente N2',
      subtitle: 'Até R$ 75k',
      tag: 'N2',
      tagColor: '#10B981',
      icon: 'verified_user',
      config: { approverRole: 'GERENTE' },
    },
    {
      id: 'n-end',
      type: 'TERMINAL',
      title: 'Selo SHA-256',
      subtitle: 'Fim',
      tag: 'Fim',
      tagColor: '#059669',
      icon: 'check_circle',
      config: {},
    },
  ];

  const baseReq = (overrides: Partial<RequestItem> = {}): RequestItem => ({
    id: 'sol-1',
    codigo: '#SOL-01',
    titulo: 'Notebooks Engenharia',
    descricao: 'Renovação de parque',
    categoria: 'EQUIPAMENTOS',
    categoriaLabel: 'Equipamentos',
    categoriaIcon: 'computer',
    categoriaColor: '#644EF3',
    centroCustoId: 'dep-ti',
    centroCustoNome: 'CC-305',
    departamento: 'Tecnologia & Infraestrutura',
    valor: 12000,
    prioridade: 'MEDIA',
    status: 'PENDENTE',
    statusLabel: 'Pendente',
    statusIcon: 'schedule',
    versao: 1,
    dataCriacao: '2026-12-03T10:00:00.000Z',
    dataAtualizacao: '2026-12-03T11:00:00.000Z',
    solicitante: { id: 'u1', nome: 'Carlos Eduardo', cargo: 'Analista' },
    anexos: [],
    etapasFluxo: ['APROVADOR_N2', 'DIRETOR_CFO'],
    totalEtapas: 2,
    etapaAtual: 1,
    ...overrides,
  });

  const elosBase: EloAuditoriaDto[] = [
    {
      sequencia: 1,
      hashAnterior: '0'.repeat(64),
      hashAtual: 'abc1234deadbeef',
      tipoEvento: 'CRIACAO_SOLICITACAO',
      authorId: 'u1',
      timestampUtc: '2026-12-03T10:00:00.000Z',
      payload: {},
    },
  ];

  it('renderiza pipeline estático em modo blueprint quando não há pedido selecionado e sem botões de edição', () => {
    const fixture: ComponentFixture<WorkflowActionsPipelineComponent> = TestBed.createComponent(
      WorkflowActionsPipelineComponent,
    );
    fixture.componentRef.setInput('nodes', nodes);
    fixture.componentRef.setInput('request', null);
    fixture.componentRef.setInput('flowTitle', 'Aquisição de TI');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="pipeline-overall-badge"]')?.textContent).toContain(
      'Visualização estática',
    );
    expect(el.querySelector('.btn-insert-rule')).toBeNull();
    expect(el.querySelectorAll('.gh-stage-card').length).toBe(4);
  });

  it('marca todas as etapas como Aprovado quando a solicitação está APROVADA', () => {
    const stages = montarEtapasPipelineActions(
      nodes,
      baseReq({ status: 'APROVADA', etapaAtual: 2 }),
      [
        ...elosBase,
        {
          sequencia: 2,
          hashAnterior: 'abc1234deadbeef',
          hashAtual: 'def5678901234',
          tipoEvento: 'APROVACAO',
          authorId: 'Gerente Startop',
          timestampUtc: '2026-12-03T11:00:00.000Z',
          payload: {},
        },
        {
          sequencia: 3,
          hashAnterior: 'def5678901234',
          hashAtual: 'fed9876543210',
          tipoEvento: 'APROVACAO',
          authorId: 'Diretor Startop',
          timestampUtc: '2026-12-03T12:00:00.000Z',
          payload: {},
        },
      ],
    );

    expect(stages.every((s) => s.status === 'approved')).toBe(true);
    expect(stages.find((s) => s.id === 'stage-app-1')?.shortHash).toBe('def5678');
  });

  it('marca a etapa atual como Reprovado e as seguintes como Pendente quando REJEITADA', () => {
    const stages = montarEtapasPipelineActions(
      nodes,
      baseReq({
        status: 'REJEITADA',
        etapaAtual: 1,
      }),
      [
        ...elosBase,
        {
          sequencia: 2,
          hashAnterior: 'abc1234deadbeef',
          hashAtual: '999aaaa00001111',
          tipoEvento: 'REJEICAO',
          authorId: 'Gerente Startop',
          timestampUtc: '2026-12-03T11:00:00.000Z',
          payload: { motivo: 'Fora do orçamento trimestral' },
        },
      ],
    );

    const app1 = stages.find((s) => s.id === 'stage-app-1');
    const app2 = stages.find((s) => s.id === 'stage-app-2');
    const terminal = stages.find((s) => s.id === 'stage-terminal');

    expect(app1?.status).toBe('rejected');
    expect(app1?.statusLabel).toBe('Reprovado');
    expect(app1?.detailNote).toContain('Fora do orçamento');
    expect(app2?.status).toBe('pending');
    expect(terminal?.status).toBe('rejected');
  });

  it('marca etapa em execução (running) quando PENDENTE e vincula assinatura parcial 1/2 pelo hash', () => {
    const stages = montarEtapasPipelineActions(
      nodes,
      baseReq({
        status: 'PENDENTE',
        etapaAtual: 1,
        quorumFluxo: 'DUPLO',
        aprovacoesEtapaAtual: ['gerente-1'],
      }),
      [
        ...elosBase,
        {
          sequencia: 2,
          hashAnterior: 'abc1234deadbeef',
          hashAtual: '777bbbb88889999',
          tipoEvento: 'APROVACAO',
          authorId: 'Gerente Startop',
          timestampUtc: '2026-12-03T11:30:00.000Z',
          payload: {},
        },
      ],
    );
    const app1 = stages.find((s) => s.id === 'stage-app-1');
    expect(app1?.status).toBe('running');
    expect(app1?.relatedSeqs).toEqual([2]);
    expect(app1?.relatedElos[0]?.shortHash).toBe('777bbbb');
    expect(stages.find((s) => s.id === 'stage-app-2')?.status).toBe('pending');
  });
});
