package br.com.concursosimulator.examdiagnosis.domain;

import java.time.Instant;
import java.util.*;

/** Questão da prova realizada, com gabarito, marcação e resultado calculado (D3, D5). */
public final class ExamQuestion {
    public static final int MIN_ALTERNATIVES = 2, MAX_ALTERNATIVES = 10, MAX_NUMBER = 999, MAX_PAGE = 9_999;

    private final UUID id;
    private final int number;
    private final String subjectKey;
    private final String theme;
    private final Integer page;
    private final ExamText statement;
    private final List<Alternative> alternatives;
    private final AnswerKey answerKey;
    private final MarkedAnswer marked;
    private final ExamText resolution;
    private final QuestionOutcome outcome;

    private ExamQuestion(
            UUID id,
            int number,
            String subjectKey,
            String theme,
            Integer page,
            ExamText statement,
            List<Alternative> alternatives,
            AnswerKey answerKey,
            MarkedAnswer marked,
            ExamText resolution) {
        this.id = Objects.requireNonNull(id);
        if (number < 1 || number > MAX_NUMBER) throw new IllegalArgumentException("Número da questão inválido");
        this.number = number;
        this.subjectKey = TextRules.key(subjectKey, "Assunto da questão");
        this.theme = TextRules.optional(theme, TextRules.NAME_MAX, "Tema");
        if (page != null && (page < 1 || page > MAX_PAGE)) throw new IllegalArgumentException("Página inválida");
        this.page = page;
        this.statement = Objects.requireNonNull(statement).requireAtMost(ExamText.STATEMENT_MAX, "Enunciado");
        this.alternatives = List.copyOf(alternatives);
        if (this.alternatives.size() < MIN_ALTERNATIVES || this.alternatives.size() > MAX_ALTERNATIVES)
            throw new IllegalArgumentException("Quantidade de alternativas inválida");
        var letters = new HashSet<Letter>();
        for (var a : this.alternatives)
            if (!letters.add(a.letter())) throw new IllegalArgumentException("Alternativa repetida");
        this.answerKey = Objects.requireNonNull(answerKey);
        if (!answerKey.isVoided() && !letters.contains(answerKey.letter()))
            throw new IllegalArgumentException("Gabarito fora das alternativas");
        this.marked = Objects.requireNonNull(marked);
        if (!letters.containsAll(marked.letters()))
            throw new IllegalArgumentException("Marcação fora das alternativas");
        this.resolution = resolution == null ? null : resolution.requireAtMost(ExamText.STATEMENT_MAX, "Resolução");
        this.outcome = QuestionOutcome.of(answerKey, marked);
    }

    /**
     * Cria a questão. {@code declaredOutcome}, quando informado pelo pacote, precisa coincidir com o resultado
     * calculado: é a conferência da extração.
     */
    public static ExamQuestion create(
            UUID id,
            int number,
            String subjectKey,
            String theme,
            Integer page,
            ExamText statement,
            List<Alternative> alternatives,
            AnswerKey answerKey,
            MarkedAnswer marked,
            ExamText resolution,
            QuestionOutcome declaredOutcome) {
        var question = new ExamQuestion(
                id, number, subjectKey, theme, page, statement, alternatives, answerKey, marked, resolution);
        if (declaredOutcome != null && declaredOutcome != question.outcome)
            throw new IllegalArgumentException("Resultado declarado diverge do calculado na questão " + number);
        return question;
    }

    /** Recusa de nova tentativa, com o motivo que decide a resposta ao chamador. */
    public static final class RetryRefused extends IllegalArgumentException {
        public enum Reason {
            VOIDED_BY_BOARD,
            LETTER_NOT_IN_ALTERNATIVES
        }

        private final Reason reason;

        RetryRefused(Reason reason, String message) {
            super(message);
            this.reason = reason;
        }

        public Reason reason() {
            return reason;
        }
    }

    /** Nova tentativa. Recusa questão anulada pela banca e letra fora das alternativas ({@link RetryRefused}). */
    public Retry retry(UUID retryId, UUID owner, UUID operationId, Letter chosen, Instant at) {
        if (answerKey.isVoided())
            throw new RetryRefused(
                    RetryRefused.Reason.VOIDED_BY_BOARD, "Questão anulada pela banca não aceita tentativa");
        if (alternatives.stream().noneMatch(a -> a.letter().equals(chosen)))
            throw new RetryRefused(RetryRefused.Reason.LETTER_NOT_IN_ALTERNATIVES, "Letra fora das alternativas");
        return new Retry(retryId, owner, id, operationId, chosen, chosen.equals(answerKey.letter()), at);
    }

    /** Imagens referenciadas pela questão, em ordem de aparição e sem repetição. */
    public Set<String> imageShas() {
        var shas = new LinkedHashSet<String>();
        statement.images().forEach(i -> shas.add(i.sha256()));
        alternatives.forEach(a -> a.content().images().forEach(i -> shas.add(i.sha256())));
        if (resolution != null) resolution.images().forEach(i -> shas.add(i.sha256()));
        return shas;
    }

    public UUID id() {
        return id;
    }

    public int number() {
        return number;
    }

    public String subjectKey() {
        return subjectKey;
    }

    public Optional<String> theme() {
        return Optional.ofNullable(theme);
    }

    public Optional<Integer> page() {
        return Optional.ofNullable(page);
    }

    public ExamText statement() {
        return statement;
    }

    public List<Alternative> alternatives() {
        return alternatives;
    }

    public AnswerKey answerKey() {
        return answerKey;
    }

    public MarkedAnswer marked() {
        return marked;
    }

    public Optional<ExamText> resolution() {
        return Optional.ofNullable(resolution);
    }

    public QuestionOutcome outcome() {
        return outcome;
    }

    /**
     * Em dupla marcação, se a letra do gabarito estava entre as marcadas (D5); vazio nos demais resultados. Não revela
     * qual é a letra.
     */
    public Optional<Boolean> markedIncludesKey() {
        return outcome == QuestionOutcome.ANNULLED_MULTIPLE_MARK
                ? Optional.of(marked.letters().contains(answerKey.letter()))
                : Optional.empty();
    }
}
