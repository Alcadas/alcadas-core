"""Aceite da Equipe Alfa (CA-40 a CA-45), sem inicializar o Angular.

Critérios em docs/criterios-aceite-refactor-ui.md. Cada teste cita o CA que verifica.
Rodar: python -m pytest -q --tb=short apps/web/src/app/test_alfa_ui_acceptance.py
"""

import re
import unittest
from pathlib import Path


APP = Path(__file__).resolve().parent
STYLES = APP.parent / "styles.scss"
FEATURES = APP / "features"
ALFA_DIRS = tuple(
    APP / d
    for d in (
        "shared",
        "features/requests",
        "features/approvals",
        "features/dashboard",
        "features/auth",
        "features/register",
        "features/landing",
    )
)
INDIGO = ("#4f46e5", "#6366f1", "#4338ca", "#3730a3", "#eef2ff", "#c7d2fe")
KIB = 1024
TEXT_2XS_PX = 11
# CA-45.2: bytes de approvals.component.scss medidos em 08/12/2026 no início desta suíte.
APPROVALS_SCSS_BASELINE = 28_990

LOGIN = "auth/pages/login/login.component.html"
RECOVERY = (
    "auth/pages/recuperar-senha/recuperar-senha.html",
    "auth/pages/verificar-codigo/verificar-codigo.html",
    "auth/pages/nova-senha/nova-senha.html",
)
PROGRESSO = APP / "shared/components/progresso-aprovacao"


def read(path):
    return Path(path).read_text(encoding="utf-8-sig")


def feature(path):
    return read(FEATURES / path)


def alfa_files(*suffixes, include_specs=False):
    for base in ALFA_DIRS:
        for path in sorted(base.rglob("*")):
            if path.suffix not in suffixes or not path.is_file():
                continue
            if not include_specs and path.name.endswith(".spec.ts"):
                continue
            yield path


def rel(path):
    return path.relative_to(APP).as_posix()


def strip_comments(path, text):
    if path.suffix == ".html":
        return re.sub(r"<!--.*?-->", "", text, flags=re.S)
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    return re.sub(r"(?m)(^|[^:'\"])//.*$", r"\1", text)


def assert_none(case, offenders, message):
    """Falha com no máximo 15 ocorrências, uma por linha (saída curta)."""
    if offenders:
        extra = f"\n  (+{len(offenders) - 15} outras)" if len(offenders) > 15 else ""
        case.fail(f"{message} ({len(offenders)}):\n  " + "\n  ".join(offenders[:15]) + extra)


class AlfaCase(unittest.TestCase):
    """Mensagens de falha curtas: mostra o trecho e a linha, nunca o arquivo inteiro."""

    def assertRegex(self, text, regex, msg=None):
        if not re.search(regex, text):
            self.fail(msg or f"padrão ausente: {getattr(regex, 'pattern', regex)}")

    def assertNotRegex(self, text, regex, msg=None):
        match = re.search(regex, text)
        if match:
            line = text.count("\n", 0, match.start()) + 1
            self.fail(f"{msg + ' — ' if msg else ''}linha {line}: {match.group(0).strip()[:100]!r}")


def scss_rule_bodies(scss, selector):
    """Corpos das regras cujo seletor contém `selector` (sem aninhamento profundo)."""
    pattern = rf"[^{{}};]*{re.escape(selector)}\b[^{{}};]*\{{([^{{}}]*)\}}"
    return re.findall(pattern, scss)


