import { Component, effect, inject } from '@angular/core';
import { FilterBarComponent } from '../../shared/components/filter-bar/filter-bar.component';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import {
  SettingsService,
  mapearProfissaoParaRole,
  mapearRoleParaProfissaoId,
  validarConflitoSodProfissao,
} from '../settings/services/settings.service';
import { OrganizationDepartment } from '../settings/models/organization.model';

// ---------- Tipos ----------

export interface Funcionalidade {
  chave: string;
  label: string;
}

export interface Profissao {
  id: number;
  nome: string;
  funcionalidades: string[];
}

export interface Perfil {
  id: number;
  employeeId?: string;
  nome: string;
  email: string;
  profissaoId: number;
  departamento?: string;
  departamentoId?: string;
  cargo?: string;
  senha?: string;
  alcada?: number;
}

// Funcionalidades = telas do menu lateral do sistema controladas por delegação.
const FUNCIONALIDADES: Funcionalidade[] = [
  { chave: 'dashboard', label: 'Dashboard' },
  { chave: 'minhas_aprovacoes', label: 'Minhas Aprovações' },
  { chave: 'solicitacoes', label: 'Solicitações' },
  { chave: 'meus_fluxos', label: 'Meus Fluxos' },
  { chave: 'minhas_regras', label: 'Minhas Regras' },
  { chave: 'trilha', label: 'Trilha Criptográfica' },
  { chave: 'motor_riscos', label: 'Motor de Riscos' },
  { chave: 'delegacoes', label: 'Delegações & SoD' },
  { chave: 'organizacao', label: 'Gestão corporativa' },
];

const CLASSES_BADGE = ['cor-1', 'cor-2', 'cor-3', 'cor-4', 'cor-5'];
const ITENS_POR_PAGINA = 6;

