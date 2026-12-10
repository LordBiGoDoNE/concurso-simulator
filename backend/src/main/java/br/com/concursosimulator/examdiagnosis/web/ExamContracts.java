package br.com.concursosimulator.examdiagnosis.web;

import br.com.concursosimulator.examdiagnosis.application.ExamReport;
import br.com.concursosimulator.examdiagnosis.application.ExamSummary;
import br.com.concursosimulator.examdiagnosis.application.TakenExamUseCases;
import br.com.concursosimulator.examdiagnosis.domain.ExamDiagnosis;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Contrato JSON das provas realizadas (D9): records web fechados com mapeadores explícitos. Nenhum componente usa
 * tipo de {@code domain}/{@code application}; renomear algo no núcleo muda o mapeador, não o JSON.
 */
public final class ExamContracts {
    private ExamContracts() {}

    /**
     * Totais por resultado; {@code percentage} sobre as questões não anuladas pela banca, nulo sem nenhuma. {@code
     * annulledIncludingKey}: das duplas marcações ({@code annulled}), quantas tinham a letra certa entre as marcadas.
     */
    public record TakenExamCounts(
            int correct,
            int wrong,
            int blank,
            int annulled,
            int annulledIncludingKey,
            int voided,
            int assessed,
            BigDecimal percentage) {
        static TakenExamCounts from(ExamDiagnosis.Counts c) {
            return new TakenExamCounts(
                    c.correct(),
                    c.wrong(),
                    c.blank(),
                    c.annulled(),
                    c.annulledIncludingKey(),
                    c.voided(),
                    c.assessed(),
                    c.percentage());
        }
    }

    /** Prova importada, sem conteúdo das questões. */
    public record TakenExamSummary(
            UUID id,
            String key,
            String title,
            String contest,
            String board,
            int year,
            String role,
            LocalDate appliedOn,
            String canonicalRoleId,
            String answerKeySource,
            String answerKeyNote,
            Instant importedAt,
            int questionCount,
            TakenExamCounts counts,
            int pending) {
        static TakenExamSummary from(ExamSummary s) {
            var m = s.metadata();
            return new TakenExamSummary(
                    s.id(),
                    m.key(),
                    m.title(),
                    m.contest(),
                    m.board(),
                    m.year(),
                    m.role(),
                    m.appliedOn(),
                    m.canonicalRole() == null ? null : m.canonicalRole().id(),
                    m.answerKeySource().name(),
                    m.answerKeyNote(),
                    s.importedAt(),
                    s.questionCount(),
                    TakenExamCounts.from(s.counts()),
                    s.pending());
        }
    }

    /** Resposta da importação: 201 com {@code replayed=false}; 200 com {@code replayed=true}. */
    public record TakenExamImported(TakenExamSummary exam, boolean replayed) {
        static TakenExamImported from(TakenExamUseCases.ImportResult r) {
            return new TakenExamImported(TakenExamSummary.from(r.summary()), r.replayed());
        }
    }

    public record TakenExamList(List<TakenExamSummary> exams) {
        static TakenExamList from(List<ExamSummary> exams) {
            return new TakenExamList(exams.stream().map(TakenExamSummary::from).toList());
        }
    }

    public record ExamDiagnosisDiscipline(
            String key, String name, String canonicalDisciplineId, TakenExamCounts counts) {
        static ExamDiagnosisDiscipline from(ExamDiagnosis.DisciplineMetric d) {
            return new ExamDiagnosisDiscipline(
                    d.key(),
                    d.name(),
                    d.canonical() == null ? null : d.canonical().id(),
                    TakenExamCounts.from(d.counts()));
        }
    }

    /** {@code pending}: pendentes no caderno; {@code examCount}: provas em que o assunto aparece. */
    public record ExamDiagnosisSubject(
            String key,
            String disciplineKey,
            String name,
            String canonicalTopicId,
            TakenExamCounts counts,
            int pending,
            int examCount) {
        static ExamDiagnosisSubject from(ExamDiagnosis.SubjectMetric s) {
            return new ExamDiagnosisSubject(
                    s.key(),
                    s.disciplineKey(),
                    s.name(),
                    s.canonical() == null ? null : s.canonical().id(),
                    TakenExamCounts.from(s.counts()),
                    s.pending(),
                    s.exams());
        }
    }

    /** Diagnóstico de uma prova ou consolidado (D6); prioridade só entre assuntos com erro. */
    public record ExamDiagnosisMetrics(
            TakenExamCounts totals,
            int examCount,
            int pending,
            List<ExamDiagnosisDiscipline> disciplines,
            List<ExamDiagnosisSubject> subjects,
            List<String> prioritySubjectKeys) {
        static ExamDiagnosisMetrics from(ExamDiagnosis d) {
            return new ExamDiagnosisMetrics(
                    TakenExamCounts.from(d.totals()),
                    d.examCount(),
                    d.pending(),
                    d.disciplines().stream().map(ExamDiagnosisDiscipline::from).toList(),
                    d.subjects().stream().map(ExamDiagnosisSubject::from).toList(),
                    d.priorities());
        }
    }

    public record TakenExamDiagnosis(TakenExamSummary exam, ExamDiagnosisMetrics diagnosis) {
        static TakenExamDiagnosis from(ExamReport r) {
            return new TakenExamDiagnosis(TakenExamSummary.from(r.summary()), ExamDiagnosisMetrics.from(r.diagnosis()));
        }
    }

    /** 400 {@code INVALID_PACKAGE}: só o motivo genérico, nada do conteúdo do pacote. */
    public record PackageRejection(String error, String reason) {}

    /** 409 da importação; {@code conflicts} (chaves {@code discipline:k}/{@code subject:k}) só em CATALOG_CONFLICT. */
    public record ImportConflict(
            String error,
            @JsonInclude(JsonInclude.Include.NON_NULL) List<String> conflicts) {}
}
