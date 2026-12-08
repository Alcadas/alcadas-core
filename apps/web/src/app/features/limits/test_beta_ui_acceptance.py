"""Contratos verificáveis nos arquivos da Beta, sem inicializar o Angular.

Critérios CA-46 a CA-49 em docs/criterios-aceite-refactor-ui.md; cada teste cita o seu CA.
Rodar: python -m pytest -q --tb=short apps/web/src/app/features/limits/test_beta_ui_acceptance.py
"""

import re
import unittest
from pathlib import Path


FEATURES = Path(__file__).resolve().parents[1]
ORGANIZATION = "settings/pages/organization/organization.component"
CLIENTS = "settings/pages/clients/clients.component"
CATALOG = "limits/pages/rules-catalog/rules-catalog.component"
MY_LIMITS = "limits/pages/my-limits/my-limits.component"
EDITOR = "limits/limits.component"
PROFILE = "settings/pages/profile/profile.component"
HEADERS = (
    CLIENTS,
    ORGANIZATION,
    "settings/pages/security/security.component",
    "settings/pages/integrations/integrations.component",
)


def read(path):
    return (FEATURES / path).read_text(encoding="utf-8-sig")


def component_template(component):
    template = FEATURES / (component + ".html")
    return read(component + (".html" if template.is_file() else ".ts"))


class BetaLanguageTests(unittest.TestCase):
    def test_audit_copy_uses_protected_trail(self):
        """CA-46.6"""
        for component in (EDITOR, MY_LIMITS, ORGANIZATION, PROFILE):
            with self.subTest(component=component):
                template = component_template(component)
                self.assertNotRegex(template, r"(?i)SHA-256")
                self.assertIn("trilha de auditoria protegida", template.lower())

    def test_monetary_templates_use_brl_currency(self):
        """CA-46.4"""
        for component in (ORGANIZATION, "tutorials/tutorials.component"):
            with self.subTest(component=component):
                template = component_template(component)
                self.assertRegex(template, r"\|\s*currency\s*:\s*['\"]BRL['\"]")
                self.assertNotRegex(template, r"R\$\s*{{|\bformatCurrency\s*\(")

    def test_organization_removes_local_currency_formatter(self):
        """CA-46.3"""
        self.assertNotRegex(read(ORGANIZATION + ".ts"), r"\bformatCurrency\s*\(")

    def test_employee_roles_use_role_label(self):
        """CA-46.1"""
        template = component_template(ORGANIZATION)
        self.assertRegex(template, r"rotuloDoPapel\s*\([^)]*\.role\b")
        self.assertNotRegex(template, r"{{\s*\w+\.role\s*}}")

    def test_status_cells_delegate_labels_to_shared_code(self):
        """CA-46.2"""
        for component in (ORGANIZATION, CLIENTS):
            with self.subTest(component=component):
                template = component_template(component)
                self.assertNotRegex(template, r"{{\s*\w+\.status\s*}}")
                self.assertRegex(
                    template, r"rotuloDoStatus\s*\(|<app-status-badge\b[^>]*\[status\]"
                )

    def test_limits_uses_shared_brl_formatter_for_upper_bound(self):
        """CA-46.5"""
        source = read(EDITOR + ".ts")
        self.assertRegex(
            source, r"import\s*{[^}]*\bformatarReais\b[^}]*}\s*from\s*['\"]@alcadas-core/models"
        )
        self.assertRegex(source, r"até[^\r\n]*\bformatarReais\s*\(")
        self.assertNotRegex(source, r"<=\s*R\$")


class BetaEditorAndCatalogTests(unittest.TestCase):
    def test_editor_exposes_only_the_expected_property_labels(self):
        """CA-48.2"""
        template = component_template(EDITOR)
        self.assertNotRegex(template, r"(?i)>\s*Unidade\s*<")
        for label in ("Departamento", "Categoria", "Status", "Teto calculado"):
            with self.subTest(label=label):
                self.assertRegex(template, rf">\s*{label}\s*<")

    def test_editor_initializes_mode_from_storage_helper(self):
        """CA-48.3"""
        self.assertRegex(read(EDITOR + ".ts"), r"\(\s*lerModoDoEditor\(\)\s*\)")

    def test_editor_storage_fallback_includes_simple_mode(self):
        """CA-48.4"""
        source = read("limits/modo-do-editor.ts")
        self.assertRegex(source, r"catch\s*{\s*return\s+['\"]simple['\"]")
        self.assertNotRegex(source, r"\?\s*['\"]simple['\"]\s*:\s*['\"]advanced['\"]")

    def test_catalog_removes_unfinished_flow_copy(self):
        """CA-48.5"""
        source = component_template(CATALOG) + read(CATALOG + ".ts")
        for label in ("Regras Cadastradas", "Criar Nova Regra", "Do Zero", "Em desenvolvimento"):
            with self.subTest(label=label):
                self.assertNotRegex(source, rf"(?i)\b{label}\b")

    def test_catalog_declares_accessible_selection_state(self):
        """CA-48.6"""
        template = component_template(CATALOG)
        self.assertRegex(
            template,
            r"<(?:button\b|\w+\b[^>]*role=['\"]radio['\"])[^>]*aria-(?:pressed|checked)",
        )

    def test_catalog_branches_between_sla_and_monetary_inputs(self):
        """CA-48.7"""
        template = component_template(CATALOG)
        self.assertRegex(template, r"@(?:if|case|else\s+if)\s*\([^\r\n]*['\"]SLA_TIMER['\"]")
        self.assertRegex(template, r"@(?:if|case|else\s+if)\s*\([^\r\n]*['\"]CONDITION_VALUE['\"]")
        self.assertRegex(template, r"(?i)\b(?:prazo|horas)\b")
        self.assertIn("R$", template)

    def test_catalog_renders_feedback_using_shared_alerts(self):
        """CA-47.3"""
        template = component_template(CATALOG)
        for severity in ("success", "warning"):
            with self.subTest(severity=severity):
                self.assertRegex(template, rf"<app-alert\b[^>]*\bseverity=['\"]{severity}['\"]")
        self.assertNotRegex(template, r"\sstyle\s*=")


