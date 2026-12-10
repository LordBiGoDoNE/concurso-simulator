package br.com.concursosimulator.examdiagnosis.domain;

import br.com.concursosimulator.questionbank.domain.TargetRole;
import br.com.concursosimulator.questionbank.domain.Topic;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.*;

/**
 * Política pura {@code exam-study-plan/v1} (D7): prioridade racional por assunto, calendário até a véspera,
 * distribuição em blocos de 15 minutos e preenchimento determinístico dos dias. Nada é gravado.
 */
public final class StudyPlanPolicy {
    public static final String POLICY = "exam-study-plan/v1";
    public static final int MAX_HORIZON_DAYS = 180, MIN_MINUTES = 30, MAX_MINUTES = 720, BLOCK = 15;
    static final int LIGHT_REVIEW_MAX = 60, LIGHT_REVIEW_SUBJECTS = 5, MOCK_MAX = 180, MOCK_REVIEW_MAX = 90;
    static final int SUBJECT_MIN_BLOCKS = 4, CAP_PERCENT = 35, SESSION_MAX = 60, LESSON = 45;
    static final int LONG_HORIZON = 14, WEEKLY_MOCK = 7, MOCK_TOPICS = 8, MAX_PICKS_PER_DAY = 2;

    public enum SubjectClass {
        FOCUS,
        MAINTENANCE
    }

    public enum DayKind {
        STUDY,
        MOCK_EXAM,
        MOCK_REVIEW,
        LIGHT_REVIEW
    }

    public enum Activity {
        LESSON,
        PRACTICE,
        NOTEBOOK,
        STUDY,
        MOCK_EXAM,
        MOCK_REVIEW,
        LIGHT_REVIEW
    }

    /** Prioridade exata {@code numerator/denominator}. */
    public record Priority(BigInteger numerator, BigInteger denominator) implements Comparable<Priority> {
        public Priority {
            if (numerator.signum() < 0 || denominator.signum() <= 0)
                throw new IllegalArgumentException("Prioridade inválida");
        }

        @Override
        public int compareTo(Priority other) {
            return numerator.multiply(other.denominator).compareTo(other.numerator.multiply(denominator));
        }

        /** Exibição com 3 casas; a ordenação nunca usa este valor. */
        public BigDecimal display() {
            return new BigDecimal(numerator).divide(new BigDecimal(denominator), 3, RoundingMode.HALF_UP);
        }
    }

    public record Subject(
            int rank,
            String key,
            String name,
            String disciplineKey,
            Topic canonical,
            int q,
            int m,
            int p,
            int r,
            Priority priority,
            SubjectClass subjectClass,
            int minutes) {}

    public record Mock(TargetRole role, List<Topic> topics, int questionCount) {
        public Mock {
            topics = List.copyOf(topics);
        }
    }

    public record Item(Activity activity, String subjectKey, Topic canonical, int minutes, Mock mock) {}

    public record Day(LocalDate date, DayKind kind, int minutes, List<Item> items) {
        public Day {
            items = List.copyOf(items);
        }
    }

    public record Plan(
            String policy,
            LocalDate today,
            LocalDate examDate,
            int minutesPerDay,
            int horizon,
            List<Subject> subjects,
            List<Day> days) {
        public Plan {
            subjects = List.copyOf(subjects);
            days = List.copyOf(days);
        }
    }

    private StudyPlanPolicy() {}