class CA40TransversalTests(AlfaCase):
    def test_ca40_1_no_tailwind_indigo_hex_in_alfa_folders(self):
        offenders = []
        for path in alfa_files(".scss", ".html", ".ts"):
            text = read(path).lower()
            offenders += [f"{rel(path)}: {hex_}" for hex_ in INDIGO if hex_ in text]
        assert_none(self, offenders, "CA-40.1: tons índigo do Tailwind encontrados")

    def test_ca40_2_font_sizes_are_not_below_text_2xs(self):
        offenders = []
        for path in alfa_files(".scss"):
            for line_no, line in enumerate(read(path).splitlines(), 1):
                for value, unit in re.findall(r"font-size\s*:\s*([0-9]*\.?[0-9]+)(px|rem)\b", line):
                    px = float(value) * (16 if unit == "rem" else 1)
                    if 0 < px < TEXT_2XS_PX:
                        offenders.append(f"{rel(path)}:{line_no}: {value}{unit}")
        assert_none(self, offenders, "CA-40.2: fonte abaixo de var(--text-2xs) (11px)")

    def test_ca40_3_no_static_inline_styles_in_alfa_templates(self):
        offenders = []
        for path in alfa_files(".html", ".ts"):
            text = strip_comments(path, read(path))
            for match in re.finditer(r"""<[^>]*\sstyle\s*=\s*["']""", text):
                offenders.append(f"{rel(path)}:{text.count(chr(10), 0, match.start()) + 1}: style=")
            if path.suffix == ".ts" and re.search(r"\bstyles\s*:\s*\[", text):
                offenders.append(f"{rel(path)}: styles: [...]")
        assert_none(self, offenders, "CA-40.3: estilo inline estático")

    def test_ca40_3_style_bindings_are_commented_runtime_values(self):
        offenders = []
        for path in alfa_files(".html", ".ts"):
            lines = read(path).splitlines()
            for index, line in enumerate(lines):
                if not re.search(r"\[(?:style(?:\.[\w.-]+)?|ngStyle)\]\s*=", line):
                    continue
                window = " ".join(lines[max(0, index - 3): index + 1])
                if not re.search(r"<!--|//", window):
                    offenders.append(f"{rel(path)}:{index + 1}: {line.strip()[:80]}")
        assert_none(
            self, offenders, "CA-40.3: [style.*]/[ngStyle] sem comentário de valor em tempo de execução"
        )

    def test_ca40_4_brand_tokens_are_intact(self):
        styles = read(STYLES)
        self.assertRegex(styles, r"--color-primary\s*:\s*#644ef3\s*;")
        for variant in ("hover", "dark", "subtle", "light"):
            with self.subTest(variant=variant):
                self.assertRegex(styles, rf"--color-primary-{variant}\s*:\s*[^;]+;")
        self.assertRegex(styles, r"--text-2xs\s*:\s*0\.6875rem\s*;")


class CA41MoedaERotulosTests(AlfaCase):
    def test_ca41_1_dashboard_template_uses_brl_currency_pipe(self):
        template = feature("dashboard/dashboard.component.html")
        self.assertRegex(template, r"\|\s*currency\s*:\s*'BRL'\s*:\s*'symbol'\s*:\s*'1\.0-0'")
        self.assertNotRegex(template, r"R\$\s*\{\{", "CA-41.1: R$ montado à mão")

    def test_ca41_2_bar_chart_does_not_concatenate_currency_symbol(self):
        source = strip_comments(
            Path("x.ts"), feature("dashboard/components/request-bar-chart/request-bar-chart.component.ts")
        )
        self.assertNotRegex(source, r"""['"`]\s*R\$""", "CA-41.2: 'R$' concatenado no .ts")
        self.assertNotRegex(source, r"toLocaleString\s*\(", "CA-41.2: formatação manual de moeda")

    def test_ca41_3_alfa_screens_use_protected_trail_wording(self):
        for path in (
            LOGIN,
            "requests/pages/create-request/create-request.component.html",
            "approvals/approvals.component.html",
        ):
            with self.subTest(path=path):
                template = feature(path)
                self.assertNotIn("sha-256", template.lower(), f"CA-41.3: 'SHA-256' em {path}")
                self.assertIn("trilha de auditoria protegida", template.lower())

    def test_ca41_4_sha256_copy_only_on_landing(self):
        offenders = []
        landing = APP / "features/landing"
        for path in alfa_files(".html", ".ts"):
            if landing in path.parents:
                continue
            text = strip_comments(path, read(path))
            if re.search(r"(?i)SHA-256", text):
                offenders.append(rel(path))
        assert_none(self, offenders, "CA-41.4: 'SHA-256' visível fora da landing")


class CA42RecuperarSenhaTests(AlfaCase):
    SHARED_CLASSES = ("auth-centered-page", "auth-centered-card", "auth-card-head", "btn-auth-primary")

    def test_ca42_1_recovery_screens_share_login_layout_classes(self):
        login = feature(LOGIN)
        for css_class in self.SHARED_CLASSES:
            self.assertIn(css_class, login)
        for path in RECOVERY:
            for css_class in self.SHARED_CLASSES:
                with self.subTest(path=path, css_class=css_class):
                    self.assertRegex(feature(path), rf'class="[^"]*\b{css_class}\b')

    def test_ca42_1_recovery_inputs_use_login_field_box(self):
        for path in ("auth/pages/recuperar-senha/recuperar-senha.html", "auth/pages/nova-senha/nova-senha.html"):
            with self.subTest(path=path):
                self.assertRegex(feature(path), r'class="[^"]*\bauth-input-box\b')

    def test_ca42_1_recovery_styles_reuse_shared_partial(self):
        for page in ("recuperar-senha", "verificar-codigo", "nova-senha"):
            with self.subTest(page=page):
                self.assertRegex(feature(f"auth/pages/{page}/{page}.scss"), r"@use\s+['\"]\.\./recovery['\"]")

    @unittest.skip("CA-42.2: rolagem horizontal em 360x780 exige navegador (web-e2e/Playwright)")
    def test_ca42_2_no_horizontal_scroll_at_360(self):
        pass

    def test_ca42_3_recovery_messages_follow_login_alert_pattern(self):
        allowed = ("alert-error", "field-error")
        for path in RECOVERY:
            template = feature(path)
            for tag in re.findall(r"<(?!app-alert)[a-z][^>]*role=\"alert\"[^>]*>", template):
                with self.subTest(path=path, tag=tag[:60]):
                    self.assertTrue(
                        any(re.search(rf'class="[^"]*\b{c}\b', tag) for c in allowed),
                        "CA-42.3: mensagem sem app-alert nem o padrão do login",
                    )


