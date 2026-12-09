package br.com.concursosimulator.architecture;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import br.com.concursosimulator.questionbank.domain.Discipline;
import br.com.concursosimulator.questionbank.domain.TargetRole;
import br.com.concursosimulator.questionbank.domain.Topic;
import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * Provas realizadas são privadas por conta (exam-diagnosis, D1): nenhum outro módulo lê o módulo, e o núcleo dele
 * só consome os enums do catálogo canônico.
 */
class ExamDiagnosisArchitectureTests {
    private static final JavaClasses CODE = new ClassFileImporter()
            .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
            .importPackages("br.com.concursosimulator");

    private static final Set<String> CANONICAL_CATALOG =
            Set.of(Discipline.class.getName(), Topic.class.getName(), TargetRole.class.getName());

    @Test
    void examDiagnosisCoreConsumesOnlyQuestionCatalog() {
        classes()
                .that()
                .resideInAnyPackage("..examdiagnosis.domain..", "..examdiagnosis.application..")
                .should()
                .onlyDependOnClassesThat(DescribedPredicate.describe(
                        "java.., o próprio núcleo, UnitOfWork compartilhado ou Discipline/Topic/TargetRole",
                        (JavaClass c) -> c.getPackageName().startsWith("java")
                                || c.getPackageName().startsWith("br.com.concursosimulator.examdiagnosis.domain")
                                || c.getPackageName().startsWith("br.com.concursosimulator.examdiagnosis.application")
                                || c.getPackageName().startsWith("br.com.concursosimulator.shared.application")
                                || CANONICAL_CATALOG.contains(c.getName())
                                || c.isArray()
                                        && CANONICAL_CATALOG.contains(
                                                c.getBaseComponentType().getName())))
                .check(CODE);
    }

    @Test
    void noModuleDependsOnExamDiagnosis() {
        noClasses()
                .that()
                .resideOutsideOfPackage("br.com.concursosimulator.examdiagnosis..")
                .should()
                .dependOnClassesThat()
                .resideInAPackage("br.com.concursosimulator.examdiagnosis..")
                .check(CODE);
    }
}