@Component({
  selector: 'app-delegations',
  standalone: true,
  imports: [FormsModule, RouterLink, FilterBarComponent],
  template: `
    <div class="delegations-settings-wrapper">
      <!-- Cabeçalho de Identidade dentro de /configuracoes/delegacoes -->
      <header class="delegations-header">
        <div class="header-left">
          <div class="header-icon-box" aria-hidden="true">
            <span class="material-symbols-rounded">admin_panel_settings</span>
          </div>
          <div class="header-titles">
            <h1>Acessos e delegações · {{ nomeEmpresaAtiva }}</h1>
            <p>
              Controle quais telas e ferramentas cada profissão e funcionário da empresa (<code>tenant: {{ tenantAtivoId }}</code>) pode acessar.
            </p>
          </div>
        </div>

      </header>

      <div class="page-content">
        @if (settingsService.erroCarregarTenants?.(); as erro) {
          <div class="estado-erro" role="alert">
            <p>{{ erro }}</p>
            <button type="button" class="btn-settings tentar-novamente"
              (click)="settingsService.carregarOuSincronizarTenantsComBackend()">
              Tentar novamente
            </button>
          </div>
        }
      @if (mensagemSucesso) {
        <div class="banner-sucesso" role="status">
          <span class="material-symbols-rounded">check_circle</span>
          <span>{{ mensagemSucesso }}</span>
        </div>
      }

      <!-- ================= TABELA 1: PROFISSÕES E PERMISSÕES DA EMPRESA ================= -->
      <div class="card">
        <div class="card-titulo">
          <div>
            <h3>Funções / Profissões e Permissões de Acesso ({{ nomeEmpresaAtiva }})</h3>
            <p>
              Marque as telas e ferramentas do sistema que cada função da sua empresa está autorizada a acessar. As alterações refletem imediatamente no menu lateral e nas rotas dos funcionários.
            </p>
          </div>
          <button type="button" class="btn-primario" (click)="abrirNovaProfissao()">
            Nova Profissão
          </button>
        </div>

        @if (profissoes.length === 0) {
          <div class="vazio">Nenhuma profissão cadastrada ainda.</div>
        } @else {
          <div class="tabela-scroll">
            <table class="tabela tabela-checks">
              <thead>
                <tr>
                  <th>Profissão / Papel</th>
                  @for (f of funcionalidades; track f.chave) {
                    <th class="col-check">{{ f.label }}</th>
                  }
                  <th class="col-acoes">Ações</th>
                </tr>
              </thead>
              <tbody>
                @for (prof of profissoes; track prof.id) {
                  <tr>
                    <td>
                      <span [class]="'badge ' + classeDaProfissao(prof.id)">{{ prof.nome }}</span>
                    </td>
                    @for (f of funcionalidades; track f.chave) {
                      <td class="col-check">
                        <input
                          type="checkbox"
                          [checked]="temFuncionalidade(prof, f.chave)"
                          disabled
                          title="Para alterar permissões, clique no botão de editar da profissão"
                        />
                      </td>
                    }
                    <td class="col-acoes">
                      <button type="button" class="btn-icone" title="Editar função" (click)="abrirEdicaoProfissao(prof)">
                        <span class="material-symbols-rounded">edit</span>
                      </button>
                      <button type="button" class="btn-icone perigo" title="Excluir função" (click)="pedirExclusaoProfissao(prof)">
                        <span class="material-symbols-rounded">delete</span>
                      </button>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </div>

      <!-- ================= TABELA 2: FUNCIONÁRIOS DA EMPRESA E ACESSOS ================= -->
      <div class="card">
        <div class="card-titulo">
          <div>
            <h3>Funcionários da Empresa e Controle de Acesso</h3>
            <p>
              Consulte o papel de cada funcionário definido na área de Funcionários de <strong>{{ nomeEmpresaAtiva }}</strong> e as ferramentas liberadas.
            </p>
          </div>
          <span class="contador">{{ perfisFiltrados.length }} funcionários</span>
        </div>

        <app-filter-bar [temFiltroAtivo]="!!buscaFuncionarios" (limpar)="filtrarFuncionarios('')">
          <input type="search" class="busca-funcionarios" aria-label="Buscar funcionários"
            placeholder="Buscar funcionários..." [ngModel]="buscaFuncionarios"
            (ngModelChange)="filtrarFuncionarios($event)" />
        </app-filter-bar>

        @if (perfisFiltrados.length === 0) {
          <div class="vazio">Nenhum funcionário cadastrado nesta empresa ainda.</div>
        } @else {
          <div class="tabela-scroll">
            <table class="tabela">
              <thead>
                <tr>
                  <th>Funcionário</th>
                  <th>E-mail de Login</th>
                  <th>Departamento</th>
                  <th>Profissão / Nível de Acesso</th>
                  <th class="col-acoes">Ações</th>
                </tr>
              </thead>
              <tbody>
                @for (perfil of perfisDaPagina; track perfil.id) {
                  <tr>
                    <td>
                      <div class="pessoa">
                        <span class="avatar">{{ iniciais(perfil.nome) }}</span>
                        <div>
                          <div class="nome">{{ perfil.nome }}</div>
                          @if (perfil.cargo) {
                            <div class="sub-cargo">{{ perfil.cargo }}</div>
                          }
                        </div>
                      </div>
                    </td>
                    <td><code>{{ perfil.email }}</code></td>
                    <td>{{ perfil.departamento || 'Geral' }}</td>
                    <td>
                      <span
                        [class]="'badge ' + classeDaProfissao(perfil.profissaoId)"
                        data-testid="badge-papel-funcionario"
                        title="Cargo/papel definido na tela de Funcionários"
                      >
                        {{ nomeDaProfissao(perfil.profissaoId) }}
                      </span>
                    </td>
                    <td class="col-acoes">
                      <button type="button" class="btn-icone" title="Ver permissões" (click)="abrirVisualizacao(perfil)">
                        <span class="material-symbols-rounded">visibility</span>
                      </button>
                      <a
                        routerLink="/configuracoes/funcionarios"
                        [queryParams]="{ editar: perfil.employeeId }"
                        class="btn-icone employee-link"
                        title="Editar funcionário"
                      >
                        <span class="material-symbols-rounded">edit</span>
                      </a>
                      <button type="button" class="btn-icone perigo" title="Excluir" (click)="pedirExclusaoPerfil(perfil)">
                        <span class="material-symbols-rounded">delete</span>
                      </button>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>

          <div class="rodape-tabela">
            <span class="info-pagina">{{ textoMostrando }}</span>
            <div class="paginacao">
              <button type="button" class="btn-pagina" [disabled]="pagina === 1" (click)="mudarPagina(pagina - 1)">
                <span class="material-symbols-rounded">chevron_left</span>
              </button>
              <span class="pagina-atual">{{ pagina }}</span>
              <button type="button" class="btn-pagina" [disabled]="pagina === totalPaginas" (click)="mudarPagina(pagina + 1)">
                <span class="material-symbols-rounded">chevron_right</span>
              </button>
            </div>
          </div>
        }
      </div>
      </div>
    </div>

    <!-- ================= MODAL: PROFISSÃO (criar / renomear) ================= -->
    @if (modalProfissaoAberto) {
      <div class="modal-fundo" role="presentation" tabindex="-1" (click)="fecharModais()" (keydown.escape)="fecharModais()">
        <div class="modal" role="dialog" aria-modal="true" tabindex="-1" (click)="$event.stopPropagation()" (keydown.escape)="fecharModais()">
          <h2>{{ editandoProfissaoId === null ? 'Nova Profissão' : 'Editar Profissão' }}</h2>

          <label class="campo">
            Nome da profissão
            <input type="text" [(ngModel)]="nomeProfissao" placeholder="Ex: Coordenador Financeiro" />
          </label>

          <div class="campo">
            Ferramentas que esta profissão pode acessar
            <div class="lista-checks">
              @for (f of funcionalidades; track f.chave) {
                <label class="check">
                  <input
                    type="checkbox"
                    [checked]="estaMarcadaNoForm(f.chave)"
                    (change)="alternarNoForm(f.chave)"
                  />
                  {{ f.label }}
                </label>
              }
            </div>
          </div>

          @if (erro !== '') {
            <div class="erro">{{ erro }}</div>
          }

          <div class="modal-botoes">
            <button type="button" class="btn-secundario" (click)="fecharModais()">Cancelar</button>
            <button type="button" class="btn-primario" (click)="salvarProfissao()">Salvar</button>
          </div>
        </div>
      </div>
    }



    <!-- ================= MODAL: VER PERMISSÕES DA PESSOA ================= -->
    @if (perfilVisualizado !== null) {
      <div class="modal-fundo" role="presentation" tabindex="-1" (click)="fecharModais()" (keydown.escape)="fecharModais()">
        <div class="modal" role="dialog" aria-modal="true" tabindex="-1" (click)="$event.stopPropagation()" (keydown.escape)="fecharModais()">
          <h2>{{ perfilVisualizado.nome }}</h2>
          <p class="sub">{{ perfilVisualizado.email }} · Empresa: {{ nomeEmpresaAtiva }}</p>

          <div class="campo">
            Profissão atribuída
            <span [class]="'badge ' + classeDaProfissao(perfilVisualizado.profissaoId)">{{ nomeDaProfissao(perfilVisualizado.profissaoId) }}</span>
          </div>

          <div class="campo">
            Ferramentas liberadas no menu e rotas
            <ul class="lista-permissoes">
              @for (label of funcionalidadesDaProfissao(perfilVisualizado.profissaoId); track label) {
                <li>
                  <span class="material-symbols-rounded check-icone">check_circle</span>
                  {{ label }}
                </li>
              } @empty {
                <li>Nenhuma funcionalidade liberada.</li>
              }
            </ul>
          </div>

          <div class="modal-botoes">
            <button type="button" class="btn-secundario" (click)="fecharModais()">Fechar</button>
          </div>
        </div>
      </div>
    }

    <!-- ================= MODAL: EXCLUIR PERFIL ================= -->
    @if (perfilParaExcluir !== null) {
      <div class="modal-fundo" role="presentation" tabindex="-1" (click)="fecharModais()" (keydown.escape)="fecharModais()">
        <div class="modal modal-confirma" role="dialog" aria-modal="true" tabindex="-1" (click)="$event.stopPropagation()" (keydown.escape)="fecharModais()">
          <span class="material-symbols-rounded icone-lixeira">delete</span>
          <h2>Tem certeza que deseja remover este funcionário?</h2>
          <p class="sub">{{ perfilParaExcluir.nome }}. Essa ação revogará o acesso imediatamente.</p>
          <div class="modal-botoes centro">
            <button type="button" class="btn-secundario" (click)="fecharModais()">Cancelar</button>
            <button type="button" class="btn-perigo" (click)="confirmarExclusaoPerfil()">Deletar</button>
          </div>
        </div>
      </div>
    }

    <!-- ================= MODAL: EXCLUIR PROFISSÃO ================= -->
    @if (profissaoParaExcluir !== null) {
      <div class="modal-fundo" role="presentation" tabindex="-1" (click)="fecharModais()" (keydown.escape)="fecharModais()">
        <div class="modal modal-confirma" role="dialog" aria-modal="true" tabindex="-1" (click)="$event.stopPropagation()" (keydown.escape)="fecharModais()">
          <span class="material-symbols-rounded icone-lixeira">delete</span>
          @if (pessoasComProfissao(profissaoParaExcluir.id) > 0) {
            <h2>Não é possível deletar esta profissão</h2>
            <p class="sub">
              {{ pessoasComProfissao(profissaoParaExcluir.id) }} pessoa(s) ainda têm a profissão
              {{ profissaoParaExcluir.nome }}. Troque a profissão delas antes.
            </p>
            <div class="modal-botoes centro">
              <button type="button" class="btn-secundario" (click)="fecharModais()">Fechar</button>
            </div>
          } @else {
            <h2>Tem certeza que deseja deletar esta profissão?</h2>
            <p class="sub">{{ profissaoParaExcluir.nome }}. Essa ação não pode ser desfeita.</p>
            <div class="modal-botoes centro">
              <button type="button" class="btn-secundario" (click)="fecharModais()">Cancelar</button>
              <button type="button" class="btn-perigo" (click)="confirmarExclusaoProfissao()">Deletar</button>
            </div>
          }
        </div>
      </div>
    }
  `,
  styleUrl: './delegations.component.scss',
})
export class DelegationsComponent {
  protected readonly settingsService = inject(SettingsService);
  private readonly authService = inject(AuthService, { optional: true });

