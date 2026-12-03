import {
  RegraCatalogo,
  RespostasQuestionario,
  aplicarFluxo,
  gerarNosDoQuestionario,
  mapearPapelRegraParaSistema,
  validarQuestionario,
} from './fluxo-inteligente';

const baseRespostas = (overrides: Partial<RespostasQuestionario> = {}): RespostasQuestionario => ({
  nome: 'Equipamentos de TI',
  departamento: 'Tecnologia & Infraestrutura',
  categoria: 'EQUIPAMENTOS',
  temTeto: true,
  valorTeto: 15000,
  aprovadorAteTeto: 'GERENTE',
  temFaixaAcima: false,
  duplaAprovacao: false,
  parecerTecnico: false,
  temSla: true,
  slaHoras: 24,
  antiFracionamento: true,
  regrasExtrasIds: [],
  ...overrides,
});

describe('fluxo-inteligente', () => {
  describe('validarQuestionario', () => {
    it('aceita questionário válido', () => {
      expect(validarQuestionario(baseRespostas())).toEqual([]);
    });

    it('recusa teto <= 0 quando temTeto é true', () => {
      const erros = validarQuestionario(baseRespostas({ temTeto: true, valorTeto: 0 }));
      expect(erros.some((e) => e.campo === 'valorTeto')).toBe(true);
    });

    it('recusa limiteFaixa <= valorTeto quando temFaixaAcima e temTeto estão ativos', () => {
      const erros = validarQuestionario(
        baseRespostas({
          temTeto: true,
          valorTeto: 15000,
          temFaixaAcima: true,
          limiteFaixa: 10000,
          aprovadorAcima: 'DIRETOR',
        }),
      );
      expect(erros.some((e) => e.campo === 'limiteFaixa')).toBe(true);
    });

    it('recusa SLA <= 0 quando temSla é true', () => {
      const erros = validarQuestionario(baseRespostas({ temSla: true, slaHoras: 0 }));
      expect(erros.some((e) => e.campo === 'slaHoras')).toBe(true);
    });

    it('exige nome, departamento e categoria válida', () => {
      const erros = validarQuestionario(
        baseRespostas({ nome: '   ', departamento: '', categoria: 'INEXISTENTE' }),
      );
      expect(erros.map((e) => e.campo)).toEqual(
        expect.arrayContaining(['nome', 'departamento', 'categoria']),
      );
    });
  });

  describe('gerarNosDoQuestionario e aplicarFluxo', () => {
    it('gera fluxo com teto único e aplica bloqueio acima do teto', () => {
      const nos = gerarNosDoQuestionario(baseRespostas({ valorTeto: 10000, aprovadorAteTeto: 'GERENTE' }));

      expect(nos.map((n) => n.type)).toEqual([
        'TRIGGER',
        'RISK_CHECK',
        'CONDITION_VALUE',
        'APPROVER',
        'SLA_TIMER',
        'TERMINAL',
      ]);

      const dentro = aplicarFluxo(nos, 8000);
      expect(dentro).toEqual({
        teto: 10000,
        violouTeto: false,
        aprovadores: ['GERENTE'],
        quorum: 'UNICO',
        slaHoras: 24,
        configRisco: {
          janelaDias: 30,
          verificarFracionamento: true,
          verificarDuplicidade: true,
        },
      });

      const acima = aplicarFluxo(nos, 12000);
      expect(acima.violouTeto).toBe(true);
      expect(acima.teto).toBe(10000);
      expect(acima.regraViolada).toBeTruthy();
    });

    it('gera fluxo sem teto e sem SLA nem anti-fracionamento', () => {
      const nos = gerarNosDoQuestionario(
        baseRespostas({
          temTeto: false,
          valorTeto: undefined,
          temSla: false,
          antiFracionamento: false,
          aprovadorAteTeto: 'COORDENADOR',
        }),
      );

      expect(nos.some((n) => n.type === 'RISK_CHECK')).toBe(false);
      expect(nos.some((n) => n.type === 'SLA_TIMER')).toBe(false);

      const aplicado = aplicarFluxo(nos, 99999);
      expect(aplicado.teto).toBeNull();
      expect(aplicado.violouTeto).toBe(false);
      expect(aplicado.aprovadores).toEqual(['COORDENADOR']);
      expect(aplicado.slaHoras).toBeNull();
    });

    it('gera duas faixas com escalonamento cumulativo (até R$ 15k → Gerente; acima → Gerente e Diretor)', () => {
      const nos = gerarNosDoQuestionario(
        baseRespostas({
          temTeto: true,
          valorTeto: 15000,
          aprovadorAteTeto: 'GERENTE',
          temFaixaAcima: true,
          limiteFaixa: 50000,
          aprovadorAcima: 'DIRETOR',
          duplaAprovacao: true,
        }),
      );

      const faixa1 = aplicarFluxo(nos, 15000);
      expect(faixa1.aprovadores).toEqual(['GERENTE']);
      expect(faixa1.quorum).toBe('DUPLO');
      expect(faixa1.teto).toBe(50000);
      expect(faixa1.violouTeto).toBe(false);

      const faixa2 = aplicarFluxo(nos, 25000);
      expect(faixa2.aprovadores).toEqual(['GERENTE', 'DIRETOR']);
      expect(faixa2.violouTeto).toBe(false);

      const estourou = aplicarFluxo(nos, 50000.01);
      expect(estourou.violouTeto).toBe(true);
    });

    it('incorpora regras extras personalizadas do catálogo', () => {
      const catalogo: RegraCatalogo[] = [
        {
          id: 'regra-juridico',
          type: 'APPROVER',
          title: 'Parecer Jurídico & Compliance',
          description: 'Exige chancela prévia do jurídico.',
          icon: 'gavel',
          badge: 'Chancela Jurídica',
          badgeColor: '#8B5CF6',
          category: 'CUSTOM',
          defaultConfig: { approverRole: 'CFO', quorum: 'UNICO', enforceSod: true },
        },
      ];

      const nos = gerarNosDoQuestionario(
        baseRespostas({ regrasExtrasIds: ['regra-juridico'] }),
        catalogo,
      );

      expect(nos.some((n) => n.title === 'Parecer Jurídico & Compliance')).toBe(true);
      const extraNode = nos.find((n) => n.title === 'Parecer Jurídico & Compliance');
      expect(extraNode?.config.regraCatalogoId).toBe('regra-juridico');
      const aplicado = aplicarFluxo(nos, 5000);
      expect(aplicado.aprovadores).toEqual(['GERENTE', 'CFO']);
      expect(aplicado.configRisco).toEqual({
        janelaDias: 30,
        verificarFracionamento: true,
        verificarDuplicidade: true,
      });
    });

    it('mapeia papéis de regra para papéis e níveis do sistema', () => {
      expect(mapearPapelRegraParaSistema('COORDENADOR')).toEqual({
        papel: 'APROVADOR_N1',
        nivel: 'N1',
      });
      expect(mapearPapelRegraParaSistema('GERENTE')).toEqual({
        papel: 'APROVADOR_N2',
        nivel: 'N2',
      });
      expect(mapearPapelRegraParaSistema('DIRETOR')).toEqual({
        papel: 'DIRETOR_CFO',
        nivel: 'N3',
      });
      expect(mapearPapelRegraParaSistema('CFO')).toEqual({
        papel: 'DIRETOR_CFO',
        nivel: 'N3',
      });
    });
  });
});