class BetaIntegrationTests(unittest.TestCase):
    def test_filters_wire_clear_action_on_each_beta_screen(self):
        """CA-49.1"""
        for component in (
            MY_LIMITS, "audit/audit.component", "delegations/delegations.component",
            "risks/risks.component", ORGANIZATION,
        ):
            with self.subTest(component=component):
                self.assertRegex(
                    component_template(component),
                    r"<app-filter-bar\b[^>]*\(limpar\)\s*=",
                )

    def test_settings_pill_is_replaced_by_shared_badge(self):
        """CA-47.2"""
        self.assertNotRegex(read("settings/shared/_settings-form.scss"), r"\.settings-pill\b")
        for component in (ORGANIZATION, CLIENTS):
            with self.subTest(component=component):
                template = component_template(component)
                self.assertNotIn("settings-pill", template)
                self.assertRegex(template, r"<app-status-badge\b")

    def test_retry_control_is_bound_in_data_loading_screens(self):
        """CA-49.3"""
        for component in (
            "delegations/delegations.component", EDITOR, MY_LIMITS,
            CATALOG, PROFILE, ORGANIZATION, CLIENTS,
        ):
            with self.subTest(component=component):
                template = component_template(component)
                self.assertIn("estado-erro", template)
                self.assertRegex(
                    template,
                    r"<button\b(?=[^>]*tentar-novamente)(?=[^>]*\(click\)\s*=)[^>]*>",
                )
                self.assertIn("Tentar novamente", template)

    def test_retry_click_does_not_reload_document_directly(self):
        """CA-49.4"""
        for component in (
            "delegations/delegations.component", EDITOR, MY_LIMITS,
            CATALOG, PROFILE, ORGANIZATION, CLIENTS,
        ):
            with self.subTest(component=component):
                template = component_template(component)
                self.assertNotRegex(
                    template, r'\(click\)\s*=\s*"[^"]*\blocation\.(?:reload\s*\(|href\s*=)'
                )


class BetaStyleTests(unittest.TestCase):
    def test_settings_headers_use_the_same_brand_gradient_class(self):
        """CA-47.1"""
        scss = read("settings/shared/_settings-form.scss")
        self.assertRegex(
            scss, r"\.settings-page-header\s*\{[^}]*linear-gradient\([^;]*--color-primary"
        )
        self.assertRegex(scss, r"\.settings-page-header\s*\{[^}]*--color-primary-dark")
        for component in HEADERS:
            with self.subTest(component=component):
                template = component_template(component)
                self.assertRegex(template, r'class="[^"]*\bsettings-page-header\b')
                self.assertNotRegex(template, r'style="[^"]*linear-gradient')
                stylesheet = FEATURES / (component + ".scss")
                if stylesheet.is_file():
                    self.assertNotIn("linear-gradient", read(component + ".scss"))

    def test_delegations_and_risks_use_external_responsive_scss(self):
        """CA-49.2"""
        for feature in ("delegations", "risks"):
            with self.subTest(feature=feature):
                stem = f"{feature}/{feature}.component"
                source = read(stem + ".ts")
                self.assertNotRegex(source, r"\bstyles\s*:\s*\[")
                self.assertIn(feature + ".component.scss", source)
                self.assertIn("@media", read(stem + ".scss"))

    def test_limits_scss_is_strictly_below_36_kib(self):
        """CA-49.5"""
        path = FEATURES / (EDITOR + ".scss")
        size = path.stat().st_size
        self.assertLess(size, 36 * 1024, f"{path.name}: {size} B; limite exclusivo: 36864 B")
