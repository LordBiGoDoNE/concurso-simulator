package br.com.concursosimulator.examdiagnosis;

import static br.com.concursosimulator.examdiagnosis.domain.QuestionOutcome.*;
import static br.com.concursosimulator.examdiagnosis.domain.StudyPlanPolicy.DayKind.*;
import static org.assertj.core.api.Assertions.*;

import br.com.concursosimulator.examdiagnosis.domain.*;
import br.com.concursosimulator.examdiagnosis.domain.StudyPlanPolicy.Activity;
import br.com.concursosimulator.examdiagnosis.domain.StudyPlanPolicy.DayKind;
import br.com.concursosimulator.examdiagnosis.domain.StudyPlanPolicy.Plan;
import br.com.concursosimulator.questionbank.domain.Discipline;
import br.com.concursosimulator.questionbank.domain.TargetRole;
import br.com.concursosimulator.questionbank.domain.Topic;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;
import org.junit.jupiter.api.Test;

class StudyPlanPolicyTests {
    static final LocalDate TODAY = LocalDate.of(2026, 12, 9);
    static final UUID A = UUID.fromString("00000000-0000-4000-8000-00000000000a");
    static final UUID B = UUID.fromString("00000000-0000-4000-8000-00000000000b");

    /** Monta evidência: cada linha é exame, assunto, resultado e situação do caderno. */
    static final class Evidence {
        final List<ExamDiscipline> disciplines = new ArrayList<>();
        final List<ExamSubject> subjects = new ArrayList<>();
        final List<ExamDiagnosis.Evidence> rows = new ArrayList<>();

        Evidence discipline(String key, Discipline canonical) {
            disciplines.add(new ExamDiscipline(key, key, canonical));
            return this;
        }

        Evidence subject(String key, String discipline, Topic canonical) {
            subjects.add(new ExamSubject(key, discipline, key, canonical));
            return this;
        }

        Evidence add(UUID exam, String subject, QuestionOutcome outcome, int count) {
            return add(exam, subject, outcome, count, false);
        }

        Evidence add(UUID exam, String subject, QuestionOutcome outcome, int count, boolean resolved) {
            var status = !outcome.inNotebook()
                    ? NotebookStatus.NOT_IN_NOTEBOOK
                    : resolved ? NotebookStatus.RESOLVED : NotebookStatus.PENDING;
            for (int i = 0; i < count; i++) rows.add(new ExamDiagnosis.Evidence(exam, subject, outcome, status));
            return this;
        }

        ExamDiagnosis diagnosis() {
            return ExamDiagnosis.calculate(new ExamCatalog(disciplines, subjects), rows);
        }
    }

    /** Perfil sintético parecido com o de uma prova de 40 questões com 12 assuntos errados. */
    static ExamDiagnosis fortyQuestions() {
        var e = new Evidence()
                .discipline("portugues", Discipline.PORTUGUESE)
                .discipline("matematica", Discipline.MATHEMATICS_LOGIC)
                .discipline("escolar", Discipline.SCHOOL_KNOWLEDGE)
                .discipline("local", null);
        var wrong = new HashMap<String, Integer>();
        for (var k : List.of("P02", "P03", "P05", "P06", "P10", "M02", "M03", "M04", "M06", "M09", "S06"))
            wrong.put(k, 1);
        wrong.put("P07", 2);
        var right = Map.of("P01", 4, "P02", 1, "P07", 1, "M01", 2, "M03", 1, "M07", 2, "S01", 3, "S04", 2, "S08", 2);
        var keys = new TreeSet<String>();
        keys.addAll(wrong.keySet());
        keys.addAll(right.keySet());
        for (var k : keys) {
            var topic = Topic.fromId(k);
            var discipline = switch (topic.discipline()) {
                case PORTUGUESE -> "portugues";
                case MATHEMATICS_LOGIC -> "matematica";
                default -> "escolar";
            };
            e.subject(k.toLowerCase(), discipline, topic);
            e.add(A, k.toLowerCase(), WRONG, wrong.getOrDefault(k, 0));
            e.add(A, k.toLowerCase(), CORRECT, right.getOrDefault(k, 0));
        }
        e.subject("estatuto", "local", null).add(A, "estatuto", CORRECT, 2);
        return e.diagnosis();
    }

    static Plan plan(ExamDiagnosis d, int days, int minutes) {
        return StudyPlanPolicy.plan(d, TargetRole.SCHOOL_SECRETARY, TODAY, TODAY.plusDays(days), minutes);
    }