  funcionalidades = FUNCIONALIDADES;
  profissoes: Profissao[] = [];
  perfis: Perfil[] = [];

  pagina = 1;
  mensagemSucesso = '';

  // modais
  modalProfissaoAberto = false;
  modalPerfilAberto = false;
  perfilVisualizado: Perfil | null = null;
  perfilParaExcluir: Perfil | null = null;
  profissaoParaExcluir: Profissao | null = null;

  // formulário de profissão
  editandoProfissaoId: number | null = null;
  nomeProfissao = '';
  checksDoForm: string[] = [];

  // formulário de perfil (funcionário)
  editandoPerfilId: number | null = null;
  nome = '';
  email = '';
  senhaPerfil = '123456';
  cargoPerfil = '';
  profissaoId: number | null = null;
  departamentoId: string | null = null;

  erro = '';

  constructor() {
    this.carregarDadosDoTenantAtivo();
    effect(() => {
      // Recarrega sempre que o tenant ou os colaboradores da organização mudarem
      this.settingsService.activeTenantId();
      this.settingsService.organization();
      this.settingsService.activeProfissoes();
      this.carregarDadosDoTenantAtivo();
    });
  }

  get departamentos(): OrganizationDepartment[] {
    return this.settingsService.organization().departments;
  }

  get nomeEmpresaAtiva(): string {
    return this.settingsService.organization().tradeName;
  }