    /**
     * @param diagnosis diagnóstico consolidado de todas as provas da conta (pelo menos uma)
     * @param role cargo canônico da prova mais recente que tiver um; nulo se nenhuma tiver
     */
    public static Plan plan(
            ExamDiagnosis diagnosis, TargetRole role, LocalDate today, LocalDate examDate, int minutesPerDay) {
        Objects.requireNonNull(diagnosis);
        Objects.requireNonNull(today);
        Objects.requireNonNull(examDate);
        if (!acceptsExamDate(today, examDate)) throw new IllegalArgumentException("Data da prova fora do prazo");
        if (!acceptsMinutesPerDay(minutesPerDay)) throw new IllegalArgumentException("Minutos por dia inválidos");
        long horizon = ChronoUnit.DAYS.between(today, examDate);
        if (diagnosis.examCount() < 1) throw new IllegalArgumentException("Sem provas");
        int n = (int) horizon;
        var ranked = rank(diagnosis);
        var kinds = calendar(n);
        int studyDays = (int) kinds.stream().filter(k -> k == DayKind.STUDY).count();
        int total = studyDays * minutesPerDay;
        var minutes = distribute(ranked, total);
        var subjects = new ArrayList<Subject>();
        for (int i = 0; i < ranked.size(); i++) {
            var s = ranked.get(i);
            subjects.add(new Subject(
                    i + 1,
                    s.metric.key(),
                    s.metric.name(),
                    s.metric.disciplineKey(),
                    s.metric.canonical(),
                    s.q,
                    s.m,
                    s.p,
                    s.r,
                    s.priority,
                    s.focus ? SubjectClass.FOCUS : SubjectClass.MAINTENANCE,
                    minutes.getOrDefault(s.metric.key(), 0)));
        }
        var queues = new LinkedHashMap<String, Deque<Item>>();
        var weights = new LinkedHashMap<String, Integer>();
        for (var s : ranked) {
            int allocated = minutes.getOrDefault(s.metric.key(), 0);
            if (allocated == 0) continue;
            queues.put(s.metric.key(), sessions(s, allocated, n >= LONG_HORIZON));
            weights.put(s.metric.key(), allocated);
        }
        var filler = new DayFiller(queues, weights);
        var focusTopics = ranked.stream()
                .filter(s -> s.focus && s.metric.canonical() != null)
                .map(s -> s.metric.canonical())
                .distinct()
                .limit(MOCK_TOPICS)
                .toList();
        var days = new ArrayList<Day>();
        for (int i = 0; i < n; i++) {
            var date = today.plusDays(i);
            var kind = kinds.get(i);
            var items = switch (kind) {
                case STUDY -> filler.fill(minutesPerDay);
                case LIGHT_REVIEW -> lightReview(ranked, minutesPerDay);
                case MOCK_EXAM -> mockDay(role, focusTopics, minutesPerDay);
                case MOCK_REVIEW ->
                    withNotebook(
                            new Item(Activity.MOCK_REVIEW, null, null, Math.min(MOCK_REVIEW_MAX, minutesPerDay), null),
                            minutesPerDay);
            };
            days.add(new Day(date, kind, items.stream().mapToInt(Item::minutes).sum(), items));
        }
        return new Plan(POLICY, today, examDate, minutesPerDay, n, subjects, days);
    }

    /** Prova de amanhã até {@link #MAX_HORIZON_DAYS} dias depois de {@code today}. */
    public static boolean acceptsExamDate(LocalDate today, LocalDate examDate) {
        long horizon = ChronoUnit.DAYS.between(today, examDate);
        return horizon >= 1 && horizon <= MAX_HORIZON_DAYS;
    }

    /** De {@link #MIN_MINUTES} a {@link #MAX_MINUTES}, em blocos de {@link #BLOCK} minutos. */
    public static boolean acceptsMinutesPerDay(int minutesPerDay) {
        return minutesPerDay >= MIN_MINUTES && minutesPerDay <= MAX_MINUTES && minutesPerDay % BLOCK == 0;
    }

    // --- prioridade e ranking ---------------------------------------------------------------

    private record Ranked(
            ExamDiagnosis.SubjectMetric metric, int q, int m, int p, int r, Priority priority, boolean focus) {}

    static Priority priority(int q, int m, int p, int r, int exams) {
        // missRate = (2p + (m − p) + 1) / (2(q + 2)); frequency = q / E; presence = (r + 1) / (E + 1)
        var numerator = BigInteger.valueOf(q)
                .multiply(BigInteger.valueOf(2L * p + (m - p) + 1))
                .multiply(BigInteger.valueOf(r + 1L));
        var denominator = BigInteger.valueOf(exams)
                .multiply(BigInteger.valueOf(2L * (q + 2)))
                .multiply(BigInteger.valueOf(exams + 1L));
        return new Priority(numerator, denominator);
    }

    private static List<Ranked> rank(ExamDiagnosis diagnosis) {
        int exams = diagnosis.examCount();
        return diagnosis.subjects().stream()
                .map(s -> {
                    int q = s.counts().assessed(), m = s.counts().missed(), p = s.pending(), r = s.exams();
                    return new Ranked(s, q, m, p, r, priority(q, m, p, r, exams), m > 0);
                })
                .sorted(Comparator.comparing(Ranked::priority)
                        .reversed()
                        .thenComparing(Comparator.comparingInt(Ranked::p).reversed())
                        .thenComparing(Comparator.comparingInt(Ranked::m).reversed())
                        .thenComparing(Comparator.comparingInt(Ranked::r).reversed())
                        .thenComparing(s -> s.metric().canonical() == null)
                        .thenComparing(s -> s.metric().disciplineKey())
                        .thenComparing(s -> s.metric().key()))
                .toList();
    }

    /** missRate ≥ 0,6 ⇔ 5(p + m + 1) ≥ 6(q + 2). */
    public static boolean highMissRate(int q, int m, int p) {
        return 5L * (p + m + 1) >= 6L * (q + 2);
    }

    // --- calendário -------------------------------------------------------------------------