    @Test
    void finalDaysFollowTheCalendarTable() {
        var d = fortyQuestions();
        assertThat(kinds(plan(d, 1, 120))).containsExactly(LIGHT_REVIEW);
        assertThat(kinds(plan(d, 2, 120))).containsExactly(MOCK_EXAM, LIGHT_REVIEW);
        assertThat(kinds(plan(d, 3, 120))).containsExactly(STUDY, MOCK_EXAM, LIGHT_REVIEW);
        var thirteen = kinds(plan(d, 13, 120));
        assertThat(thirteen.subList(0, 11)).containsOnly(STUDY);
        assertThat(thirteen.subList(11, 13)).containsExactly(MOCK_EXAM, LIGHT_REVIEW);
        var fourteen = kinds(plan(d, 14, 120));
        assertThat(fourteen.get(6)).isEqualTo(MOCK_EXAM);
        assertThat(fourteen.subList(11, 14)).containsExactly(MOCK_EXAM, MOCK_REVIEW, LIGHT_REVIEW);
        assertThat(fourteen.stream().filter(k -> k == STUDY)).hasSize(10);
        var long180 = kinds(plan(d, 180, 120));
        assertThat(long180).hasSize(180);
        assertThat(long180.subList(177, 180)).containsExactly(MOCK_EXAM, MOCK_REVIEW, LIGHT_REVIEW);
        for (int day = 7; day <= 177; day += 7) assertThat(long180.get(day - 1)).isEqualTo(MOCK_EXAM);
        assertThat(long180.stream().filter(k -> k == MOCK_EXAM)).hasSize(26);
    }

    @Test
    void weeklyMockNeverFallsOnTheLastMainPhaseDay() {
        var d = fortyQuestions();
        var seventeen = kinds(plan(d, 17, 120));
        assertThat(seventeen.get(13)).isEqualTo(STUDY);
        assertThat(seventeen.subList(14, 17)).containsExactly(MOCK_EXAM, MOCK_REVIEW, LIGHT_REVIEW);
        assertThat(seventeen.stream().filter(k -> k == MOCK_EXAM)).hasSize(2);
        for (int n = 14; n <= 180; n++) {
            var kinds = kinds(plan(d, n, 120));
            for (int i = 1; i < n; i++)
                assertThat(kinds.get(i - 1) == MOCK_EXAM && kinds.get(i) == MOCK_EXAM)
                        .as("N = %d, dias %d e %d", n, i, i + 1)
                        .isFalse();
        }
    }

    @Test
    void oneWeekWithSixHoursPerDay() {
        // "Faltam 7 dias" contando hoje como o primeiro: a prova cai no 7º dia, então há 6 dias de estudo.
        var plan = plan(fortyQuestions(), 6, 360);
        assertThat(plan.horizon()).isEqualTo(6);
        assertThat(kinds(plan)).containsExactly(STUDY, STUDY, STUDY, STUDY, MOCK_EXAM, LIGHT_REVIEW);
        assertThat(plan.days()).allSatisfy(day -> assertThat(day.minutes()).isLessThanOrEqualTo(360));
        assertThat(plan.days().subList(0, 4))
                .allSatisfy(day -> assertThat(day.minutes()).isEqualTo(360));
        var light = plan.days().get(5);
        assertThat(light.minutes()).isEqualTo(60);
        assertThat(light.items()).extracting(StudyPlanPolicy.Item::activity).containsOnly(Activity.LIGHT_REVIEW);
        assertThat(light.items()).hasSizeLessThanOrEqualTo(5);
        var mock = plan.days().get(4).items().getFirst();
        assertThat(mock.activity()).isEqualTo(Activity.MOCK_EXAM);
        assertThat(mock.minutes()).isEqualTo(180);
        assertThat(mock.mock().questionCount()).isEqualTo(40);
        assertThat(mock.mock().role()).isEqualTo(TargetRole.SCHOOL_SECRETARY);
        assertThat(mock.mock().topics()).hasSize(8).startsWith(Topic.P07);
        // os 12 assuntos com erro são FOCO e vêm antes de todos os de manutenção
        var subjects = plan.subjects();
        assertThat(subjects.subList(0, 12)).allMatch(s -> s.subjectClass() == StudyPlanPolicy.SubjectClass.FOCUS);
        assertThat(subjects.subList(12, subjects.size()))
                .allMatch(s -> s.subjectClass() == StudyPlanPolicy.SubjectClass.MAINTENANCE && s.minutes() == 0);
        assertThat(subjects.getFirst().key()).isEqualTo("p07");
        assertThat(subjects.stream().mapToInt(StudyPlanPolicy.Subject::minutes).sum())
                .isEqualTo(4 * 360);
        assertThat(subjects.subList(0, 12))
                .allSatisfy(s -> assertThat(s.minutes()).isGreaterThanOrEqualTo(60));
        // assuntos prioritários aparecem já no primeiro dia
        assertThat(plan.days().getFirst().items())
                .extracting(StudyPlanPolicy.Item::subjectKey)
                .contains("p07");
    }

