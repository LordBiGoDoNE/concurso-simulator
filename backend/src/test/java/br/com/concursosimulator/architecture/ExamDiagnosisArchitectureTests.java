package br.com.concursosimulator.architecture;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static org.assertj.core.api.Assertions.assertThat;

import br.com.concursosimulator.examdiagnosis.domain.ExamText;
import br.com.concursosimulator.questionbank.domain.Discipline;
import br.com.concursosimulator.questionbank.domain.Question;
import br.com.concursosimulator.questionbank.domain.TargetRole;
import br.com.concursosimulator.questionbank.domain.Topic;
import br.com.concursosimulator.shared.application.port.UnitOfWork;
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
                        "java.., o próprio núcleo ou Discipline/Topic/TargetRole",
                        ExamDiagnosisArchitectureTests::allowedInCore))
                .check(CODE);
    }

    /** D1: o núcleo só depende de {@code java..}, do próprio núcleo e dos três enums do catálogo (inclusive arrays). */
    private static boolean allowedInCore(JavaClass dependency) {
        var type = dependency.isArray() ? dependency.getBaseComponentType() : dependency;
        if (type.isPrimitive()) return true;
        var pkg = type.getPackageName();
        return pkg.startsWith("java.")
                || inPackage(pkg, "br.com.concursosimulator.examdiagnosis.domain")
                || inPackage(pkg, "br.com.concursosimulator.examdiagnosis.application")
                || CANONICAL_CATALOG.contains(type.getName());
    }

    private static boolean inPackage(String pkg, String base) {
        return pkg.equals(base) || pkg.startsWith(base + ".");
    }

    @Test
    void corePredicateAcceptsExactlyWhatD1Allows() {
        var imported = new ClassFileImporter()
                .importClasses(
                        java.util.List.class,
                        javax.net.ssl.SSLSession.class,
                        Discipline.class,
                        Topic.class,
                        TargetRole.class,
                        Question.class,
                        UnitOfWork.class,
                        ExamText.class);
        assertThat(allowedInCore(imported.get(java.util.List.class))).isTrue();
        assertThat(allowedInCore(imported.get(Discipline.class))).isTrue();
        assertThat(allowedInCore(imported.get(Topic.class))).isTrue();
        assertThat(allowedInCore(imported.get(TargetRole.class))).isTrue();
        assertThat(allowedInCore(imported.get(ExamText.class))).isTrue();
        assertThat(allowedInCore(imported.get(javax.net.ssl.SSLSession.class))).isFalse();
        assertThat(allowedInCore(imported.get(Question.class))).isFalse();
        assertThat(allowedInCore(imported.get(UnitOfWork.class))).isFalse();
        assertThat(inPackage(
                        "br.com.concursosimulator.examdiagnosis.domainextra",
                        "br.com.concursosimulator.examdiagnosis.domain"))
                .isFalse();
        assertThat(inPackage(
                        "br.com.concursosimulator.examdiagnosis.domain.sub",
                        "br.com.concursosimulator.examdiagnosis.domain"))
                .isTrue();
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