  get tenantAtivoId(): string {
    return this.settingsService.activeTenantId();
  }

  private carregarDadosDoTenantAtivo(): void {
    const profs = this.settingsService.activeProfissoes();
    this.profissoes = profs.map((p) => ({
      id: p.id,
      nome: p.nome,
      funcionalidades: [...p.funcionalidades],
    }));

    const employees = this.settingsService.organization().employees;
    this.perfis = employees.map((emp, idx) => ({
      id: idx + 1,
      employeeId: emp.id,
      nome: emp.fullName,
      email: emp.email,
      profissaoId: mapearRoleParaProfissaoId(emp.role, profs),
      departamento: emp.departmentName,
      departamentoId: emp.departmentId,
      cargo: emp.jobTitle,
      senha: emp.password || '123456',
      alcada: emp.approvalLimit,
    }));
  }

  private exibirFeedback(msg: string): void {
    this.mensagemSucesso = msg;
  }

  // ---------- Métodos auxiliares ----------

  iniciais(nomeCompleto: string): string {
    const partes = nomeCompleto.trim().split(' ');
    const primeira = partes[0] ? partes[0][0] : '';
    const ultima = partes.length > 1 ? partes[partes.length - 1][0] : '';
    return (primeira + ultima).toUpperCase();
  }

