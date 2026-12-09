package br.com.concursosimulator.examdiagnosis.application;

import br.com.concursosimulator.examdiagnosis.domain.ExamCatalog;
import br.com.concursosimulator.examdiagnosis.domain.ExamDiagnosis;
import java.util.List;
import java.util.Objects;

/** Catálogo e evidência por questão (resultado e situação no caderno) para o diagnóstico. */
public record ExamEvidence(ExamCatalog catalog, List<ExamDiagnosis.Evidence> evidence) {
    public ExamEvidence {
        Objects.requireNonNull(catalog);
        evidence = List.copyOf(evidence);
    }

    public ExamDiagnosis diagnosis() {
        return ExamDiagnosis.calculate(catalog, evidence);
    }
}