    static List<DayKind> calendar(int n) {
        var kinds = new ArrayList<DayKind>(Collections.nCopies(n, DayKind.STUDY));
        if (n >= LONG_HORIZON) {
            for (int day = WEEKLY_MOCK; day <= n - 4; day += WEEKLY_MOCK) kinds.set(day - 1, DayKind.MOCK_EXAM);
            kinds.set(n - 3, DayKind.MOCK_EXAM);
            kinds.set(n - 2, DayKind.MOCK_REVIEW);
        } else if (n >= 2) {
            kinds.set(n - 2, DayKind.MOCK_EXAM);
        }
        kinds.set(n - 1, DayKind.LIGHT_REVIEW);
        return kinds;
    }

    // --- distribuição -----------------------------------------------------------------------

    /** Minutos da fase principal por assunto: mínimo de 60, teto de 35% (dispensado com K = 1), maior resto. */
    private static Map<String, Integer> distribute(List<Ranked> ranked, int total) {
        var result = new HashMap<String, Integer>();
        if (total == 0 || ranked.isEmpty()) return result;
        var pool = ranked.stream().filter(Ranked::focus).toList();
        if (pool.isEmpty()) pool = ranked; // sem FOCO: rodízio de manutenção
        int blocks = total / BLOCK;
        int k = Math.min(pool.size(), Math.max(1, total / (SUBJECT_MIN_BLOCKS * BLOCK)));
        var chosen = pool.subList(0, k);
        int min = Math.min(SUBJECT_MIN_BLOCKS, blocks / k);
        int cap = k == 1 ? blocks : Math.max(blocks * CAP_PERCENT / 100, Math.ceilDiv(blocks, k));
        var weights = integerWeights(chosen);
        var allocation = new int[k];
        Arrays.fill(allocation, min);
        var fixed = new boolean[k];
        int remaining = blocks - min * k;
        while (remaining > 0) {
            var share = largestRemainder(remaining, weights, fixed);
            for (int i = 0; i < k; i++) allocation[i] += share[i];
            remaining = 0;
            for (int i = 0; i < k; i++)
                if (!fixed[i] && allocation[i] > cap) {
                    remaining += allocation[i] - cap;
                    allocation[i] = cap;
                    fixed[i] = true;
                }
        }
        for (int i = 0; i < k; i++) result.put(chosen.get(i).metric().key(), allocation[i] * BLOCK);
        return result;
    }

    /** Pesos inteiros proporcionais às prioridades (denominador comum); todos 1 se todas forem zero. */
    private static BigInteger[] integerWeights(List<Ranked> chosen) {
        var lcm = BigInteger.ONE;
        for (var s : chosen) {
            var d = s.priority().denominator();
            lcm = lcm.divide(lcm.gcd(d)).multiply(d);
        }
        var weights = new BigInteger[chosen.size()];
        boolean allZero = true;
        for (int i = 0; i < chosen.size(); i++) {
            var pr = chosen.get(i).priority();
            weights[i] = pr.numerator().multiply(lcm.divide(pr.denominator()));
            allZero &= weights[i].signum() == 0;
        }
        if (allZero) Arrays.fill(weights, BigInteger.ONE);
        return weights;
    }

    /** Reparte {@code amount} entre os não fixos, pelo maior resto; empate pela ordem do ranking. */
    private static int[] largestRemainder(int amount, BigInteger[] weights, boolean[] fixed) {
        int k = weights.length;
        var share = new int[k];
        var sum = BigInteger.ZERO;
        for (int i = 0; i < k; i++) if (!fixed[i]) sum = sum.add(weights[i]);
        boolean anyFree = false;
        for (boolean f : fixed) anyFree |= !f;
        if (!anyFree) throw new IllegalStateException("Distribuição sem assunto livre");
        if (sum.signum() == 0) { // todos os livres com peso zero: partes iguais
            var equal = new BigInteger[k];
            for (int i = 0; i < k; i++) equal[i] = fixed[i] ? BigInteger.ZERO : BigInteger.ONE;
            return largestRemainder(amount, equal, fixed);
        }
        var remainders = new BigInteger[k];
        int given = 0;
        for (int i = 0; i < k; i++) {
            if (fixed[i]) continue;
            var qr = BigInteger.valueOf(amount).multiply(weights[i]).divideAndRemainder(sum);
            share[i] = qr[0].intValueExact();
            remainders[i] = qr[1];
            given += share[i];
        }
        var order = new ArrayList<Integer>();
        for (int i = 0; i < k; i++) if (!fixed[i]) order.add(i);
        order.sort((a, b) -> {
            int c = remainders[b].compareTo(remainders[a]);
            return c != 0 ? c : Integer.compare(a, b);
        });
        for (int j = 0; given < amount; j = (j + 1) % order.size(), given++) share[order.get(j)]++;
        return share;
    }

    // --- sessões ----------------------------------------------------------------------------