class CA43FiltrosEBadgesTests(AlfaCase):
    SCREENS = (
        "requests/requests.component.html",
        "approvals/approvals.component.html",
        "dashboard/dashboard.component.html",
    )

    def test_ca43_1_filter_bar_is_used_on_alfa_screens(self):
        for path in self.SCREENS:
            with self.subTest(path=path):
                # Atributos entre aspas podem conter '>' (ex.: "count() > 0").
                self.assertRegex(
                    feature(path), r'<app-filter-bar\b(?:[^>"]|"[^"]*")*\(limpar\)\s*=',
                    f"CA-43.1: {path} sem <app-filter-bar (limpar)=...>",
                )

    def test_ca43_2_filter_bar_exposes_clear_action(self):
        base = APP / "shared/components/filter-bar/filter-bar.component"
        source = read(str(base) + ".ts")
        template = read(str(base) + ".html")
        self.assertRegex(source, r"\blimpar\s*=\s*output\b")
        self.assertRegex(template, r"\(click\)\s*=\s*\"limpar\.emit\(\)\"")
        self.assertIn("Limpar filtros", template)

    def test_ca43_2_filter_bar_template_members_exist(self):
        base = APP / "shared/components/filter-bar/filter-bar.component"
        source = read(str(base) + ".ts")
        template = read(str(base) + ".html")
        for member in set(re.findall(r"\b([a-zA-Z]\w*)\(\)", template)) - {"emit"}:
            with self.subTest(member=member):
                self.assertRegex(source, rf"\b{member}\s*=", f"CA-43.2: {member}() não existe no .ts")

    def test_ca43_2_filter_bar_has_spec_for_clear(self):
        spec = read(APP / "shared/components/filter-bar/filter-bar.component.spec.ts")
        self.assertRegex(spec, r"limpar")

    def test_ca43_3_filter_bar_wraps_on_small_screens(self):
        scss = read(APP / "shared/components/filter-bar/filter-bar.component.scss")
        self.assertRegex(scss, r"flex-wrap\s*:\s*wrap")
        self.assertIn("@media", scss)

    def test_ca43_4_status_pills_are_not_duplicated(self):
        pill = re.compile(
            r"(?m)^\s*[^{}\n]*\.(?:status-(?:pill|badge|chip)|badge-status|pill-status|"
            r"(?:status|badge|pill)-(?:aprovad|rejeitad|pendente|em-analise|ajuste|cancelad))"
        )
        for name in ("requests/requests", "approvals/approvals", "dashboard/dashboard"):
            with self.subTest(scss=name):
                self.assertNotRegex(feature(f"{name}.component.scss"), pill)

    def test_ca43_4_status_uses_shared_badge(self):
        for path in self.SCREENS:
            with self.subTest(path=path):
                self.assertRegex(feature(path), r"<app-status-badge\b")