  nomeDaProfissao(id: number): string {
    const achada = this.profissoes.find((p) => p.id === id);
    return achada ? achada.nome : 'Sem profissão';
  }

  classeDaProfissao(id: number): string {
    const posicao = this.profissoes.findIndex((p) => p.id === id);
    if (posicao < 0) {
      return '';
    }
    return CLASSES_BADGE[posicao % CLASSES_BADGE.length];
  }

  funcionalidadesDaProfissao(id: number): string[] {
    const achada = this.profissoes.find((p) => p.id === id);
    if (!achada) {
      return [];
    }
    return this.funcionalidades
      .filter((f) => achada.funcionalidades.includes(f.chave))
      .map((f) => f.label);
  }

  pessoasComProfissao(id: number): number {
    return this.perfis.filter((p) => p.profissaoId === id).length;
  }

  // ---------- Tabela de profissões ----------

  temFuncionalidade(prof: Profissao, chave: string): boolean {
    return prof.funcionalidades.includes(chave);
  }

  alternarFuncionalidade(prof: Profissao, chave: string): void {
    const alvo = this.profissoes.find((p) => p.id === prof.id);
    if (!alvo) return;
    const novasFuncionalidades = alvo.funcionalidades.includes(chave)
      ? alvo.funcionalidades.filter((c) => c !== chave)
      : [...alvo.funcionalidades, chave];

    const conflitoSod = validarConflitoSodProfissao(
      novasFuncionalidades,
      mapearProfissaoParaRole(alvo.nome),
    );
    if (conflitoSod) {
      this.erro = conflitoSod;
      return;
    }

    this.erro = '';
    this.profissoes = this.profissoes.map((p) =>
      p.id === prof.id ? { ...p, funcionalidades: novasFuncionalidades } : p,
    );
    this.settingsService.updateActiveProfissoes(this.profissoes);
    this.exibirFeedback(`Permissões da profissão "${prof.nome}" atualizadas para a empresa.`);
  }

  abrirNovaProfissao(): void {
    this.editandoProfissaoId = null;
    this.nomeProfissao = '';
    this.checksDoForm = ['solicitacoes'];
    this.erro = '';
    this.modalProfissaoAberto = true;
  }

  abrirEdicaoProfissao(prof: Profissao): void {
    this.editandoProfissaoId = prof.id;
    this.nomeProfissao = prof.nome;
    this.checksDoForm = [...prof.funcionalidades];
    this.erro = '';
    this.modalProfissaoAberto = true;
  }

  estaMarcadaNoForm(chave: string): boolean {
    return this.checksDoForm.includes(chave);
  }

  alternarNoForm(chave: string): void {
    if (this.estaMarcadaNoForm(chave)) {
      this.checksDoForm = this.checksDoForm.filter((c) => c !== chave);
    } else {
      this.checksDoForm = [...this.checksDoForm, chave];
    }
  }

  salvarProfissao(): void {
    const nomeLimpo = this.nomeProfissao.trim();

    if (nomeLimpo === '') {
      this.erro = 'Informe o nome da profissão.';
      return;
    }
    const repetida = this.profissoes.some(
      (p) => p.nome.toLowerCase() === nomeLimpo.toLowerCase() && p.id !== this.editandoProfissaoId,
    );
    if (repetida) {
      this.erro = 'Já existe uma profissão com esse nome.';
      return;
    }

    const conflitoSod = validarConflitoSodProfissao(
      this.checksDoForm,
      mapearProfissaoParaRole(nomeLimpo),
    );
    if (conflitoSod) {
      this.erro = conflitoSod;
      return;
    }

    if (this.editandoProfissaoId === null) {
      const novoId =
        this.profissoes.length > 0 ? Math.max(...this.profissoes.map((p) => p.id)) + 1 : 1;
      this.profissoes = [
        ...this.profissoes,
        { id: novoId, nome: nomeLimpo, funcionalidades: this.checksDoForm },
      ];
    } else {
      this.profissoes = this.profissoes.map((p) =>
        p.id === this.editandoProfissaoId
          ? { ...p, nome: nomeLimpo, funcionalidades: this.checksDoForm }
          : p,
      );
    }
    this.settingsService.updateActiveProfissoes(this.profissoes);
    this.exibirFeedback(`Profissão "${nomeLimpo}" salva com sucesso.`);
    this.fecharModais();
  }