    @Test
    void everyPlanRespectsLimitsBlocksMinimumAndCap() {
        var d = fortyQuestions();
        for (int days : new int[] {1, 2, 3, 4, 6, 9, 13, 14, 15, 21, 30, 60, 180})
            for (int minutes : new int[] {30, 45, 60, 90, 120, 240, 360, 720}) {
                var plan = plan(d, days, minutes);
                assertThat(plan.days()).hasSize(days);
                int study = 0;
                for (var day : plan.days()) {
                    assertThat(day.minutes())
                            .isEqualTo(day.items().stream()
                                    .mapToInt(i -> i.minutes())
                                    .sum());
                    assertThat(day.minutes()).isLessThanOrEqualTo(minutes);
                    assertThat(day.items()).allSatisfy(i -> {
                        assertThat(i.minutes() % 15).isZero();
                        assertThat(i.minutes()).isPositive();
                    });
                    if (day.kind() == STUDY) {
                        study += minutes;
                        assertThat(day.minutes()).isEqualTo(minutes);
                    }
                    if (day.kind() == LIGHT_REVIEW) {
                        assertThat(day.minutes()).isLessThanOrEqualTo(60);
                        assertThat(day.items()).extracting(i -> i.activity()).containsOnly(Activity.LIGHT_REVIEW);
                    }
                }
                var allocated =
                        plan.subjects().stream().filter(s -> s.minutes() > 0).toList();
                assertThat(allocated.stream()
                                .mapToInt(StudyPlanPolicy.Subject::minutes)
                                .sum())
                        .isEqualTo(study);
                if (allocated.size() > 1)
                    for (var s : allocated) {
                        assertThat(s.minutes()).isGreaterThanOrEqualTo(60);
                        int blocks = study / 15;
                        int cap = Math.max(blocks * 35 / 100, Math.ceilDiv(blocks, allocated.size())) * 15;
                        assertThat(s.minutes()).isLessThanOrEqualTo(cap);
                    }
                var sessions = plan.days().stream()
                        .flatMap(day -> day.items().stream())
                        .filter(i -> i.subjectKey() != null && i.activity() != Activity.LIGHT_REVIEW)
                        .toList();
                for (var s : allocated)
                    assertThat(sessions.stream()
                                    .filter(i -> i.subjectKey().equals(s.key()))
                                    .mapToInt(StudyPlanPolicy.Item::minutes)
                                    .sum())
                            .as("todo o tempo do assunto cabe nos dias de estudo")
                            .isEqualTo(s.minutes());
            }
    }

    @Test
    void sameInputsProduceIdenticalPlans() {
        var first = plan(fortyQuestions(), 30, 180);
        var second = plan(fortyQuestions(), 30, 180);
        assertThat(second).isEqualTo(first);
    }

    @Test
    void subjectWithoutCanonicalNeverGetsLessonPracticeOrMock() {
        var d = new Evidence()
                .discipline("local", null)
                .discipline("portugues", Discipline.PORTUGUESE)
                .subject("estatuto", "local", null)
                .subject("crase", "portugues", Topic.P10)
                .add(A, "estatuto", WRONG, 3)
                .add(A, "estatuto", CORRECT, 1)
                .add(A, "crase", WRONG, 1)
                .add(A, "crase", CORRECT, 3)
                .diagnosis();
        var plan = plan(d, 20, 120);
        var items = plan.days().stream().flatMap(day -> day.items().stream()).toList();
        assertThat(items.stream().filter(i -> "estatuto".equals(i.subjectKey())))
                .extracting(StudyPlanPolicy.Item::activity)
                .containsOnly(Activity.NOTEBOOK, Activity.STUDY, Activity.LIGHT_REVIEW)
                .contains(Activity.STUDY);
        assertThat(items.stream().filter(i -> "estatuto".equals(i.subjectKey())))
                .allMatch(i -> i.canonical() == null);
        assertThat(items.stream().filter(i -> i.mock() != null))
                .allSatisfy(i -> assertThat(i.mock().topics()).containsExactly(Topic.P10));
        assertThat(items.stream().filter(i -> "crase".equals(i.subjectKey())))
                .extracting(StudyPlanPolicy.Item::activity)
                .contains(Activity.LESSON, Activity.NOTEBOOK, Activity.PRACTICE);
    }