class CA44StepperDaTrilhaTests(AlfaCase):
    def setUp(self):
        self.template = read(PROGRESSO / "progresso-aprovacao.component.html")
        self.component = read(PROGRESSO / "progresso-aprovacao.component.ts")
        self.logic = read(PROGRESSO / "progresso-aprovacao.ts")
        self.scss = read(PROGRESSO / "progresso-aprovacao.component.scss")

    def test_ca44_1_request_detail_renders_the_stepper(self):
        self.assertRegex(feature("requests/requests.component.html"), r"<app-progresso-aprovacao\b")
        self.assertRegex(self.template, r"<ol\b[^>]*class=\"[^\"]*\btrilho\b")

    def test_ca44_1_stepper_is_horizontal_from_768_and_stacked_below(self):
        horizontal = scss_rule_bodies(self.scss.split("@media")[0], ".trilho")
        self.assertTrue(
            any(re.search(r"grid-auto-flow\s*:\s*column|flex-direction\s*:\s*row", b) for b in horizontal),
            "CA-44.1: trilho não é horizontal por padrão",
        )
        breakpoints = [
            int(bp)
            for bp, body in re.findall(r"@media\s*\(max-width:\s*(\d+)px\)\s*\{(.*?)\n\}", self.scss, re.S)
            if ".trilho" in body
        ]
        self.assertTrue(
            any(767 <= bp <= 768 for bp in breakpoints),
            f"CA-44.1: trilho empilha em max-width {breakpoints}, esperado 767/768px",
        )

    def test_ca44_2_role_label_comes_from_rotulo_do_papel(self):
        mapper = feature("requests/requests.mapper.ts")
        self.assertRegex(mapper, r"import\s*\{[^}]*\brotuloDoPapel\b")
        self.assertNotRegex(mapper, r"papel\s*:\s*[\w?.]*\.(?:approverRole|role)\s*[,}]")
        # O papel chega rotulado pelo mapper ou é rotulado no próprio template.
        self.assertRegex(self.template, r"\{\{\s*(?:rotuloDoPapel\(\s*)?etapa\.papel\b")
        self.assertNotRegex(self.template, r"APROVADOR_N\d|SOLICITANTE")

    def test_ca44_3_three_textual_states(self):
        text = self.template + self.component + self.logic
        for label in ("Concluído", "Etapa atual", "Aguardando ajuste", "Pendente"):
            with self.subTest(label=label):
                self.assertIn(label, text)
        self.assertRegex(self.template, r"aria-current")

    def test_ca44_4_progress_text_comes_from_montar_progresso(self):
        self.assertRegex(self.component, r"montarProgresso\s*\(")
        self.assertRegex(self.template, r"\{\{\s*p\.resumo\s*\}\}")
        self.assertIn("Aprovação ${aprovacaoAtual} de ${total}", self.logic)
        for forbidden in ("etapaAtualNumero", "totalEtapas"):
            with self.subTest(forbidden=forbidden):
                self.assertNotIn(forbidden, self.template + self.component)

    def test_ca44_5_stepper_is_read_only(self):
        self.assertNotRegex(self.template, r"\((?:click|keydown[\w.]*)\)\s*=")
        self.assertNotRegex(self.component, r"\binject\s*\(|\boutput\s*[<(]")


class CA45PesoETokensTests(AlfaCase):
    def test_ca45_1_requests_scss_below_45_kib(self):
        size = (FEATURES / "requests/requests.component.scss").stat().st_size
        self.assertLess(size, 45 * KIB, f"CA-45.1: requests.component.scss tem {size} B; limite 46080 B")

    def test_ca45_2_approvals_scss_does_not_grow(self):
        size = (FEATURES / "approvals/approvals.component.scss").stat().st_size
        self.assertLessEqual(
            size, APPROVALS_SCSS_BASELINE, f"CA-45.2: approvals.component.scss {size} B > {APPROVALS_SCSS_BASELINE} B"
        )

    def test_ca45_3_requests_and_approvals_have_no_raw_brand_hex(self):
        brand = re.compile(r"(?i)#644ef3|#533cd9|#4e3ac9|#ede9fe|#bdb4fc")
        for name in ("requests/requests", "approvals/approvals"):
            for suffix in (".scss", ".html"):
                with self.subTest(file=name + suffix):
                    self.assertNotRegex(feature(f"{name}.component{suffix}"), brand)


class CA51HistoricoDoAjusteTests(AlfaCase):
    def test_ca51_1_adjustment_has_its_own_timeline_state(self):
        execution = feature("requests/request-execution.ts")
        timeline = read(APP / "shared/components/timeline-execucao/timeline-execucao.component.ts")
        self.assertRegex(execution, r"\bAJUSTE\s*:\s*['\"]ajuste['\"]")
        self.assertNotRegex(execution, r"\bAJUSTE\s*:\s*['\"]falha['\"]")
        self.assertRegex(timeline, r"\bajuste\s*:\s*\{[^}]*rotulo:\s*'Aguardando ajuste'")

    def test_ca51_3_history_total_and_step_count_are_separate(self):
        for screen in ("requests", "approvals"):
            with self.subTest(screen=screen):
                template = feature(f"{screen}/{screen}.component.html")
                self.assertIn("no histórico", template)
                self.assertNotIn("registros, gravados", template)
        timeline = read(APP / "shared/components/timeline-execucao/timeline-execucao.component.ts")
        self.assertIn("etapa.logs.length", timeline)
        self.assertIn("nesta etapa", timeline)


if __name__ == "__main__":
    unittest.main()
