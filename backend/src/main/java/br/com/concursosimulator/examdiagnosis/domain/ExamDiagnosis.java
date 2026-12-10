package br.com.concursosimulator.examdiagnosis.domain;

import br.com.concursosimulator.questionbank.domain.Discipline;
import br.com.concursosimulator.questionbank.domain.Topic;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;

/**
 * Diagnóstico de uma prova ou consolidado (D6): totais por resultado, por disciplina e por assunto, com a
 * ordenação de prioridade de subject-review/v1 (proporção de erros desc, quantidade desc, chave asc).
 */
public final class ExamDiagnosis {
    /** Evidência de uma questão. */
    public record Evidence(UUID examId, String subjectKey, QuestionOutcome outcome, NotebookStatus status) {
        public Evidence {
            Objects.requireNonNull(examId);
            Objects.requireNonNull(subjectKey);
            Objects.requireNonNull(outcome);
            Objects.requireNonNull(status);
            if ((status == NotebookStatus.NOT_IN_NOTEBOOK) == outcome.inNotebook())
                throw new IllegalArgumentException("Situação do caderno incoerente com o resultado");
        }
    }

    public record Counts(int correct, int wrong, int blank, int annulled, int voided) {
        public static final Counts ZERO = new Counts(0, 0, 0, 0, 0);

        Counts add(QuestionOutcome outcome) {
            return switch (outcome) {
                case CORRECT -> new Counts(correct + 1, wrong, blank, annulled, voided);
                case WRONG -> new Counts(correct, wrong + 1, blank, annulled, voided);
                case BLANK -> new Counts(correct, wrong, blank + 1, annulled, voided);
                case ANNULLED_MULTIPLE_MARK -> new Counts(correct, wrong, blank, annulled + 1, voided);
                case VOIDED_BY_BOARD -> new Counts(correct, wrong, blank, annulled, voided + 1);
            };
        }

        public int total() {
            return correct + wrong + blank + annulled + voided;
        }

        /** Questões no denominador: todas, exceto as anuladas pela banca. */
        public int assessed() {
            return correct + wrong + blank + annulled;
        }

        /** Erros, brancos e duplas marcações. */
        public int missed() {
            return wrong + blank + annulled;
        }

        public BigDecimal percentage() {
            return assessed() == 0
                    ? null
                    : BigDecimal.valueOf(correct * 100L)
                            .divide(BigDecimal.valueOf(assessed()), 2, RoundingMode.HALF_UP);
        }
    }

    public record DisciplineMetric(String key, String name, Discipline canonical, Counts counts) {}

    /** {@code pending}: pendentes no caderno; {@code exams}: provas em que o assunto aparece. */
    public record SubjectMetric(
            String key, String disciplineKey, String name, Topic canonical, Counts counts, int pending, int exams) {
        /** Questões do caderno já resolvidas: todo erro, branco ou dupla marcação entra no caderno (D5). */
        public int resolved() {
            return counts.missed() - pending;
        }
    }

    private final Counts totals;
    private final int examCount;
    private final int pending;
    private final List<DisciplineMetric> disciplines;
    private final List<SubjectMetric> subjects;
    private final List<String> priorities;

    private ExamDiagnosis(
            Counts totals,
            int examCount,
            int pending,
            List<DisciplineMetric> disciplines,
            List<SubjectMetric> subjects) {
        this.totals = totals;
        this.examCount = examCount;
        this.pending = pending;
        this.disciplines = List.copyOf(disciplines);
        this.subjects = List.copyOf(subjects);
        this.priorities = subjects.stream()
                .filter(s -> s.counts().missed() > 0)
                .sorted(PRIORITY)
                .map(SubjectMetric::key)
                .toList();
    }

    static final Comparator<SubjectMetric> PRIORITY = (a, b) -> {
        var x = a.counts();
        var y = b.counts();
        int ratio = Long.compare((long) y.missed() * x.assessed(), (long) x.missed() * y.assessed());
        if (ratio != 0) return ratio;
        int missed = Integer.compare(y.missed(), x.missed());
        return missed != 0 ? missed : a.key().compareTo(b.key());
    };

    public static ExamDiagnosis calculate(ExamCatalog catalog, List<Evidence> evidence) {
        var subjectCounts = new HashMap<String, Counts>();
        var subjectPending = new HashMap<String, Integer>();
        var subjectExams = new HashMap<String, Set<UUID>>();
        var exams = new HashSet<UUID>();
        var totals = Counts.ZERO;
        int pending = 0;
        for (var e : evidence) {
            if (catalog.subject(e.subjectKey()).isEmpty())
                throw new IllegalArgumentException("Evidência de assunto fora do catálogo: " + e.subjectKey());
            subjectCounts.merge(e.subjectKey(), Counts.ZERO.add(e.outcome()), ExamDiagnosis::sum);
            subjectExams.computeIfAbsent(e.subjectKey(), k -> new HashSet<>()).add(e.examId());
            exams.add(e.examId());
            totals = totals.add(e.outcome());
            if (e.status() == NotebookStatus.PENDING) {
                subjectPending.merge(e.subjectKey(), 1, Integer::sum);
                pending++;
            }
        }
        var subjects = catalog.subjects().stream()
                .sorted(Comparator.comparing(ExamSubject::disciplineKey).thenComparing(ExamSubject::key))
                .map(s -> new SubjectMetric(
                        s.key(),
                        s.disciplineKey(),
                        s.name(),
                        s.canonical(),
                        subjectCounts.getOrDefault(s.key(), Counts.ZERO),
                        subjectPending.getOrDefault(s.key(), 0),
                        subjectExams.getOrDefault(s.key(), Set.of()).size()))
                .toList();
        var disciplineCounts = new HashMap<String, Counts>();
        for (var s : subjects) disciplineCounts.merge(s.disciplineKey(), s.counts(), ExamDiagnosis::sum);
        var disciplines = catalog.disciplines().stream()
                .sorted(Comparator.comparing(ExamDiscipline::key))
                .map(d -> new DisciplineMetric(
                        d.key(), d.name(), d.canonical(), disciplineCounts.getOrDefault(d.key(), Counts.ZERO)))
                .toList();
        return new ExamDiagnosis(totals, exams.size(), pending, disciplines, subjects);
    }

    private static Counts sum(Counts a, Counts b) {
        return new Counts(
                a.correct() + b.correct(),
                a.wrong() + b.wrong(),
                a.blank() + b.blank(),
                a.annulled() + b.annulled(),
                a.voided() + b.voided());
    }

    public Counts totals() {
        return totals;
    }

    public int examCount() {
        return examCount;
    }

    public int pending() {
        return pending;
    }

    /** Questões do caderno resolvidas por uma nova tentativa correta. */
    public int resolved() {
        return totals.missed() - pending;
    }

    public List<DisciplineMetric> disciplines() {
        return disciplines;
    }

    public List<SubjectMetric> subjects() {
        return subjects;
    }
    /** Chaves dos assuntos com erro, em ordem de prioridade. */
    public List<String> priorities() {
        return priorities;
    }
}
