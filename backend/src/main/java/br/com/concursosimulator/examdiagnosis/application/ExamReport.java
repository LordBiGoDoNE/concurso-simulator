package br.com.concursosimulator.examdiagnosis.application;

import br.com.concursosimulator.examdiagnosis.domain.ExamDiagnosis;
import java.util.Objects;

/** Prova importada com o diagnóstico dela. */
public record ExamReport(ExamSummary summary, ExamDiagnosis diagnosis) {
    public ExamReport {
        Objects.requireNonNull(summary);
        Objects.requireNonNull(diagnosis);
    }
}
