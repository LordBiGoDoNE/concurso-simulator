package br.com.concursosimulator.examdiagnosis.application;

import br.com.concursosimulator.examdiagnosis.application.port.TakenExamStore;
import br.com.concursosimulator.examdiagnosis.domain.StudyPlanPolicy;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Objects;
import java.util.UUID;

/**
 * Plano {@code exam-study-plan/v1} calculado a cada consulta com todas as provas da conta e o caderno atual (D7). O
 * dia de hoje vem do relógio no fuso {@code America/Sao_Paulo}. Nada é gravado.
 */
public final class StudyPlanUseCase {
    public static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");

    private final TakenExamStore exams;
    private final Clock clock;

    public StudyPlanUseCase(TakenExamStore exams, Clock clock) {
        this.exams = Objects.requireNonNull(exams);
        this.clock = Objects.requireNonNull(clock);
    }

    public StudyPlanPolicy.Plan plan(UUID owner, LocalDate examDate, int minutesPerDay) {
        Objects.requireNonNull(owner);
        Objects.requireNonNull(examDate);
        var today = LocalDate.ofInstant(clock.instant(), ZONE);
        if (!StudyPlanPolicy.acceptsExamDate(today, examDate) || !StudyPlanPolicy.acceptsMinutesPerDay(minutesPerDay))
            throw new StudyPlanFailure(StudyPlanFailure.Code.INVALID_INPUT);
        var diagnosis = exams.allEvidence(owner).diagnosis();
        if (diagnosis.examCount() == 0) throw new StudyPlanFailure(StudyPlanFailure.Code.NO_EXAM_DATA);
        var role = exams.latestCanonicalRole(owner).orElse(null);
        return StudyPlanPolicy.plan(diagnosis, role, today, examDate, minutesPerDay);
    }
}