  pedirExclusaoProfissao(prof: Profissao): void {
    this.profissaoParaExcluir = prof;
  }

  confirmarExclusaoProfissao(): void {
    if (this.profissaoParaExcluir !== null) {
      const idExcluido = this.profissaoParaExcluir.id;
      this.profissoes = this.profissoes.filter((p) => p.id !== idExcluido);
      this.settingsService.updateActiveProfissoes(this.profissoes);
    }
    this.fecharModais();
  }

  buscaFuncionarios = '';

  filtrarFuncionarios(busca: string): void {
    this.buscaFuncionarios = busca;
    this.pagina = 1;
  }

  get perfisFiltrados(): Perfil[] {
    const busca = this.buscaFuncionarios.trim().toLocaleLowerCase('pt-BR');
    return busca
      ? this.perfis.filter((perfil) =>
          [perfil.nome, perfil.email].some((valor) => valor.toLocaleLowerCase('pt-BR').includes(busca)),
        )
      : this.perfis;
  }

  // ---------- Tabela de pessoas: paginação ----------

  get totalPaginas(): number {
    const total = Math.ceil(this.perfisFiltrados.length / ITENS_POR_PAGINA);
    return total > 0 ? total : 1;
  }

  get perfisDaPagina(): Perfil[] {
    const inicio = (this.pagina - 1) * ITENS_POR_PAGINA;
    return this.perfisFiltrados.slice(inicio, inicio + ITENS_POR_PAGINA);
  }

  get textoMostrando(): string {
    if (this.perfisFiltrados.length === 0) {
      return '';
    }
    const inicio = (this.pagina - 1) * ITENS_POR_PAGINA + 1;
    const fim = inicio + this.perfisDaPagina.length - 1;
    return 'Mostrando ' + inicio + '-' + fim + ' de ' + this.perfisFiltrados.length + ' perfis';
  }

  mudarPagina(nova: number): void {
    if (nova >= 1 && nova <= this.totalPaginas) {
      this.pagina = nova;
    }
  }

  // ---------- Tabela de pessoas: ações ----------

  trocarProfissaoDireto(perfil?: Perfil, novaProfissaoId?: number): void {
    void perfil;
    void novaProfissaoId;
    this.erro =
      'O cargo/papel do funcionário é editável apenas na área de Funcionários (Organização).';
  }

  validarDelegacaoEntreFuncionarios(
    deleganteIdOuEmail: string,
    delegadoIdOuEmail: string,
  ): { valido: boolean; motivo?: string } {
    const resultado = this.settingsService.validarDelegacaoEntreFuncionarios(
      deleganteIdOuEmail,
      delegadoIdOuEmail,
    );
    this.erro = resultado.valido ? '' : (resultado.motivo ?? '');
    return resultado;
  }

  abrirNovoPerfil(): void {
    this.editandoPerfilId = null;
    this.nome = '';
    this.email = '';
    this.senhaPerfil = '123456';
    this.cargoPerfil = '';
    this.profissaoId = null;
    this.departamentoId = this.departamentos[0]?.id ?? null;
    this.erro = '';
    this.modalPerfilAberto = true;
  }

  abrirEdicaoPerfil(perfil: Perfil): void {
    this.editandoPerfilId = perfil.id;
    this.nome = perfil.nome;
    this.email = perfil.email;
    this.senhaPerfil = perfil.senha || '123456';
    this.cargoPerfil = perfil.cargo || '';
    this.profissaoId = perfil.profissaoId;
    this.departamentoId = perfil.departamentoId ?? null;
    this.erro = '';
    this.modalPerfilAberto = true;
  }

