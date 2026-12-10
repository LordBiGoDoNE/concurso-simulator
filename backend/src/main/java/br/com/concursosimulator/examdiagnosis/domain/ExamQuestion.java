package br.com.concursosimulator.examdiagnosis.domain;

import java.time.Instant;
import java.util.*;

/**
 * Questão da prova realizada, com gabarito, marcação e resultado calculado (D3, D5). As páginas de origem são
 * {@code sourcePages} ou, sem ele, {@code [page]}; as fotos de origem são as fotos dessas páginas que vieram no pacote
 * (opcionais: questão sem foto aparece com aviso de "sem fonte").
 */
public final class ExamQuestion {
    public static final int MIN_ALTERNATIVES = 2, MAX_ALTERNATIVES = 10, MAX_NUMBER = 999, MAX_PAGE = 9_999;
    public static final int MAX_SOURCE_PAGES = 10;

    private final UUID id;
    private final int number;
    private final String subjectKey;
    private final String theme;
    private final Integer page;
    private final List<Integer> sourcePages;
    private final List<SourcePhoto> photos;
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
            List<Integer> sourcePages,
            ExamText statement,
            List<Alternative> alternatives,
            AnswerKey answerKey,
            MarkedAnswer marked,
            ExamText resolution,
            List<SourcePhoto> photos) {
        this.id = Objects.requireNonNull(id);
        if (number < 1 || number > MAX_NUMBER) throw new IllegalArgumentException("Número da questão inválido");
        this.number = number;
        this.subjectKey = TextRules.key(subjectKey, "Assunto da questão");
        this.theme = TextRules.optional(theme, TextRules.NAME_MAX, "Tema");
        if (page != null) requirePage(page);
        this.page = page;
        this.sourcePages = sourcePages(page, sourcePages);
        this.photos = photos(this.sourcePages, photos);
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

    static int requirePage(int page) {
        if (page < 1 || page > MAX_PAGE) throw new IllegalArgumentException("Página inválida");
        return page;
    }

    /**
     * Páginas de origem: as declaradas (1 a {@link #MAX_SOURCE_PAGES}, crescentes, sem repetição, a primeira igual a
     * {@code page}) ou, sem declaração, {@code [page]}; vazia sem página.
     */
    private static List<Integer> sourcePages(Integer page, List<Integer> declared) {
        if (declared == null) return page == null ? List.of() : List.of(page);
        var pages = List.copyOf(declared);
        if (pages.isEmpty() || pages.size() > MAX_SOURCE_PAGES)
            throw new IllegalArgumentException("Quantidade de páginas de origem inválida");
        for (int i = 0; i < pages.size(); i++) {
            requirePage(pages.get(i));
            if (i > 0 && pages.get(i) <= pages.get(i - 1))
                throw new IllegalArgumentException("Páginas de origem fora de ordem ou repetidas");
        }
        if (page == null || !page.equals(pages.getFirst()))
            throw new IllegalArgumentException("Páginas de origem precisam começar na página da questão");
        return pages;
    }

    /** Fotos das páginas de origem, uma por página, na ordem das páginas. */
    private static List<SourcePhoto> photos(List<Integer> sourcePages, List<SourcePhoto> photos) {
        var sorted = photos.stream()
                .sorted(Comparator.comparingInt(SourcePhoto::page))
                .toList();
        var pages = new HashSet<Integer>();
        for (var photo : sorted)
            if (!sourcePages.contains(photo.page()) || !pages.add(photo.page()))
                throw new IllegalArgumentException("Foto fora das páginas de origem da questão");
        return sorted;
    }

    /**
     * Cria a questão. {@code declaredOutcome}, quando informado pelo pacote, precisa coincidir com o resultado
     * calculado: é a conferência da extração. {@code sourcePages} nulo vale {@code [page]}; {@code photos} são as fotos
     * do pacote para essas páginas.
     */
    public static ExamQuestion create(
            UUID id,
            int number,
            String subjectKey,
            String theme,
            Integer page,
            List<Integer> sourcePages,
            ExamText statement,
            List<Alternative> alternatives,
            AnswerKey answerKey,
            MarkedAnswer marked,
            ExamText resolution,
            List<SourcePhoto> photos,
            QuestionOutcome declaredOutcome) {
        var question = new ExamQuestion(
                id,
                number,
                subjectKey,
                theme,
                page,
                sourcePages,
                statement,
                alternatives,
                answerKey,
                marked,
                resolution,
                photos);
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

    /** Páginas de origem da questão: {@code sourcePages} ou {@code [page]}; vazia quando a página não é conhecida. */
    public List<Integer> sourcePages() {
        return sourcePages;
    }

    /** Fotos das páginas de origem que vieram no pacote; vazia quando não há fonte para conferir. */
    public List<SourcePhoto> photos() {
        return photos;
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