    @Test
    void shortHorizonOnlyTeachesSubjectsWithHighMissRate() {
        var d = new Evidence()
                .discipline("portugues", Discipline.PORTUGUESE)
                .subject("crase", "portugues", Topic.P10)
                .subject("pontuacao", "portugues", Topic.P04)
                .add(A, "crase", WRONG, 3) // missRate = (3+3+1)/(2·5) = 0,7
                .add(A, "pontuacao", WRONG, 1) // missRate = (1+1+1)/(2·6) = 0,25
                .add(A, "pontuacao", CORRECT, 3)
                .diagnosis();
        var items = plan(d, 10, 120).days().stream()
                .flatMap(day -> day.items().stream())
                .toList();
        assertThat(items).anyMatch(i -> i.activity() == Activity.LESSON && "crase".equals(i.subjectKey()));
        assertThat(items).noneMatch(i -> i.activity() == Activity.LESSON && "pontuacao".equals(i.subjectKey()));
        assertThat(StudyPlanPolicy.highMissRate(3, 3, 3)).isTrue();
        assertThat(StudyPlanPolicy.highMissRate(4, 1, 1)).isFalse();
    }

    @Test
    void recurringPendingSubjectOutranksSingleMissAndResolvingNeverRaisesPriority() {
        var e = new Evidence()
                .discipline("portugues", Discipline.PORTUGUESE)
                .subject("p07", "portugues", Topic.P07)
                .subject("p02", "portugues", Topic.P02)
                .add(A, "p07", WRONG, 1)
                .add(B, "p07", WRONG, 1)
                .add(A, "p07", CORRECT, 1)
                .add(B, "p07", CORRECT, 1)
                .add(A, "p02", WRONG, 1)
                .add(A, "p02", CORRECT, 1);
        var plan = plan(e.diagnosis(), 10, 120);
        assertThat(plan.subjects()).extracting(StudyPlanPolicy.Subject::key).containsExactly("p07", "p02");
        var before = plan.subjects().getFirst().priority();
        var resolved = new Evidence()
                .discipline("portugues", Discipline.PORTUGUESE)
                .subject("p07", "portugues", Topic.P07)
                .subject("p02", "portugues", Topic.P02)
                .add(A, "p07", WRONG, 1, true)
                .add(B, "p07", WRONG, 1)
                .add(A, "p07", CORRECT, 1)
                .add(B, "p07", CORRECT, 1)
                .add(A, "p02", WRONG, 1)
                .add(A, "p02", CORRECT, 1);
        var after = plan(resolved.diagnosis(), 10, 120).subjects().stream()
                .filter(s -> s.key().equals("p07"))
                .findFirst()
                .orElseThrow()
                .priority();
        assertThat(after).isLessThan(before);
        // q=4, m=2, p=2, r=2, E=2: (4/2)·((4+0+1)/12)·(3/3) = 0,833
        assertThat(before.display()).isEqualByComparingTo(new BigDecimal("0.833"));
    }

    @Test
    void tiesAreBrokenByPendingMissesExamsCanonicalDisciplineAndKey() {
        var d = new Evidence()
                .discipline("b-local", null)
                .discipline("a-portugues", Discipline.PORTUGUESE)
                .subject("zeta", "a-portugues", Topic.P04)
                .subject("alfa", "a-portugues", Topic.P05)
                .subject("sem-canonico", "b-local", null)
                .add(A, "zeta", WRONG, 1)
                .add(A, "alfa", WRONG, 1)
                .add(A, "sem-canonico", WRONG, 1)
                .diagnosis();
        assertThat(plan(d, 5, 60).subjects())
                .extracting(StudyPlanPolicy.Subject::key)
                .containsExactly("alfa", "zeta", "sem-canonico");
    }

    @Test
    void withoutFocusMaintenanceSubjectsRotateInPractice() {
        var d = new Evidence()
                .discipline("portugues", Discipline.PORTUGUESE)
                .subject("crase", "portugues", Topic.P10)
                .subject("pontuacao", "portugues", Topic.P04)
                .add(A, "crase", CORRECT, 2)
                .add(A, "pontuacao", CORRECT, 1)
                .diagnosis();
        var plan = plan(d, 6, 60);
        assertThat(plan.subjects()).allMatch(s -> s.subjectClass() == StudyPlanPolicy.SubjectClass.MAINTENANCE);
        var study = plan.days().stream().filter(day -> day.kind() == STUDY).flatMap(day -> day.items().stream());
        assertThat(study).extracting(StudyPlanPolicy.Item::activity).containsOnly(Activity.PRACTICE);
    }