  abrirVisualizacao(perfil: Perfil): void {
    this.perfilVisualizado = perfil;
  }

  pedirExclusaoPerfil(perfil: Perfil): void {
    this.perfilParaExcluir = perfil;
  }

  salvarPerfil(): void {
    const nomeLimpo = this.nome.trim();
    const emailLimpo = this.email.trim().toLowerCase();

    if (nomeLimpo === '') {
      this.erro = 'Informe o nome.';
      return;
    }
    if (emailLimpo === '' || !emailLimpo.includes('@') || !emailLimpo.includes('.')) {
      this.erro = 'Informe um email válido.';
      return;
    }
    if (!this.departamentoId) {
      this.erro = 'Selecione um departamento.';
      return;
    }
    if (this.profissaoId === null) {
      this.erro = 'Selecione uma profissão.';
      return;
    }
    const emailRepetido = this.perfis.some(
      (p) => p.email.toLowerCase() === emailLimpo && p.id !== this.editandoPerfilId,
    );
    if (emailRepetido) {
      this.erro = 'Já existe um perfil com esse email.';
      return;
    }

    const idDaProfissao: number = this.profissaoId;
    const nomeProf = this.nomeDaProfissao(idDaProfissao);
    const roleMapeado = mapearProfissaoParaRole(nomeProf);
    const depts = this.settingsService.organization().departments;
    const deptEscolhido = depts.find((d) => d.id === this.departamentoId) || depts[0];

    if (this.editandoPerfilId === null) {
      const nextNum = 210 + this.perfisFiltrados.length;
      this.settingsService.addEmployee({
        employeeCode: `COL-0${nextNum}`,
        fullName: nomeLimpo,
        email: emailLimpo,
        phone: '',
        jobTitle: this.cargoPerfil.trim() || nomeProf,
        role: roleMapeado,
        departmentId: deptEscolhido?.id ?? 'dep-geral',
        departmentName: deptEscolhido?.name ?? 'Geral',
        approvalLimit: roleMapeado === 'DIRETOR' ? 200000 : roleMapeado === 'GERENTE' ? 50000 : 0,
        status: 'ATIVO',
        password: this.senhaPerfil.trim() || '123456',
        profissaoId: idDaProfissao,
      });
      this.exibirFeedback(
        `Funcionário ${nomeLimpo} (${emailLimpo}) cadastrado com a função "${nomeProf}".`,
      );
    } else {
      const alvo = this.perfis.find((p) => p.id === this.editandoPerfilId);
      if (alvo?.employeeId) {
        // O cargo/papel é gerenciado exclusivamente na área de Funcionários (#114)
        this.settingsService.updateEmployee(alvo.employeeId, {
          fullName: nomeLimpo,
          email: emailLimpo,
          password: this.senhaPerfil.trim() || '123456',
          departmentId: deptEscolhido?.id ?? alvo.departamentoId ?? 'dep-geral',
          departmentName: deptEscolhido?.name ?? alvo.departamento ?? 'Geral',
        });
        if (this.authService?.currentUser()?.email?.toLowerCase() === emailLimpo) {
          this.authService.loginWithTenantAccount(emailLimpo);
        }
      }
      this.exibirFeedback(`Dados e permissões de ${nomeLimpo} atualizados.`);
    }
    this.carregarDadosDoTenantAtivo();
    this.fecharModais();
  }

  confirmarExclusaoPerfil(): void {
    if (this.perfilParaExcluir !== null) {
      if (this.perfilParaExcluir.employeeId) {
        this.settingsService.removeEmployee(this.perfilParaExcluir.employeeId);
      }
      this.carregarDadosDoTenantAtivo();
      if (this.pagina > this.totalPaginas) {
        this.pagina = this.totalPaginas;
      }
    }
    this.fecharModais();
  }

  // ---------- Comum ----------

  fecharModais(): void {
    this.modalProfissaoAberto = false;
    this.modalPerfilAberto = false;
    this.perfilVisualizado = null;
    this.perfilParaExcluir = null;
    this.profissaoParaExcluir = null;
    this.erro = '';
  }
}
