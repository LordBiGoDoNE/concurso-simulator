package br.com.concursosimulator.examdiagnosis.application;

import br.com.concursosimulator.examdiagnosis.domain.ExamDiagnosis;
import br.com.concursosimulator.examdiagnosis.domain.ExamMetadata;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/** Prova importada, sem o conteúdo das questões: resultado e pendências do caderno. */
public record ExamSummary(
        UUID id,
        ExamMetadata metadata,
        Instant importedAt,
        int questionCount,
        ExamDiagnosis.Counts counts,
        int pending) {
    public ExamSummary {
        Objects.requireNonNull(id);
        Objects.requireNonNull(metadata);
        Objects.requireNonNull(importedAt);
        Objects.requireNonNull(counts);
        if (counts.total() != questionCount) throw new IllegalArgumentException("Contagem incoerente");
    }
}