    @Test
    void singleSubjectTakesAllTimeWithoutCap() {
        var d = new Evidence()
                .discipline("portugues", Discipline.PORTUGUESE)
                .subject("crase", "portugues", Topic.P10)
                .add(A, "crase", WRONG, 2)
                .diagnosis();
        var plan = plan(d, 20, 90);
        int study =
                (int) plan.days().stream().filter(day -> day.kind() == STUDY).count() * 90;
        assertThat(plan.subjects().getFirst().minutes()).isEqualTo(study);
        assertThat(plan.days().stream().filter(day -> day.kind() == STUDY))
                .allSatisfy(day -> assertThat(day.items())
                        .extracting(StudyPlanPolicy.Item::subjectKey)
                        .containsOnly("crase"));
    }

    /**
     * Conferido à mão: crase 3·(5/10)·(2/2) = 1,5; estatuto 2·(3/8)·1 = 0,75. T = 180 (12 blocos), K = 2, mínimo 4
     * blocos, resto 4 na razão 2:1 (3 e 1), teto max(35%, ⌈12/2⌉) = 6 → 6 e 6 blocos. Sem LESSON (prazo < 14 e
     * missRate < 0,6); assunto sem canônico recebe NOTEBOOK e STUDY.
     */
    @Test
    void goldenSmallPlan() {
        var d = new Evidence()
                .discipline("portugues", Discipline.PORTUGUESE)
                .discipline("local", null)
                .subject("crase", "portugues", Topic.P10)
                .subject("estatuto", "local", null)
                .add(A, "crase", WRONG, 2)
                .add(A, "crase", CORRECT, 1)
                .add(A, "estatuto", BLANK, 1)
                .add(A, "estatuto", CORRECT, 1)
                .diagnosis();
        var plan = StudyPlanPolicy.plan(d, null, TODAY, TODAY.plusDays(4), 90);
        assertThat(render(plan)).isEqualTo("""
                        subjects: 1 crase q3 m2 p2 r1 1.500 FOCUS 90 | 2 estatuto q2 m1 p1 r1 0.750 FOCUS 90
                        2026-12-09 STUDY 90: NOTEBOOK crase 15, NOTEBOOK estatuto 15, PRACTICE crase 60
                        2026-12-10 STUDY 90: STUDY estatuto 60, PRACTICE crase 15, STUDY estatuto 15
                        2026-12-11 MOCK_EXAM 90: MOCK_EXAM - 90 [role=null topics=[P10] questions=30]
                        2026-12-12 LIGHT_REVIEW 60: LIGHT_REVIEW crase 30, LIGHT_REVIEW estatuto 30
                        """);
    }

    @Test
    void rejectsInvalidInputs() {
        var d = fortyQuestions();
        assertThatIllegalArgumentException().isThrownBy(() -> plan(d, 0, 60));
        assertThatIllegalArgumentException().isThrownBy(() -> plan(d, 181, 60));
        assertThatIllegalArgumentException().isThrownBy(() -> plan(d, 5, 20));
        assertThatIllegalArgumentException().isThrownBy(() -> plan(d, 5, 735));
        assertThatIllegalArgumentException().isThrownBy(() -> plan(d, 5, 50));
        assertThat(plan(d, 180, 720).days()).hasSize(180);
        assertThatIllegalArgumentException()
                .isThrownBy(() ->
                        plan(ExamDiagnosis.calculate(new ExamCatalog(List.of(), List.of()), List.of()), 5, 60));
    }

    static List<DayKind> kinds(Plan plan) {
        return plan.days().stream().map(StudyPlanPolicy.Day::kind).toList();
    }

    static String render(Plan plan) {
        var out = new StringBuilder("subjects: ");
        out.append(String.join(
                " | ",
                plan.subjects().stream()
                        .map(s -> s.rank() + " " + s.key() + " q" + s.q() + " m" + s.m() + " p" + s.p() + " r" + s.r()
                                + " " + s.priority().display() + " " + s.subjectClass() + " " + s.minutes())
                        .toList()));
        out.append('\n');
        for (var day : plan.days()) {
            out.append(day.date())
                    .append(' ')
                    .append(day.kind())
                    .append(' ')
                    .append(day.minutes())
                    .append(": ");
            out.append(String.join(
                    ", ",
                    day.items().stream()
                            .map(i -> i.activity() + " " + (i.subjectKey() == null ? "-" : i.subjectKey()) + " "
                                    + i.minutes()
                                    + (i.mock() == null
                                            ? ""
                                            : " [role=" + i.mock().role() + " topics="
                                                    + i.mock().topics() + " questions="
                                                    + i.mock().questionCount() + "]"))
                            .toList()));
            out.append('\n');
        }
        return out.toString();
    }
}