    private static Deque<Item> sessions(Ranked s, int allocated, boolean longHorizon) {
        var topic = s.metric().canonical();
        var key = s.metric().key();
        var plan = new ArrayList<Item>();
        int left = allocated;
        if (topic == null) {
            int notebook = Math.min(left, roundUp(6 * s.p()));
            left = add(plan, Activity.NOTEBOOK, key, null, notebook, left);
            add(plan, Activity.STUDY, key, null, left, left);
        } else {
            boolean lesson = longHorizon || highMissRate(s.q(), s.m(), s.p());
            if (lesson) left = add(plan, Activity.LESSON, key, topic, Math.min(LESSON, left), left);
            int notebook = Math.min(left, roundUp(6 * s.p()));
            left = add(plan, Activity.NOTEBOOK, key, topic, notebook, left);
            add(plan, Activity.PRACTICE, key, topic, left, left);
        }
        return new ArrayDeque<>(plan);
    }

    private static int add(List<Item> plan, Activity activity, String key, Topic topic, int minutes, int left) {
        for (int rest = minutes; rest > 0; rest -= SESSION_MAX)
            plan.add(new Item(activity, key, topic, Math.min(SESSION_MAX, rest), null));
        return left - minutes;
    }

    private static int roundUp(int minutes) {
        return Math.ceilDiv(minutes, BLOCK) * BLOCK;
    }

    // --- preenchimento dos dias -------------------------------------------------------------

    /** Round-robin ponderado suave, no máximo 2 sessões por assunto ao dia salvo se só restar ele. */
    private static final class DayFiller {
        private final LinkedHashMap<String, Deque<Item>> queues;
        private final Map<String, Integer> weights;
        private final Map<String, Long> current = new HashMap<>();

        DayFiller(LinkedHashMap<String, Deque<Item>> queues, Map<String, Integer> weights) {
            this.queues = queues;
            this.weights = weights;
            queues.keySet().forEach(k -> current.put(k, 0L));
        }

        List<Item> fill(int capacity) {
            var items = new ArrayList<Item>();
            var picks = new HashMap<String, Integer>();
            int free = capacity;
            while (free > 0) {
                var active = queues.entrySet().stream()
                        .filter(e -> !e.getValue().isEmpty())
                        .map(Map.Entry::getKey)
                        .toList();
                if (active.isEmpty()) break;
                var candidates = active.stream()
                        .filter(k -> picks.getOrDefault(k, 0) < MAX_PICKS_PER_DAY)
                        .toList();
                if (candidates.isEmpty()) candidates = active;
                long sum = 0;
                String best = null;
                for (var key : candidates) { // ordem do ranking: desempate estável
                    long value = current.get(key) + weights.get(key);
                    current.put(key, value);
                    sum += weights.get(key);
                    if (best == null || value > current.get(best)) best = key;
                }
                current.put(best, current.get(best) - sum);
                picks.merge(best, 1, Integer::sum);
                var queue = queues.get(best);
                var next = queue.pollFirst();
                if (next.minutes() <= free) {
                    items.add(next);
                    free -= next.minutes();
                } else {
                    items.add(new Item(next.activity(), next.subjectKey(), next.canonical(), free, null));
                    queue.addFirst(new Item(
                            next.activity(), next.subjectKey(), next.canonical(), next.minutes() - free, null));
                    free = 0;
                }
            }
            return items;
        }
    }

    // --- dias especiais ---------------------------------------------------------------------

    private static List<Item> lightReview(List<Ranked> ranked, int minutesPerDay) {
        int blocks = Math.min(LIGHT_REVIEW_MAX, minutesPerDay) / BLOCK;
        var top = ranked.stream().limit(Math.min(LIGHT_REVIEW_SUBJECTS, blocks)).toList();
        var share = new int[top.size()];
        for (int b = 0; b < blocks && !top.isEmpty(); b++) share[b % top.size()]++;
        var items = new ArrayList<Item>();
        for (int i = 0; i < top.size(); i++)
            items.add(new Item(
                    Activity.LIGHT_REVIEW,
                    top.get(i).metric().key(),
                    top.get(i).metric().canonical(),
                    share[i] * BLOCK,
                    null));
        return items;
    }

    private static List<Item> mockDay(TargetRole role, List<Topic> topics, int minutesPerDay) {
        int minutes = Math.min(MOCK_MAX, minutesPerDay);
        int questions = Math.clamp(minutes / 3, 10, 40);
        return withNotebook(
                new Item(Activity.MOCK_EXAM, null, null, minutes, new Mock(role, topics, questions)), minutesPerDay);
    }

    private static List<Item> withNotebook(Item first, int minutesPerDay) {
        var items = new ArrayList<Item>();
        items.add(first);
        for (int rest = minutesPerDay - first.minutes(); rest > 0; rest -= SESSION_MAX)
            items.add(new Item(Activity.NOTEBOOK, null, null, Math.min(SESSION_MAX, rest), null));
        return items;
    }
}
